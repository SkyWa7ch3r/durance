import { ORPCError } from "@orpc/server";
import * as z from "zod";
import { QuestionKindSchema } from "@durance/db/zod";
import { protectedBase } from "../middleware";
import { isForeignKeyViolation, isNotFound } from "../errors";
import {
  QuestionWithAnswersSchema,
  questionWithAnswersInclude,
  checkAnswerShape,
} from "./utils";
import { renumberQuiz } from "../categories/order";

const CreateQuestionInput = z
  .object({
    quizId: z.string(),
    kind: QuestionKindSchema.default("single"),
    prompt: z.string().trim().min(1),
    timeLimit: z.number().int().min(5).max(600).default(30),
    points: z.number().int().min(0).default(1),
    options: z
      .array(
        z.object({ text: z.string().trim().min(1), isCorrect: z.boolean() }),
      )
      .default([]),
    acceptedAnswers: z.array(z.string().trim().min(1)).default([]),
    layoutId: z.uuidv7().nullable().default(null),
    mediaId: z.uuidv7().nullable().default(null),
    categoryId: z.uuidv7().nullable().default(null),
    explanation: z.string().trim().max(500).nullable().default(null),
  })
  .superRefine(checkAnswerShape);

const createQuestion = protectedBase
  .input(CreateQuestionInput)
  .output(QuestionWithAnswersSchema)
  .handler(async ({ input, context: { prisma } }) => {
    const { quizId, options, acceptedAnswers, ...question } = input;

    try {
      return await prisma.$transaction(async (tx) => {
        if (
          question.layoutId &&
          !(await tx.layout.count({ where: { id: question.layoutId } }))
        ) {
          throw new ORPCError("NOT_FOUND", { message: "Layout not found" });
        }
        if (
          question.mediaId &&
          !(await tx.media.count({ where: { id: question.mediaId } }))
        ) {
          throw new ORPCError("NOT_FOUND", { message: "Media not found" });
        }
        if (
          question.categoryId &&
          !(await tx.category.count({
            where: { id: question.categoryId, quizId },
          }))
        ) {
          throw new ORPCError("NOT_FOUND", {
            message: "Category not found in this quiz",
          });
        }

        const last = await tx.question.aggregate({
          where: { quizId },
          _max: { position: true },
        });

        const created = await tx.question.create({
          data: {
            ...question,
            quizId,
            position: (last._max.position ?? -1) + 1,
            options: { create: options.map((o, i) => ({ ...o, position: i })) },
            acceptedAnswers: {
              create: acceptedAnswers.map((text) => ({ text })),
            },
          },
          select: { id: true },
        });

        // The new question starts at the end of the quiz. Renumbering moves it to the end of its category.
        await renumberQuiz(tx, quizId);

        // Read it back, because the position changed after the create
        return tx.question.findUniqueOrThrow({
          where: { id: created.id },
          include: questionWithAnswersInclude,
        });
      });
    } catch (e) {
      if (isForeignKeyViolation(e))
        throw new ORPCError("NOT_FOUND", { message: "Quiz not found" });
      throw e;
    }
  });

const readQuestion = protectedBase
  .input(z.object({ id: z.uuidv7() }))
  .output(QuestionWithAnswersSchema)
  .handler(async ({ input, context: { prisma } }) => {
    const question = await prisma.question.findUnique({
      where: { id: input.id },
      include: questionWithAnswersInclude,
    });
    if (!question)
      throw new ORPCError("NOT_FOUND", { message: "Question not found" });
    return question;
  });

const readQuestions = protectedBase
  .input(z.object({ quizId: z.uuidv7() }))
  .output(z.array(QuestionWithAnswersSchema))
  .handler(async ({ input, context: { prisma } }) =>
    prisma.question.findMany({
      where: { quizId: input.quizId },
      orderBy: { position: "asc" },
      include: questionWithAnswersInclude,
    }),
  );

const UpdateQuestionInput = z.object({
  id: z.string(),
  prompt: z.string().trim().min(1).optional(),
  timeLimit: z.number().int().min(5).max(600).optional(),
  points: z.number().int().min(0).optional(),
  layoutId: z.uuidv7().nullable().optional(),
  mediaId: z.uuidv7().nullable().optional(), // null = remove the media, omitted = unchanged
  categoryId: z.uuidv7().nullable().optional(), // null = no category, omitted = unchanged
  answers: z
    .object({
      kind: QuestionKindSchema,
      options: z.array(
        z.object({ text: z.string().trim().min(1), isCorrect: z.boolean() }),
      ),
      acceptedAnswers: z.array(z.string().trim().min(1)),
    })
    .superRefine(checkAnswerShape)
    .optional(),
  explanation: z.string().trim().max(500).nullable().optional(),
});

