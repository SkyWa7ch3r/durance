import { ORPCError } from "@orpc/server";
import * as z from "zod";
import { LayoutTreeSchema } from "@quiz/db/customSchemas";
import { Prisma } from "@quiz/db";
import { base } from "../base";
import { isNotFound } from "../errors";
import { LayoutOutputSchema, toLayout } from "./utils";

const name = z.string().trim().min(1).max(80);
const columns = z.number().int().min(1).max(4);

const createLayout = base
  .input(
    z.object({
      name,
      desktop: LayoutTreeSchema,
      mobile: LayoutTreeSchema.nullable().default(null), // null = auto-stack
      desktopColumns: columns.default(1),
      mobileColumns: columns.default(1),
    }),
  )
  .output(LayoutOutputSchema)
  .handler(async ({ input, context: { prisma } }) =>
    toLayout(
      await prisma.layout.create({
        data: {
          name: input.name,
          desktop: input.desktop,
          mobile: input.mobile ?? Prisma.DbNull,
          desktopColumns: input.desktopColumns,
          mobileColumns: input.mobileColumns,
        },
      }),
    ),
  );

const readLayout = base
  .input(z.object({ id: z.uuidv7() }))
  .output(LayoutOutputSchema)
  .handler(async ({ input, context: { prisma } }) => {
    const layout = await prisma.layout.findUnique({ where: { id: input.id } });
    if (!layout) throw new ORPCError("NOT_FOUND");
    return toLayout(layout);
  });

const readLayouts = base
  .output(z.array(LayoutOutputSchema))
  .handler(async ({ context: { prisma } }) =>
    (await prisma.layout.findMany({ orderBy: { createdAt: "asc" } })).map(
      toLayout,
    ),
  );

const updateLayout = base
  .input(
    z.object({
      id: z.uuidv7(),
      name: name.optional(),
      desktop: LayoutTreeSchema.optional(),
      mobile: LayoutTreeSchema.nullable().optional(), // null = back to auto-stack, omitted = unchanged
      desktopColumns: columns.optional(),
      mobileColumns: columns.optional(),
    }),
  )
  .output(LayoutOutputSchema)
  .handler(async ({ input, context: { prisma } }) => {
    const { id, mobile, ...rest } = input;
    try {
      return toLayout(
        await prisma.layout.update({
          where: { id },
          data: {
            ...rest,
            ...(mobile !== undefined && { mobile: mobile ?? Prisma.DbNull }),
          },
        }),
      );
    } catch (e) {
      if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
      throw e;
    }
  });

const deleteLayout = base
  .input(z.object({ id: z.uuidv7() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { prisma } }) => {
    // The check and the delete share a transaction so nothing can start using it in between
    await prisma.$transaction(async (tx) => {
      const used = await tx.question.count({ where: { layoutId: input.id } });
      if (used > 0) {
        throw new ORPCError("CONFLICT", {
          message: `${used} question${used === 1 ? "" : "s"} use this layout`,
        });
      }
      try {
        await tx.layout.delete({ where: { id: input.id } });
      } catch (e) {
        if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
        throw e;
      }
    });
    return { id: input.id };
  });

export const layoutRouter = {
  create: createLayout,
  read: readLayout,
  readMany: readLayouts,
  update: updateLayout,
  delete: deleteLayout,
};
