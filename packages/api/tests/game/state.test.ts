import { describe, expect, it } from "vitest";
import type { SessionPhase } from "@durance/db/zod";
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
        explanation: "418 is an HTTP status code for a teapot",
      },
    ],
    leaderboard: null,
    scores: [],
    playback: { status: "paused", rev: 0, restarts: 0 },
    roster: [],
    answers: [],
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

  it("sends the explanation with the answer key, and only at the reveal", () => {
    expect(projectState(ctx("reveal"), "player").reveal?.explanation).toBe(
      "418 is an HTTP status code for a teapot",
    );
    expect(projectState(ctx("locked"), "player").reveal).toBeNull();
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

describe("rounds", () => {
  const question = (id: string, category: string) => ({
    id,
    position: 0,
    kind: "single",
    prompt: "P",
    points: 1,
    timeLimit: 30,
    media: null,
    layout: null,
    categoryId: category,
    category: { name: category, description: `About ${category}`, icon: null },
    options: [{ id: `${id}-o`, position: 0, text: "x", isCorrect: true }],
    acceptedAnswers: [],
  });

  const roundsCtx = (phase: SessionPhase, current: string) =>
    ({
      session: {
        id: "s1",
        quizId: "z1",
        phase,
        showLeaderboard: false,
        currentQuestionId: current,
        closesAt: null,
        quiz: { title: "Quiz" },
        _count: { participants: 3 },
      },
      questions: [
        question("a1", "A"),
        question("a2", "A"),
        question("b1", "B"),
      ],
      leaderboard: null,
      playback: { status: "paused", rev: 0, restarts: 0 },
    }) as unknown as SessionContext;

  it("shows the category on a title card, with no question yet", () => {
    const state = projectState(roundsCtx("category", "b1"), "screen");
    expect(state.question).toBeNull();
    expect(state.round).toEqual({
      name: "B",
      number: 2,
      count: 2,
      questionCount: 1,
      seconds: 30, // the round's only question has a 30 second limit
      media: [], // and no media
      description: "About B",
      icon: null,
    });
  });

  it("keeps the finished category's name on the standings, with no question", () => {
    const state = projectState(roundsCtx("standings", "a2"), "player");
    expect(state.question).toBeNull();
    expect(state.round?.name).toBe("A");
  });

  it("has no round for a quiz without categories", () => {
    expect(projectState(ctx("preview"), "screen").round).toBeNull();
  });
});

describe("host answers", () => {
  const withAnswers = (phase: SessionPhase) =>
    ({
      ...ctx(phase),
      roster: [
        { id: "p1", name: "Ana" },
        { id: "p2", name: "Bo" },
      ],
      answers: [
        {
          participantId: "p1",
          text: "teapot",
          isCorrect: false,
          selections: [{ optionId: "o2" }],
        },
      ],
    }) as unknown as SessionContext;

  it("tells the host who answered what, and who hasn't", () => {
    expect(projectState(withAnswers("locked"), "host").participants).toEqual([
      {
        participantId: "p1",
        name: "Ana",
        answered: true,
        optionIds: ["o2"],
        text: "teapot",
        correct: false,
        score: 0,
      },
      {
        participantId: "p2",
        name: "Bo",
        answered: false,
        optionIds: [],
        text: null,
        correct: null,
        score: 0,
      },
    ]);
  });

  it("never tells players or the projector", () => {
    for (const audience of ["player", "screen"] as const) {
      expect(
        projectState(withAnswers("question"), audience).participants,
      ).toBeNull();
    }
  });
  it("shows the host how a choice would score while the question is still open", () => {
    const open = {
      ...withAnswers("question"),
      answers: [
        {
          participantId: "p1",
          text: null,
          isCorrect: null,
          selections: [{ optionId: "o1" }],
        },
      ],
    } as unknown as SessionContext;
    expect(projectState(open, "host").participants?.[0].correct).toBe(true);
  });

  it("grades typed answers live against the accepted answers", () => {
    const base = withAnswers("question");
    const typed = {
      ...base,
      questions: [
        {
          ...base.questions[0],
          kind: "text",
          options: [],
          acceptedAnswers: [{ text: "teapot" }],
        },
      ],
      answers: [
        {
          participantId: "p1",
          text: "Teapot!",
          isCorrect: null,
          selections: [],
        },
        {
          participantId: "p2",
          text: "kettle",
          isCorrect: null,
          selections: [],
        },
      ],
    } as unknown as SessionContext;
    expect(
      projectState(typed, "host").participants?.map((r) => r.correct),
    ).toEqual([true, false]);
  });
  it("lists the accepted answers the host added this session, and only to the host", () => {
    const base = withAnswers("locked");
    const c = {
      ...base,
      questions: [
        {
          ...base.questions[0],
          kind: "text",
          options: [],
          acceptedAnswers: [
            { id: "a1", text: "teapot", addedBySessionId: null },
            { id: "a2", text: "teapott", addedBySessionId: "s1" },
          ],
        },
      ],
    } as unknown as SessionContext;
    expect(projectState(c, "host").acceptedByHost).toEqual([
      { id: "a2", text: "teapott" },
    ]);
    expect(projectState(c, "player").acceptedByHost).toBeNull();
  });
});

describe("projector data", () => {
  const withPicks = (phase: SessionPhase) =>
    ({
      ...ctx(phase),
      roster: [
        { id: "p1", name: "Ana" },
        { id: "p2", name: "Bo" },
        { id: "p3", name: "Cy" },
      ],
      answers: [
        {
          participantId: "p1",
          text: null,
          isCorrect: true,
          selections: [{ optionId: "o1" }],
        },
        {
          participantId: "p2",
          text: null,
          isCorrect: false,
          selections: [{ optionId: "o2" }],
        },
        {
          participantId: "p3",
          text: null,
          isCorrect: true,
          selections: [{ optionId: "o1" }],
        },
      ],
    }) as unknown as SessionContext;

  it("counts answers for everyone, once the question is open", () => {
    expect(projectState(withPicks("question"), "screen").answered).toBe(3);
    expect(projectState(withPicks("preview"), "screen").answered).toBe(0);
  });

  it("sends per-option counts and the correct count only at the reveal", () => {
    const key = projectState(withPicks("reveal"), "screen").reveal;
    expect(key?.counts).toEqual({ o1: 2, o2: 1 });
    expect(key?.correctCount).toBe(2);
    expect(projectState(withPicks("locked"), "screen").reveal).toBeNull();
  });

  it("sends player names only in the lobby", () => {
    expect(projectState(withPicks("lobby"), "screen").players).toEqual([
      "Ana",
      "Bo",
      "Cy",
    ]);
    expect(projectState(withPicks("question"), "screen").players).toEqual([]);
  });
});
