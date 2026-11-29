import { ORPCError } from "@orpc/server";
import * as z from "zod";
import {
  DEFAULT_PARTICIPANT_TREE,
  LayoutTreeSchema,
  ParticipantTreeSchema,
} from "@durance/db/customSchemas";
import { protectedBase } from "../middleware";
import { isNotFound } from "../errors";
import { LayoutOutputSchema, toLayout } from "./utils";

const name = z.string().trim().min(1).max(80);
const columns = z.number().int().min(1).max(4);

const createLayout = protectedBase
  .input(
    z.object({
      name,
      projector: LayoutTreeSchema,
      participant: ParticipantTreeSchema.default(DEFAULT_PARTICIPANT_TREE),
      projectorColumns: columns.default(1),
      participantColumns: columns.default(1),
      mobileColumns: columns.default(1),
    }),
  )
  .output(LayoutOutputSchema)
  .handler(async ({ input, context: { prisma } }) =>
    toLayout(await prisma.layout.create({ data: input })),
  );

const readLayout = protectedBase
  .input(z.object({ id: z.uuidv7() }))
  .output(LayoutOutputSchema)
  .handler(async ({ input, context: { prisma } }) => {
    const layout = await prisma.layout.findUnique({ where: { id: input.id } });
    if (!layout) throw new ORPCError("NOT_FOUND");
    return toLayout(layout);
  });

const readLayouts = protectedBase
  .output(z.array(LayoutOutputSchema))
  .handler(async ({ context: { prisma } }) =>
    (await prisma.layout.findMany({ orderBy: { createdAt: "asc" } })).map(
      toLayout,
    ),
  );

const updateLayout = protectedBase
  .input(
    z.object({
      id: z.uuidv7(),
      name: name.optional(),
      projector: LayoutTreeSchema.optional(),
      participant: ParticipantTreeSchema.optional(),
      projectorColumns: columns.optional(),
      participantColumns: columns.optional(),
      mobileColumns: columns.optional(),
    }),
  )
  .output(LayoutOutputSchema)
  .handler(async ({ input, context: { prisma } }) => {
    const { id, ...data } = input;
    try {
      return toLayout(await prisma.layout.update({ where: { id }, data }));
    } catch (e) {
      if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
      throw e;
    }
  });

const deleteLayout = protectedBase
  .input(z.object({ id: z.uuidv7() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { prisma } }) => {
    // The check and the delete share a transaction so nothing can start using it in between
    await prisma.$transaction(async (tx) => {
      const used = await tx.question.count({ where: { layoutId: input.id } });
      if (used > 0) {
        throw new ORPCError("CONFLICT", {
          message: `${used} question${used === 1 ? " uses" : "s use"} this layout`,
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
