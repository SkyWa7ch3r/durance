import { describe, expect, it } from "vitest";
import { DEFAULT_PARTICIPANT_TREE } from "@durance/db/customSchemas";
import { toLayout } from "../../src/layouts/utils";

const w = (widget: string) => ({ type: "widget", widget });
const projector = {
  type: "split",
  direction: "row",
  children: [
    { size: 34, node: w("question") },
    { size: 33, node: w("media") },
    { size: 33, node: w("answers") },
  ],
};
const base = {
  id: "l1",
  name: "L",
  projector,
  projectorColumns: 1,
  participantColumns: 1,
  mobileColumns: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("toLayout", () => {
  it("fills in the default participant layout when none was stored", () => {
    expect(toLayout({ ...base, participant: null }).participant).toEqual(
      DEFAULT_PARTICIPANT_TREE,
    );
  });

  it("replaces a stored participant layout that no longer validates", () => {
    expect(toLayout({ ...base, participant: projector }).participant).toEqual(
      DEFAULT_PARTICIPANT_TREE,
    );
  });

  it("keeps a valid stored participant layout", () => {
    const stored = {
      type: "split",
      direction: "column",
      children: [
        { size: 50, node: w("question") },
        { size: 50, node: w("answers") },
      ],
    };
    expect(toLayout({ ...base, participant: stored }).participant).toEqual(
      stored,
    );
  });
});
