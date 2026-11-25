import { describe, expect, it } from "vitest";
import { runningOrder, type Placed } from "../../src/categories/order";

const q = (
  id: string,
  position: number,
  categoryPosition: number | null,
): Placed => ({
  id,
  position,
  categoryPosition,
});

const ids = (list: ReturnType<typeof runningOrder>) => list.map((x) => x.id);

describe("runningOrder", () => {
  it("plays uncategorised questions first, then categories in order", () => {
    const list = [
      q("a", 0, 1),
      q("b", 1, 0),
      q("c", 2, null),
      q("d", 3, 0),
      q("e", 4, 1),
    ];
    expect(ids(runningOrder(list))).toEqual(["c", "b", "d", "a", "e"]);
  });

  it("keeps questions in their position order within a category", () => {
    const list = [q("x", 5, 0), q("y", 2, 0), q("z", 9, 0)];
    expect(ids(runningOrder(list))).toEqual(["y", "x", "z"]);
  });

  it("numbers the result from 0 with no gaps", () => {
    const list = [q("a", 10, 2), q("b", 40, 0), q("c", 25, null)];
    expect(runningOrder(list).map((x) => x.position)).toEqual([0, 1, 2]);
  });

  it("leaves an already correct order alone", () => {
    const list = [q("a", 0, null), q("b", 1, 0), q("c", 2, 0), q("d", 3, 1)];
    expect(runningOrder(list)).toEqual([
      { id: "a", position: 0 },
      { id: "b", position: 1 },
      { id: "c", position: 2 },
      { id: "d", position: 3 },
    ]);
  });

  it("breaks ties the same way every time", () => {
    const list = [q("b", 1, 0), q("a", 1, 0)];
    expect(ids(runningOrder(list))).toEqual(["a", "b"]);
    expect(ids(runningOrder([...list].reverse()))).toEqual(["a", "b"]);
  });

  it("handles a quiz with no categories at all", () => {
    const list = [q("a", 3, null), q("b", 1, null), q("c", 2, null)];
    expect(ids(runningOrder(list))).toEqual(["b", "c", "a"]);
  });
});
