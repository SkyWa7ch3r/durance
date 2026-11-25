import { describe, expect, it } from "vitest";
import {
  DEFAULT_PARTICIPANT_TREE,
  LayoutTreeSchema,
  ParticipantTreeSchema,
} from "../src/customSchemas";

const widget = (w: string) => ({ type: "widget", widget: w });

const split = (direction: string, ...parts: [number, unknown][]) => ({
  type: "split",
  direction,
  children: parts.map(([size, node]) => ({ size, node })),
});

const valid = split(
  "row",
  [60, widget("media")],
  [40, split("column", [50, widget("question")], [50, widget("answers")])],
);

describe("LayoutTreeSchema", () => {
  it("accepts a valid nested layout", () => {
    expect(LayoutTreeSchema.safeParse(valid).success).toBe(true);
  });

  it("accepts the float sizes the resize library reports", () => {
    const tree = split(
      "row",
      [16.327, widget("question")],
      [31.404, widget("media")],
      [52.269, widget("answers")],
    );
    expect(LayoutTreeSchema.safeParse(tree).success).toBe(true);
  });

  it("rejects a missing widget", () => {
    const tree = split(
      "row",
      [50, widget("question")],
      [50, widget("answers")],
    );
    expect(LayoutTreeSchema.safeParse(tree).success).toBe(false);
  });

  it("rejects a repeated widget", () => {
    const tree = split(
      "row",
      [34, widget("question")],
      [33, widget("question")],
      [33, widget("media")],
    );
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

describe("ParticipantTreeSchema", () => {
  it("accepts question and answers only", () => {
    const tree = split(
      "column",
      [40, widget("question")],
      [60, widget("answers")],
    );
    expect(ParticipantTreeSchema.safeParse(tree).success).toBe(true);
  });

  it("rejects a media widget", () => {
    const tree = split(
      "column",
      [34, widget("question")],
      [33, widget("answers")],
      [33, widget("media")],
    );
    expect(ParticipantTreeSchema.safeParse(tree).success).toBe(false);
  });

  it("rejects a missing answers widget", () => {
    const tree = split(
      "column",
      [50, widget("question")],
      [50, widget("question")],
    );
    expect(ParticipantTreeSchema.safeParse(tree).success).toBe(false);
  });

  it("isn't a valid projector layout either", () => {
    const tree = split(
      "column",
      [40, widget("question")],
      [60, widget("answers")],
    );
    expect(LayoutTreeSchema.safeParse(tree).success).toBe(false);
  });

  it("ships a default that is valid", () => {
    expect(
      ParticipantTreeSchema.safeParse(DEFAULT_PARTICIPANT_TREE).success,
    ).toBe(true);
  });
});
