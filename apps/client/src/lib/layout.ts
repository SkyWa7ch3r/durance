import type { LayoutNode, Widget } from "@quiz/db/customSchemas";

export type { LayoutNode, Widget };

const widget = (w: Widget): LayoutNode => ({ type: "widget", widget: w });
type WidgetNode = Extract<LayoutNode, { type: "widget" }>;

export const presets: Record<string, LayoutNode> = {
  "Three columns": {
    type: "split",
    direction: "row",
    children: [
      { size: 30, node: widget("question") },
      { size: 40, node: widget("media") },
      { size: 30, node: widget("answers") },
    ],
  },
  "Media left, question over answers": {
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
  },
};

// Returns a copy of the tree with the sizes of the split at `path` replaced.
export function withSizes(
  node: LayoutNode,
  path: number[],
  sizes: number[],
): LayoutNode {
  if (node.type === "widget") return node;

  if (path.length === 0) {
    return {
      ...node,
      children: node.children.map((c, i) => ({
        ...c,
        size: sizes[i] ?? c.size,
      })),
    };
  }

  const [head, ...rest] = path;
  return {
    ...node,
    children: node.children.map((c, i) =>
      i === head ? { ...c, node: withSizes(c.node, rest, sizes) } : c,
    ),
  };
}

function findLeaf(node: LayoutNode, w: Widget): WidgetNode | null {
  if (node.type === "widget") return node.widget === w ? node : null;
  for (const c of node.children) {
    const found = findLeaf(c.node, w);
    if (found) return found;
  }
  return null;
}

// Exchanges two widgets, with their settings. Split sizes are untouched.
export function swapWidgets(
  node: LayoutNode,
  a: Widget,
  b: Widget,
): LayoutNode {
  const leafA = findLeaf(node, a);
  const leafB = findLeaf(node, b);
  if (!leafA || !leafB) return node;

  const go = (n: LayoutNode): LayoutNode => {
    if (n.type === "widget")
      return n.widget === a ? leafB : n.widget === b ? leafA : n;
    return {
      ...n,
      children: n.children.map((c) => ({ ...c, node: go(c.node) })),
    };
  };
  return go(node);
}

// A string describing only the shape (nesting and directions), not sizes or widgets.
// Used as a React key so the resizable canvas remounts when the shape changes.
export function shapeOf(node: LayoutNode): string {
  return node.type === "widget"
    ? "w"
    : `${node.direction[0]}(${node.children.map((c) => shapeOf(c.node)).join(",")})`;
}

export type Zone = "center" | "left" | "right" | "top" | "bottom";

// Removes a widget, collapsing any split left with one child and rescaling the rest to 100.
function removeWidget(node: LayoutNode, w: Widget): LayoutNode | null {
  if (node.type === "widget") return node.widget === w ? null : node;

  const kept = node.children.flatMap((c) => {
    const n = removeWidget(c.node, w);
    return n ? [{ size: c.size, node: n }] : [];
  });
  if (kept.length === 0) return null;
  if (kept.length === 1) return kept[0].node;

  const total = kept.reduce((sum, c) => sum + c.size, 0);
  return {
    ...node,
    children: kept.map((c) => ({ ...c, size: (c.size / total) * 100 })),
  };
}

// Places `leaf` beside `target`: before it for left/top, after it for right/bottom.
function insertBeside(
  node: LayoutNode,
  target: Widget,
  leaf: LayoutNode,
  zone: Exclude<Zone, "center">,
): LayoutNode {
  const direction = zone === "left" || zone === "right" ? "row" : "column";
  const before = zone === "left" || zone === "top";

  if (node.type === "widget") {
    if (node.widget !== target) return node;
    const pair = before ? [leaf, node] : [node, leaf];
    return {
      type: "split",
      direction,
      children: pair.map((n) => ({ size: 50, node: n })),
    };
  }

  // Target is a direct child of a split running the same way: add a sibling instead of nesting.
  if (node.direction === direction) {
    const i = node.children.findIndex(
      (c) => c.node.type === "widget" && c.node.widget === target,
    );
    if (i !== -1) {
      const half = node.children[i].size / 2;
      const added = { size: half, node: leaf };
      const old = { size: half, node: node.children[i].node };
      const children = [...node.children];
      children.splice(i, 1, ...(before ? [added, old] : [old, added]));
      return { ...node, children };
    }
  }

  return {
    ...node,
    children: node.children.map((c) => ({
      ...c,
      node: insertBeside(c.node, target, leaf, zone),
    })),
  };
}

// Merges a split into its parent when both run the same way.
function flatten(node: LayoutNode): LayoutNode {
  if (node.type === "widget") return node;
  const children = node.children.flatMap((c) => {
    const n = flatten(c.node);
    if (n.type === "split" && n.direction === node.direction) {
      return n.children.map((g) => ({
        size: (c.size * g.size) / 100,
        node: g.node,
      }));
    }
    return [{ size: c.size, node: n }];
  });
  return { ...node, children };
}

export function moveWidget(
  root: LayoutNode,
  dragged: Widget,
  target: Widget,
  zone: Zone,
): LayoutNode {
  if (dragged === target) return root;
  if (zone === "center") return swapWidgets(root, dragged, target);

  const leaf = findLeaf(root, dragged);
  const rest = removeWidget(root, dragged);
  return leaf && rest ? flatten(insertBeside(rest, target, leaf, zone)) : root;
}

export function stacked(node: LayoutNode): LayoutNode {
  if (node.type === "widget") return node;
  return {
    ...node,
    direction: "column",
    children: node.children.map((c) => ({ ...c, node: stacked(c.node) })),
  };
}

export const DEFAULT_COLUMNS = 1;

export function answerColumnsOf(node: LayoutNode): number {
  return findLeaf(node, "answers")?.columns ?? DEFAULT_COLUMNS;
}

export function withAnswerColumns(
  node: LayoutNode,
  columns: number,
): LayoutNode {
  if (node.type === "widget")
    return node.widget === "answers" ? { ...node, columns } : node;
  return {
    ...node,
    children: node.children.map((c) => ({
      ...c,
      node: withAnswerColumns(c.node, columns),
    })),
  };
}
