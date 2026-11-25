import { describe, expect, it } from "vitest";
import { LayoutTreeSchema } from "../src/customSchemas";

const widget = (w: string) => ({ type: "widget", widget: w });

const valid = {
  type: "split",
  direction: "row",
  children: [
    { size: 60, node: widget("media") },
    {
      size: 40,
      node: {
        type: "split",
        direction: "column",
        children: [
          { size: 50, node: widget("question") },
          { size: 50, node: widget("answers") },
        ],
      },
    },
  ],
};

describe("LayoutTreeSchema", () => {
  it("accepts a valid nested layout", () => {
    expect(LayoutTreeSchema.safeParse(valid).success).toBe(true);
  });

  it("accepts the float sizes the resize library reports", () => {
    const tree = {
      type: "split",
      direction: "row",
      children: [
        { size: 16.327, node: widget("question") },
        { size: 31.404, node: widget("media") },
        { size: 52.269, node: widget("answers") },
      ],
    };
    expect(LayoutTreeSchema.safeParse(tree).success).toBe(true);
  });

  it("rejects a missing widget", () => {
    const tree = {
      type: "split",
      direction: "row",
      children: [
        { size: 50, node: widget("question") },
        { size: 50, node: widget("answers") },
      ],
    };
    expect(LayoutTreeSchema.safeParse(tree).success).toBe(false);
  });

  it("rejects a repeated widget", () => {
    const tree = {
      type: "split",
      direction: "row",
      children: [
        { size: 34, node: widget("question") },
        { size: 33, node: widget("question") },
        { size: 33, node: widget("media") },
      ],
    };
    expect(LayoutTreeSchema.safeParse(tree).success).toBe(false);
  });

  it("rejects sizes that don't add up to 100", () => {
    const tree = structuredClone(valid);
    tree.children[0].size = 70; // 70 + 40
    expect(LayoutTreeSchema.safeParse(tree).success).toBe(false);
  });

  it("rejects an unknown widget name", () => {
    const tree = structuredClone(valid);
    tree.children[0].node = widget("leaderboard");
    expect(LayoutTreeSchema.safeParse(tree).success).toBe(false);
  });
});

const withColumns = (columns: number) => ({
  type: "split",
  direction: "row",
  children: [
    { size: 34, node: widget("question") },
    { size: 33, node: widget("media") },
    { size: 33, node: { ...widget("answers"), columns } },
  ],
});

it("accepts 1 to 4 answer columns", () => {
  for (const n of [1, 2, 3, 4]) {
    expect(LayoutTreeSchema.safeParse(withColumns(n)).success).toBe(true);
  }
});

it("rejects 0 and 5 columns", () => {
  expect(LayoutTreeSchema.safeParse(withColumns(0)).success).toBe(false);
  expect(LayoutTreeSchema.safeParse(withColumns(5)).success).toBe(false);
});

it("keeps columns when parsing", () => {
  expect(JSON.stringify(LayoutTreeSchema.parse(withColumns(2)))).toContain(
    '"columns":2',
  );
});
