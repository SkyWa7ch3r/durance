import { describe, expect, it } from "vitest";
import { plan, type QuestionRef } from "../../src/game/service";

const questions: QuestionRef[] = [
  { id: "q1", timeLimit: 30, categoryId: null },
  { id: "q2", timeLimit: 45, categoryId: null },
];

// Three categories, so the first one ends with standings and the second doesn't
const rounds: QuestionRef[] = [
  { id: "a1", timeLimit: 30, categoryId: "A" },
  { id: "a2", timeLimit: 30, categoryId: "A" },
  { id: "b1", timeLimit: 30, categoryId: "B" },
  { id: "c1", timeLimit: 30, categoryId: "C" },
];

const now = new Date("2026-12-04T10:00:00Z");
const base = { currentQuestionId: null, showLeaderboard: false } as const;

const patchOf = (r: ReturnType<typeof plan>) => {
  if (!r.ok) throw new Error(r.reason);
  return r.patch;
};

describe("plan", () => {
  it("start selects the first question and records the start time", () => {
    const patch = patchOf(
      plan({ ...base, phase: "lobby" }, questions, "start", now),
    );
    expect(patch).toMatchObject({
      phase: "preview",
      currentQuestionId: "q1",
      startedAt: now,
    });
  });

  it("startTimer sets the deadline from the question's time limit", () => {
    const patch = patchOf(
      plan(
        { ...base, phase: "preview", currentQuestionId: "q2" },
        questions,
        "startTimer",
        now,
      ),
    );
    expect(patch.phase).toBe("question");
    expect(patch.closesAt).toEqual(new Date(now.getTime() + 45_000));
  });

  it("lock and timerExpired both clear the deadline", () => {
    for (const command of ["lock", "timerExpired"] as const) {
      const patch = patchOf(
        plan(
          { ...base, phase: "question", currentQuestionId: "q1" },
          questions,
          command,
          now,
        ),
      );
      expect(patch).toMatchObject({ phase: "locked", closesAt: null });
    }
  });

  it("rejects a late timerExpired after the host already locked", () => {
    const r = plan(
      { ...base, phase: "locked", currentQuestionId: "q1" },
      questions,
      "timerExpired",
      now,
    );
    expect(r.ok).toBe(false);
  });

  it("next and skip move to the following question", () => {
    expect(
      patchOf(
        plan(
          { ...base, phase: "reveal", currentQuestionId: "q1" },
          questions,
          "next",
          now,
        ),
      ),
    ).toMatchObject({ phase: "preview", currentQuestionId: "q2" });
    expect(
      patchOf(
        plan(
          { ...base, phase: "preview", currentQuestionId: "q1" },
          questions,
          "skip",
          now,
        ),
      ),
    ).toMatchObject({ phase: "preview", currentQuestionId: "q2" });
  });

  it("next and skip on the last question go to the leaderboard and keep the pointer", () => {
    for (const [phase, command] of [
      ["reveal", "next"],
      ["preview", "skip"],
    ] as const) {
      const patch = patchOf(
        plan(
          { ...base, phase, currentQuestionId: "q2" },
          questions,
          command,
          now,
        ),
      );
      expect(patch.phase).toBe("leaderboard");
      expect(patch.currentQuestionId).toBeUndefined();
    }
  });

  it("finish records the end time", () => {
    const patch = patchOf(
      plan(
        { ...base, phase: "leaderboard", currentQuestionId: "q2" },
        questions,
        "finish",
        now,
      ),
    );
    expect(patch).toMatchObject({ phase: "finished", endedAt: now });
  });

  it("toggleLeaderboard flips the overlay without changing the phase", () => {
    const patch = patchOf(
      plan(
        { ...base, phase: "question", currentQuestionId: "q1" },
        questions,
        "toggleLeaderboard",
        now,
      ),
    );
    expect(patch).toMatchObject({ phase: "question", showLeaderboard: true });
  });

  it("passes on the state machine's rejections", () => {
    const r = plan({ ...base, phase: "lobby" }, questions, "reveal", now);
    expect(r).toEqual({
      ok: false,
      reason: '"reveal" is not allowed in phase "lobby"',
    });
  });

  it("rejects everything for a quiz with no questions", () => {
    expect(plan({ ...base, phase: "lobby" }, [], "start", now).ok).toBe(false);
  });
});

describe("plan with categories", () => {
  it("start opens on the first category's title card, pointing at its first question", () => {
    expect(
      patchOf(plan({ ...base, phase: "lobby" }, rounds, "start", now)),
    ).toMatchObject({
      phase: "category",
      currentQuestionId: "a1",
    });
  });

  it("startCategory moves to the question without moving the pointer", () => {
    const patch = patchOf(
      plan(
        { ...base, phase: "category", currentQuestionId: "a1" },
        rounds,
        "startCategory",
        now,
      ),
    );
    expect(patch.phase).toBe("preview");
    expect(patch.currentQuestionId).toBeUndefined();
  });

  it("moves through a category without a title card in between", () => {
    expect(
      patchOf(
        plan(
          { ...base, phase: "reveal", currentQuestionId: "a1" },
          rounds,
          "next",
          now,
        ),
      ),
    ).toMatchObject({ phase: "preview", currentQuestionId: "a2" });
  });

  it("pauses on the standings after the first of three categories, keeping the pointer", () => {
    const patch = patchOf(
      plan(
        { ...base, phase: "reveal", currentQuestionId: "a2" },
        rounds,
        "next",
        now,
      ),
    );
    expect(patch.phase).toBe("standings");
    expect(patch.currentQuestionId).toBeUndefined();
  });

  it("goes from the standings to the next category's title card", () => {
    expect(
      patchOf(
        plan(
          { ...base, phase: "standings", currentQuestionId: "a2" },
          rounds,
          "next",
          now,
        ),
      ),
    ).toMatchObject({ phase: "category", currentQuestionId: "b1" });
  });

  it("skips the standings after the penultimate category", () => {
    expect(
      patchOf(
        plan(
          { ...base, phase: "reveal", currentQuestionId: "b1" },
          rounds,
          "next",
          now,
        ),
      ),
    ).toMatchObject({ phase: "category", currentQuestionId: "c1" });
  });

  it("goes to the final leaderboard after the last category", () => {
    const patch = patchOf(
      plan(
        { ...base, phase: "reveal", currentQuestionId: "c1" },
        rounds,
        "next",
        now,
      ),
    );
    expect(patch.phase).toBe("leaderboard");
  });

  it("skipping the last question of a category goes where next would", () => {
    expect(
      patchOf(
        plan(
          { ...base, phase: "preview", currentQuestionId: "a2" },
          rounds,
          "skip",
          now,
        ),
      ).phase,
    ).toBe("standings");
  });
});
