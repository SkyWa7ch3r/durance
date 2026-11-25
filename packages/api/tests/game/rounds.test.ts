import { describe, expect, it } from "vitest";
import {
  afterQuestion,
  categoryOrder,
  entryTo,
  standingsDue,
  type RoundQuestion,
} from "../../src/game/rounds";

const make = (...categories: (string | null)[]): RoundQuestion[] =>
  categories.map((categoryId, i) => ({ id: `q${i}`, categoryId }));

const afters = (questions: RoundQuestion[]) =>
  questions.map((_, i) => afterQuestion(questions, i));

describe("a quiz with no categories", () => {
  const quiz = make(null, null, null);

  it("never shows a title card or standings", () => {
    expect(entryTo(quiz, 0)).toBe("preview");
    expect(afters(quiz)).toEqual(["preview", "preview", "leaderboard"]);
  });
});

describe("one category", () => {
  const quiz = make("A", "A");

  it("opens with its title card and goes straight to the final leaderboard", () => {
    expect(entryTo(quiz, 0)).toBe("category");
    expect(entryTo(quiz, 1)).toBe("preview");
    expect(afters(quiz)).toEqual(["preview", "leaderboard"]);
  });
});

describe("two categories", () => {
  const quiz = make("A", "A", "B", "B");

  it("shows no standings between them, because the first is the penultimate", () => {
    expect(entryTo(quiz, 2)).toBe("category");
    expect(afters(quiz)).toEqual([
      "preview",
      "category",
      "preview",
      "leaderboard",
    ]);
  });
});

describe("three categories", () => {
  const quiz = make("A", "A", "B", "B", "C", "C");

  it("shows standings only after the first", () => {
    expect(afters(quiz)).toEqual([
      "preview",
      "standings",
      "preview",
      "category",
      "preview",
      "leaderboard",
    ]);
  });
});

describe("four categories", () => {
  it("shows standings after the first two, then holds the last two back", () => {
    expect(afters(make("A", "B", "C", "D"))).toEqual([
      "standings",
      "standings",
      "category",
      "leaderboard",
    ]);
  });
});

describe("uncategorised questions", () => {
  it("play first with no title card, and the first category still gets one", () => {
    const quiz = make(null, "A", "A", "B");
    expect(entryTo(quiz, 0)).toBe("preview");
    expect(afters(quiz)).toEqual([
      "category",
      "preview",
      "category",
      "leaderboard",
    ]);
  });

  it("don't count towards which categories are held back", () => {
    const quiz = make(null, "A", "B", "C");
    expect(afterQuestion(quiz, 1)).toBe("standings");
  });
});

describe("standingsDue and categoryOrder", () => {
  it("orders categories by when they first play, ignoring uncategorised questions", () => {
    expect(categoryOrder(make(null, "B", "B", "A"))).toEqual(["B", "A"]);
  });

  it("is false for a category that isn't in the quiz", () => {
    expect(standingsDue(make("A", "B", "C"), "Z")).toBe(false);
  });
});
