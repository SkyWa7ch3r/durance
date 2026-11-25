import { describe, expect, it } from "vitest";
import { plan, type QuestionRef } from "../../src/game/service";

const questions: QuestionRef[] = [
  { id: "q1", timeLimit: 30 },
  { id: "q2", timeLimit: 45 },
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
