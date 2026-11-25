import * as z from "zod";

export const WidgetSchema = z.enum(["question", "answers", "media"]);
export type Widget = z.infer<typeof WidgetSchema>;

export type LayoutNode =
  | { type: "widget"; widget: Widget; columns?: number }
  | {
      type: "split";
      direction: "row" | "column";
      children: { size: number; node: LayoutNode }[]; // sizes are percentages
    };

// Shape only. The type is written out by hand because the schema refers to itself.
export const LayoutNodeSchema: z.ZodType<LayoutNode> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.object({
      type: z.literal("widget"),
      widget: WidgetSchema,
      columns: z.number().int().min(1).max(4).optional(),
    }),
    z.object({
      type: z.literal("split"),
      direction: z.enum(["row", "column"]),
      children: z
        .array(
          z.object({
            size: z.number().positive().max(100),
            node: LayoutNodeSchema,
          }),
        )
        .min(2)
        .max(3),
    }),
  ]),
);

function widgetsIn(node: LayoutNode): Widget[] {
  return node.type === "widget"
    ? [node.widget]
    : node.children.flatMap((c) => widgetsIn(c.node));
}

function sizesAddUp(node: LayoutNode): boolean {
  if (node.type === "widget") return true;
  const total = node.children.reduce((sum, c) => sum + c.size, 0);
  return (
    Math.abs(total - 100) <= 1 && node.children.every((c) => sizesAddUp(c.node))
  );
}

// Shape plus the rules a stored layout must obey.
export const LayoutTreeSchema = LayoutNodeSchema.superRefine((tree, ctx) => {
  const found = widgetsIn(tree).sort().join();
  const expected = [...WidgetSchema.options].sort().join();
  if (found !== expected) {
    ctx.addIssue({
      code: "custom",
      message:
        "A layout must contain question, answers and media exactly once each",
    });
  }
  if (!sizesAddUp(tree)) {
    ctx.addIssue({
      code: "custom",
      message: "Sizes in each split must add up to 100",
    });
  }
});
