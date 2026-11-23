import { base } from '../index';
import { z } from 'zod';
import { QuestionSchema } from '@quiz/db/zod';

const createQuestion = base.handler(async (req) => {
  console.log(req);
});

const readQuestion = base
  .input(z.object({id: z.uuidv7()}))
  .handler(async (req) => {
    return await req.context.prisma.question.findUnique({
      where: {
        id: req.input.id,
      },
      include: {
        options: true,
        answers: true,
        acceptedAnswers: true,
      }
    });
  });

const readQuestions = base
  .input(QuestionSchema.partial().required({ id: true, quizId: true }))
  .handler(async (req) => {
    return await req.context.prisma.question.findMany({
      where: {
        quizId: req.input.id,
      },
      include: {
        options: true,
        answers: true,
        acceptedAnswers: true,
      }
    });
  });

const updateQuestion = base
  .input(QuestionSchema.partial().required({ id: true }))
  .handler(async (req) => {
    return await req.context.prisma.question.update({
      where: {
        id: req.input.id,
      },
      data: req.input,
    });
  });

const deleteQuestion = base
  .input(QuestionSchema.partial().required({ id: true }))
  .handler(async (req) => {
    return await req.context.prisma.question.delete({
      where: {
        id: req.input.id,
      },
    });
  });


export const questionRouter = {
  create: createQuestion,
  read: readQuestion,
  readMany: readQuestions,
  update: updateQuestion,
  delete: deleteQuestion,
}