import * as z from "zod";
import { LayoutTreeSchema } from "@quiz/db/customSchemas";

export const LayoutOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  desktop: LayoutTreeSchema,
  mobile: LayoutTreeSchema.nullable(),
  desktopColumns: z.number().int().min(1).max(4),
  mobileColumns: z.number().int().min(1).max(4),
  createdAt: z.date(),
  updatedAt: z.date(),
});

type LayoutRow = {
  id: string;
  name: string;
  desktop: unknown;
  mobile: unknown;
  desktopColumns: number;
  mobileColumns: number;
  createdAt: Date;
  updatedAt: Date;
};

// Prisma hands back JSON as an untyped value. Parsing it gives typed trees,
// and fails loudly here if a stored row is malformed.
export function toLayout(row: LayoutRow) {
  return {
    ...row,
    desktop: LayoutTreeSchema.parse(row.desktop),
    mobile: row.mobile === null ? null : LayoutTreeSchema.parse(row.mobile),
  };
}
