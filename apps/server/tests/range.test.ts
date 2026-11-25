import { describe, expect, it } from "vitest";
import { parseRange } from "../src/range";

describe("parseRange", () => {
  it("sends the whole file without a usable header", () => {
    expect(parseRange(undefined, 1000)).toBe("full");
    expect(parseRange("nonsense", 1000)).toBe("full");
    expect(parseRange("bytes=0-1,5-6", 1000)).toBe("full"); // multi-part isn't supported
    expect(parseRange("bytes=-", 1000)).toBe("full");
  });

  it("reads closed, open-ended and suffix ranges", () => {
    expect(parseRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=500-", 1000)).toEqual({ start: 500, end: 999 });
    expect(parseRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
  });

  it("clamps an end past the file and a suffix longer than the file", () => {
    expect(parseRange("bytes=0-5000", 1000)).toEqual({ start: 0, end: 999 });
    expect(parseRange("bytes=-5000", 1000)).toEqual({ start: 0, end: 999 });
  });

  it("answers Safari's first probe", () => {
    expect(parseRange("bytes=0-1", 1000)).toEqual({ start: 0, end: 1 });
  });

  it("rejects ranges that start past the end or run backwards", () => {
    expect(parseRange("bytes=1000-", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=5-2", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=-0", 1000)).toBe("unsatisfiable");
  });
});
