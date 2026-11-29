import { ORPCError } from "@orpc/server";
import * as z from "zod";
import { QuizSchema, QuizStatusSchema } from "@durance/db/zod";
import { protectedBase } from "../middleware";
import { isNotFound, isUniqueViolation } from "../errors";
import { QuizWithQuestionsSchema, quizWithQuestionsInclude } from "./utils";

const slug = z
  .string()
  .min(1)
  .regex(/^[a-z0-9-]+$/);

// admin
const createQuiz = protectedBase
  .input(z.object({ slug, title: z.string().trim().min(1) }))
  .output(QuizSchema)
  .handler(async (req) => {
    try {
      return await req.context.prisma.quiz.create({ data: req.input });
    } catch (e) {
      if (isUniqueViolation(e))
        throw new ORPCError("CONFLICT", { message: "Slug already in use" });
      throw e;
    }
  });

// admin: includes the answer key, so never expose it to players
const readQuiz = protectedBase
  .input(z.object({ id: z.string() }))
  .output(QuizWithQuestionsSchema)
  .handler(async (req) => {
    const quiz = await req.context.prisma.quiz.findUnique({
      where: { id: req.input.id },
      include: quizWithQuestionsInclude,
    });
    if (!quiz) throw new ORPCError("NOT_FOUND");
    return quiz;
  });

// admin
const readQuizzes = protectedBase
  .output(
    z.array(
      QuizSchema.extend({
        questionCount: z.number().int(),
        categoryCount: z.number().int(),
      }),
    ),
  )
  .handler(async ({ context: { prisma } }) =>
    (
      await prisma.quiz.findMany({
        orderBy: { createdAt: "desc" },
        include: { _count: { select: { questions: true, categories: true } } },
      })
    ).map(({ _count, ...quiz }) => ({
      ...quiz,
      questionCount: _count.questions,
      categoryCount: _count.categories,
    })),
  );

// admin
const updateQuiz = protectedBase
  .input(
    z.object({
      id: z.string(),
      slug: slug.optional(),
      title: z.string().trim().min(1).optional(),
      status: QuizStatusSchema.optional(),
    }),
  )
  .output(QuizSchema)
  .handler(async (req) => {
    const { id, ...data } = req.input;
    try {
      return await req.context.prisma.quiz.update({ where: { id }, data });
    } catch (e) {
      if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
      if (isUniqueViolation(e))
        throw new ORPCError("CONFLICT", { message: "Slug already in use" });
      throw e;
    }
  });

// admin: refuses if any session exists, because deleting would cascade away its answers
const deleteQuiz = protectedBase
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async (req) => {
    const sessions = await req.context.prisma.session.count({
      where: { quizId: req.input.id },
    });
    if (sessions > 0) {
      throw new ORPCError("CONFLICT", {
        message: "Quiz has sessions and can't be deleted",
      });
    }
    try {
      await req.context.prisma.quiz.delete({ where: { id: req.input.id } });
    } catch (e) {
      if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
      throw e;
    }
    return { id: req.input.id };
  });

export const quizRouter = {
  create: createQuiz,
  read: readQuiz,
  readMany: readQuizzes,
  update: updateQuiz,
  delete: deleteQuiz,
};
