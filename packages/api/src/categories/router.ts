import { ORPCError } from "@orpc/server";
import * as z from "zod";
import { protectedBase } from "../middleware";
import {
  isForeignKeyViolation,
  isNotFound,
  isUniqueViolation,
} from "../errors";
import { renumberQuiz } from "./order";

const name = z.string().trim().min(1).max(60);
// null (or an empty string) clears it, and leaving it out changes nothing
const description = z.string().trim().max(280).nullable();
// a Lucide icon name, like "flask-conical". The client checks it against the real list.
const icon = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .max(60)
  .nullable();

const CategoryOutput = z.object({
  id: z.string(),
  quizId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  icon: z.string().nullable(),
  position: z.number().int(),
  questionCount: z.number().int(),
});

const withCount = { _count: { select: { questions: true } } } as const;

type Row = {
  id: string;
  quizId: string;
  name: string;
  description: string | null;
  icon: string | null;
  position: number;
  _count: { questions: number };
};

const toOutput = ({ _count, ...category }: Row) => ({
  ...category,
  questionCount: _count.questions,
});

const duplicateName = () =>
  new ORPCError("CONFLICT", {
    message: "This quiz already has a category with that name",
  });

const createCategory = protectedBase
  .input(
    z.object({
      quizId: z.uuidv7(),
      name,
      description: description.optional(),
      icon: icon.optional(),
    }),
  )
  .output(CategoryOutput)
  .handler(async ({ input, context: { prisma } }) => {
    try {
      return await prisma.$transaction(async (tx) => {
        const last = await tx.category.aggregate({
          where: { quizId: input.quizId },
          _max: { position: true },
        });
        return toOutput(
          await tx.category.create({
            data: {
              quizId: input.quizId,
              name: input.name,
              description: input.description || null,
              icon: input.icon || null,
              position: (last._max.position ?? -1) + 1,
            },
            include: withCount,
          }),
        );
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw duplicateName();
      if (isForeignKeyViolation(e))
        throw new ORPCError("NOT_FOUND", { message: "Quiz not found" });
      throw e;
    }
  });

const readCategories = protectedBase
  .input(z.object({ quizId: z.uuidv7() }))
  .output(z.array(CategoryOutput))
  .handler(async ({ input, context: { prisma } }) =>
    (
      await prisma.category.findMany({
        where: { quizId: input.quizId },
        orderBy: { position: "asc" },
        include: withCount,
      })
    ).map(toOutput),
  );

const renameCategory = protectedBase
  .input(
    z.object({
      id: z.uuidv7(),
      name,
      description: description.optional(),
      icon: icon.optional(),
    }),
  )
  .output(CategoryOutput)
  .handler(async ({ input, context: { prisma } }) => {
    try {
      return toOutput(
        await prisma.category.update({
          where: { id: input.id },
          data: {
            name: input.name,
            ...(input.description !== undefined && {
              description: input.description || null,
            }),
            ...(input.icon !== undefined && { icon: input.icon || null }),
          },
          include: withCount,
        }),
      );
    } catch (e) {
      if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
      if (isUniqueViolation(e)) throw duplicateName();
      throw e;
    }
  });

// Put the categories in a new order. Questions follow, because the whole quiz is renumbered.
const reorderCategories = protectedBase
  .input(z.object({ quizId: z.uuidv7(), ids: z.array(z.uuidv7()).max(100) }))
  .output(z.array(CategoryOutput))
  .handler(async ({ input, context: { prisma } }) =>
    prisma.$transaction(async (tx) => {
      const existing = await tx.category.findMany({
        where: { quizId: input.quizId },
        select: { id: true },
      });
      const sameSet =
        existing.length === input.ids.length &&
        new Set(input.ids).size === input.ids.length &&
        existing.every((c) => input.ids.includes(c.id));
      if (!sameSet) {
        throw new ORPCError("BAD_REQUEST", {
          message: "Send every category of the quiz, once each",
        });
      }

      for (const [position, id] of input.ids.entries()) {
        await tx.category.update({ where: { id }, data: { position } });
      }
      await renumberQuiz(tx, input.quizId);

      return (
        await tx.category.findMany({
          where: { quizId: input.quizId },
          orderBy: { position: "asc" },
          include: withCount,
        })
      ).map(toOutput);
    }),
  );

const deleteCategory = protectedBase
  .input(z.object({ id: z.uuidv7() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { prisma } }) => {
    await prisma.$transaction(async (tx) => {
      const used = await tx.question.count({ where: { categoryId: input.id } });
      if (used > 0) {
        throw new ORPCError("CONFLICT", {
          message: `${used} question${used === 1 ? " is" : "s are"} still in this category. Move ${used === 1 ? "it" : "them"} out first`,
        });
      }
      try {
        await tx.category.delete({ where: { id: input.id } });
      } catch (e) {
        if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
        throw e;
      }
    });
    return { id: input.id };
  });

export const categoryRouter = {
  create: createCategory,
  readMany: readCategories,
  rename: renameCategory,
  reorder: reorderCategories,
  delete: deleteCategory,
};
