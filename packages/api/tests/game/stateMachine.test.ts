import { describe, expect, it } from "vitest";
import type { SessionPhase } from "@durance/db/zod";
import {
  allowedCommands,
  COMMANDS,
  transition,
  type Command,
  type TransitionContext,
} from "../../src/game/stateMachine";

const ctx = (changes: Partial<TransitionContext> = {}): TransitionContext => ({
  entry: "preview",
  after: "preview",
  afterStandings: "category",
  ...changes,
});
const mid = ctx();
const last = ctx({ after: "leaderboard" });

const ANY_PHASE: Command[] = ["adjustScore", "toggleLeaderboard"];
const PHASES: SessionPhase[] = [
  "lobby",
  "category",
  "preview",
  "question",
  "locked",
  "reveal",
  "standings",
  "leaderboard",
  "finished",
];

function walk(
  steps: [Command, TransitionContext, SessionPhase][],
  from: SessionPhase = "lobby",
) {
  let phase = from;
  for (const [command, c, expected] of steps) {
    expect(transition(phase, command, c), `${command} from ${phase}`).toEqual({
      ok: true,
      phase: expected,
    });
    phase = expected;
  }
}

describe("a quiz without categories", () => {
  it("walks from lobby to finished", () => {
    walk([
      ["start", mid, "preview"],
      ["startTimer", mid, "question"],
      ["lock", mid, "locked"],
      ["reveal", mid, "reveal"],
      ["next", mid, "preview"],
      ["startTimer", last, "question"],
      ["timerExpired", last, "locked"], // the server's timer, not the host
      ["reveal", last, "reveal"],
      ["next", last, "leaderboard"],
      ["finish", last, "finished"],
    ]);
  });
});

describe("a quiz with categories", () => {
  const opening = ctx({ entry: "category" });
  const endOfCategory = ctx({ after: "standings" });

  it("opens with the category's title card", () => {
    walk([
      ["start", opening, "category"],
      ["startCategory", mid, "preview"],
      ["startTimer", mid, "question"],
    ]);
  });

  it("pauses on the standings between categories, then shows the next title card", () => {
    walk(
      [
        ["reveal", endOfCategory, "reveal"],
        ["next", endOfCategory, "standings"],
        ["next", ctx({ afterStandings: "category" }), "category"],
        ["startCategory", mid, "preview"],
      ],
      "locked",
    );
  });

  it("can go straight to the next category without standings", () => {
    walk([["next", ctx({ after: "category" }), "category"]], "reveal");
  });

  it("title cards only accept startCategory", () => {
    for (const command of COMMANDS.filter(
      (c) => !ANY_PHASE.includes(c) && c !== "startCategory",
    )) {
      expect(transition("category", command, mid).ok, command).toBe(false);
    }
  });

  it("standings only accept next", () => {
    for (const command of COMMANDS.filter(
      (c) => !ANY_PHASE.includes(c) && c !== "next",
    )) {
      expect(transition("standings", command, mid).ok, command).toBe(false);
    }
  });
});

describe("skip", () => {
  it("goes where the end of the question goes", () => {
    for (const after of [
      "preview",
      "category",
      "standings",
      "leaderboard",
    ] as const) {
      expect(transition("preview", "skip", ctx({ after }))).toEqual({
        ok: true,
        phase: after,
      });
    }
  });

  it("is only allowed in preview", () => {
    for (const phase of PHASES.filter((p) => p !== "preview")) {
      expect(transition(phase, "skip", mid).ok).toBe(false);
    }
  });
});

describe("any-phase commands", () => {
  it.each(PHASES)(
    "%s accepts adjustScore and toggleLeaderboard without changing phase",
    (phase) => {
      for (const command of ANY_PHASE) {
        expect(transition(phase, command, mid)).toEqual({ ok: true, phase });
      }
    },
  );
});

describe("overlays", () => {
  it("allows media commands only in preview and question", () => {
    for (const phase of PHASES) {
      const allowed = phase === "preview" || phase === "question";
      expect(transition(phase, "mediaPlay", mid).ok).toBe(allowed);
    }
  });

  it("allows grade in question and locked only", () => {
    for (const phase of PHASES) {
      expect(transition(phase, "grade", mid).ok).toBe(
        phase === "question" || phase === "locked",
      );
    }
  });

  it("allows review only in preview, reveal and leaderboard", () => {
    for (const phase of PHASES) {
      const allowed =
        phase === "preview" || phase === "reveal" || phase === "leaderboard";
      expect(transition(phase, "openReview", mid).ok).toBe(allowed);
    }
  });

  it("never changes the phase", () => {
    expect(transition("preview", "mediaPlay", mid)).toEqual({
      ok: true,
      phase: "preview",
    });
    expect(transition("reveal", "openReview", mid)).toEqual({
      ok: true,
      phase: "reveal",
    });
  });
});

describe("rejections", () => {
  it("rejects commands that don't belong to the phase", () => {
    expect(transition("lobby", "startTimer", mid).ok).toBe(false);
    expect(transition("lobby", "startCategory", mid).ok).toBe(false);
    expect(transition("preview", "lock", mid).ok).toBe(false);
    expect(transition("question", "reveal", mid).ok).toBe(false);
    expect(transition("locked", "next", mid).ok).toBe(false);
    expect(transition("reveal", "startTimer", mid).ok).toBe(false);
  });

  it("rejects a timer expiry that arrives after the host already locked", () => {
    expect(transition("locked", "timerExpired", mid).ok).toBe(false);
  });

  it("gives finished nothing but the any-phase commands", () => {
    for (const command of COMMANDS.filter((c) => !ANY_PHASE.includes(c))) {
      expect(transition("finished", command, mid).ok).toBe(false);
    }
  });

  it("explains why", () => {
    expect(transition("lobby", "reveal", mid)).toEqual({
      ok: false,
      reason: '"reveal" is not allowed in phase "lobby"',
    });
  });
});

describe("allowedCommands", () => {
  it("offers the lobby host start plus the any-phase commands", () => {
    expect(allowedCommands("lobby", mid)).toEqual([
      "start",
      "adjustScore",
      "toggleLeaderboard",
    ]);
  });

  it("offers startCategory on a title card and next on the standings", () => {
    expect(allowedCommands("category", mid)).toContain("startCategory");
    expect(allowedCommands("standings", mid)).toContain("next");
  });

  it("never offers the server-only timerExpired", () => {
    for (const phase of PHASES) {
      expect(allowedCommands(phase, mid)).not.toContain("timerExpired");
    }
  });

  it("offers lock during a question and reveal once locked", () => {
    expect(allowedCommands("question", mid)).toContain("lock");
    expect(allowedCommands("question", mid)).not.toContain("reveal");
    expect(allowedCommands("locked", mid)).toContain("reveal");
  });
});
