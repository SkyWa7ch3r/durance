import { ORPCError } from "@orpc/server";
import * as z from "zod";
import { QuestionKindSchema } from "@quiz/db/zod";
import { base } from "../base";
import { isForeignKeyViolation, isNotFound } from "../errors";
import {
  QuestionWithAnswersSchema,
  questionWithAnswersInclude,
  checkAnswerShape,
} from "./utils";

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
  })
  .superRefine(checkAnswerShape);

const createQuestion = base
  .input(CreateQuestionInput)
  .output(QuestionWithAnswersSchema)
  .handler(async (req) => {
    const { quizId, options, acceptedAnswers, ...question } = req.input;

    const last = await req.context.prisma.question.aggregate({
      where: { quizId },
      _max: { position: true },
    });

    try {
      if (
        question.layoutId &&
        !(await req.context.prisma.layout.count({
          where: { id: question.layoutId },
        }))
      ) {
        throw new ORPCError("NOT_FOUND", { message: "Layout not found" });
      }
      if (
        question.mediaId &&
        !(await req.context.prisma.media.count({
          where: { id: question.mediaId },
        }))
      ) {
        throw new ORPCError("NOT_FOUND", { message: "Media not found" });
      }
      return await req.context.prisma.question.create({
        data: {
          ...question,
          quizId,
          position: (last._max.position ?? -1) + 1,
          options: { create: options.map((o, i) => ({ ...o, position: i })) },
          acceptedAnswers: {
            create: acceptedAnswers.map((text) => ({ text })),
          },
        },
        include: questionWithAnswersInclude,
      });
    } catch (e) {
      if (isForeignKeyViolation(e))
        throw new ORPCError("NOT_FOUND", { message: "Quiz not found" });
      throw e;
    }
  });

const readQuestion = base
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

const readQuestions = base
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
});

const updateQuestion = base
  .input(UpdateQuestionInput)
  .output(QuestionWithAnswersSchema)
  .handler(async ({ input, context: { prisma } }) => {
    const { id, answers, ...fields } = input;

    return prisma.$transaction(async (tx) => {
      if (
        !(await tx.question.findUnique({ where: { id }, select: { id: true } }))
      ) {
        throw new ORPCError("NOT_FOUND");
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

      return tx.question.update({
        where: { id },
        data: { ...fields, ...(answers && { kind: answers.kind }) },
        include: questionWithAnswersInclude,
      });
    });
  });

const deleteQuestion = base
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

export const questionRouter = {
  create: createQuestion,
  read: readQuestion,
  readMany: readQuestions,
  update: updateQuestion,
  delete: deleteQuestion,
};