const updateQuestion = protectedBase
  .input(UpdateQuestionInput)
  .output(QuestionWithAnswersSchema)
  .handler(async ({ input, context: { prisma } }) => {
    const { id, answers, ...fields } = input;

    return prisma.$transaction(async (tx) => {
      const existing = await tx.question.findUnique({
        where: { id },
        select: { quizId: true, categoryId: true },
      });
      if (!existing) throw new ORPCError("NOT_FOUND");
      if (
        fields.categoryId &&
        !(await tx.category.count({
          where: { id: fields.categoryId, quizId: existing.quizId },
        }))
      ) {
        throw new ORPCError("NOT_FOUND", {
          message: "Category not found in this quiz",
        });
      }
      if (
        fields.layoutId &&
        !(await tx.layout.findUnique({
          where: { id: fields.layoutId },
          select: { id: true },
        }))
      ) {
        throw new ORPCError("NOT_FOUND", { message: "Layout not found" });
      }
      if (
        fields.mediaId &&
        !(await tx.media.findUnique({
          where: { id: fields.mediaId },
          select: { id: true },
        }))
      ) {
        throw new ORPCError("NOT_FOUND", { message: "Media not found" });
      }

      if (answers) {
        if ((await tx.answer.count({ where: { questionId: id } })) > 0) {
          throw new ORPCError("CONFLICT", {
            message:
              "This question has been answered in a session, so its answers can't change",
          });
        }
        await tx.option.deleteMany({ where: { questionId: id } });
        await tx.acceptedAnswer.deleteMany({ where: { questionId: id } });
        await tx.option.createMany({
          data: answers.options.map((o, i) => ({
            ...o,
            questionId: id,
            position: i,
          })),
        });
        await tx.acceptedAnswer.createMany({
          data: answers.acceptedAnswers.map((text) => ({
            text,
            questionId: id,
          })),
        });
      }

      const moving =
        fields.categoryId !== undefined &&
        fields.categoryId !== existing.categoryId;
      // A question that changes category goes to the end of its new one
      const last = moving
        ? await tx.question.aggregate({
            where: { quizId: existing.quizId },
            _max: { position: true },
          })
        : null;

      const updated = await tx.question.update({
        where: { id },
        data: {
          ...fields,
          ...(answers && { kind: answers.kind }),
          ...(last && { position: (last._max.position ?? -1) + 1 }),
        },
        include: questionWithAnswersInclude,
      });

      if (!moving) return updated;
      await renumberQuiz(tx, existing.quizId);
      return tx.question.findUniqueOrThrow({
        where: { id },
        include: questionWithAnswersInclude,
      });
    });
  });

const deleteQuestion = protectedBase
  .input(z.object({ id: z.uuidv7() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { prisma } }) => {
    if ((await prisma.answer.count({ where: { questionId: input.id } })) > 0) {
      throw new ORPCError("CONFLICT", {
        message:
          "This question has been answered in a session and can't be deleted",
      });
    }
    try {
      await prisma.question.delete({ where: { id: input.id } });
    } catch (e) {
      if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
      throw e;
    }
    return { id: input.id };
  });

// Puts one bucket's questions (a category's, or the uncategorised ones) in a new order.
const reorderQuestions = protectedBase
  .input(
    z.object({
      quizId: z.uuidv7(),
      categoryId: z.uuidv7().nullable(),
      ids: z.array(z.uuidv7()).max(500),
    }),
  )
  .output(z.object({ ok: z.literal(true) }))
  .handler(async ({ input, context: { prisma } }) =>
    prisma.$transaction(async (tx) => {
      const current = await tx.question.findMany({
        where: { quizId: input.quizId, categoryId: input.categoryId },
        select: { id: true, position: true },
      });
      const sameSet =
        current.length === input.ids.length &&
        new Set(input.ids).size === input.ids.length &&
        current.every((q) => input.ids.includes(q.id));
      if (!sameSet) {
        throw new ORPCError("BAD_REQUEST", {
          message: "Send every question of that category, once each",
        });
      }

      // The bucket keeps the positions it already occupies, handed out in the new order
      const slots = current.map((q) => q.position).sort((a, b) => a - b);
      for (const [i, id] of input.ids.entries()) {
        await tx.question.update({
          where: { id },
          data: { position: slots[i] },
        });
      }
      await renumberQuiz(tx, input.quizId);
      return { ok: true as const };
    }),
  );

export const questionRouter = {
  create: createQuestion,
  read: readQuestion,
  readMany: readQuestions,
  update: updateQuestion,
  delete: deleteQuestion,
  reorder: reorderQuestions,
};
