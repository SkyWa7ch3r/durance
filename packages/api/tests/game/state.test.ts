import { describe, expect, it } from "vitest";
import type { SessionPhase } from "@quiz/db/zod";
import { projectState, type SessionContext } from "../../src/game/state";

const ctx = (phase: SessionPhase): SessionContext =>
  ({
    session: {
      id: "s1",
      quizId: "z1",
      phase,
      showLeaderboard: false,
      currentQuestionId: "q1",
      closesAt: null,
      quiz: { title: "Quiz" },
      _count: { participants: 3 },
    },
    questions: [
      {
        id: "q1",
        position: 0,
        kind: "single",
        prompt: "What is 418?",
        points: 1,
        timeLimit: 30,
        media: null,
        layout: null,
        options: [
          { id: "o1", position: 0, text: "A teapot", isCorrect: true },
          { id: "o2", position: 1, text: "Not found", isCorrect: false },
        ],
        acceptedAnswers: [],
      },
    ],
    leaderboard: null,
    playback: { status: "paused", rev: 0, restarts: 0 },
  }) as unknown as SessionContext;

describe("projectState", () => {
  it("never sends the answer key to players or the projector while a question is open", () => {
    for (const phase of ["preview", "question", "locked"] as const) {
      for (const audience of ["player", "screen"] as const) {
        const state = projectState(ctx(phase), audience);
        expect(state.reveal).toBeNull();
        expect(JSON.stringify(state)).not.toContain("isCorrect");
      }
    }
  });

  it("sends the answer key once the question is revealed", () => {
    expect(
      projectState(ctx("reveal"), "player").reveal?.correctOptionIds,
    ).toEqual(["o1"]);
  });

  it("gives the host the key after the lobby, plus the allowed commands", () => {
    const state = projectState(ctx("preview"), "host");
    expect(state.reveal?.correctOptionIds).toEqual(["o1"]);
    expect(state.allowed).toContain("startTimer");
    expect(projectState(ctx("lobby"), "host").reveal).toBeNull();
  });

  it("only gives allowed commands to the host", () => {
    expect(projectState(ctx("preview"), "player").allowed).toBeNull();
    expect(projectState(ctx("preview"), "screen").allowed).toBeNull();
  });

  it("shows no question in the lobby or on the leaderboard", () => {
    for (const phase of ["lobby", "leaderboard", "finished"] as const) {
      expect(projectState(ctx(phase), "screen").question).toBeNull();
    }
  });
});
