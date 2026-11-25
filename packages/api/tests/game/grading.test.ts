import { describe, expect, it } from "vitest";
import {
  isCorrect,
  normalise,
  type GradableQuestion,
} from "../../src/game/grading";

const choice = (
  kind: "single" | "multiple",
  correctIds: string[],
): GradableQuestion => ({
  kind,
  options: ["a", "b", "c", "d"].map((id) => ({
    id,
    isCorrect: correctIds.includes(id),
  })),
  acceptedAnswers: [],
});

const text = (...accepted: string[]): GradableQuestion => ({
  kind: "text",
  options: [],
  acceptedAnswers: accepted.map((t) => ({ text: t })),
});

const picked = (...optionIds: string[]) => ({ text: null, optionIds });
const typed = (t: string | null) => ({ text: t, optionIds: [] });

describe("normalise", () => {
  it("ignores case, accents, punctuation and spacing", () => {
    expect(normalise("  The   Café! ")).toBe("the cafe");
  });
});

describe("single choice", () => {
  it("accepts the right option and rejects the wrong one", () => {
    expect(isCorrect(choice("single", ["b"]), picked("b"))).toBe(true);
    expect(isCorrect(choice("single", ["b"]), picked("a"))).toBe(false);
  });

  it("rejects an empty selection", () => {
    expect(isCorrect(choice("single", ["b"]), picked())).toBe(false);
  });
});

describe("multiple choice", () => {
  const q = choice("multiple", ["a", "c"]);

  it("accepts exactly the correct set, in any order", () => {
    expect(isCorrect(q, picked("c", "a"))).toBe(true);
  });

  it("rejects a subset", () => {
    expect(isCorrect(q, picked("a"))).toBe(false);
  });

  it("rejects a superset", () => {
    expect(isCorrect(q, picked("a", "c", "d"))).toBe(false);
  });

  it("rejects a wrong set of the same size", () => {
    expect(isCorrect(q, picked("a", "b"))).toBe(false);
  });
});

describe("typed answers", () => {
  const q = text("I'm a teapot", "teapot");

  it("matches any accepted answer after normalising", () => {
    expect(isCorrect(q, typed("  TEAPOT!! "))).toBe(true);
    expect(isCorrect(q, typed("im a teapot"))).toBe(true);
  });

  it("rejects wrong, empty and missing answers", () => {
    expect(isCorrect(q, typed("a kettle"))).toBe(false);
    expect(isCorrect(q, typed("   "))).toBe(false);
    expect(isCorrect(q, typed(null))).toBe(false);
  });

  it("rejects everything when no answers are accepted", () => {
    expect(isCorrect(text(), typed(""))).toBe(false);
  });
});

describe("a question with no correct option", () => {
  it("accepts nothing, rather than treating an empty answer as a match", () => {
    expect(isCorrect(choice("single", []), picked())).toBe(false);
  });
});
