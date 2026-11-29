import * as z from "zod";
import {
  AcceptedAnswerSchema,
  OptionSchema,
  QuestionSchema,
  QuizSchema,
} from "@durance/db/zod";

export const QuizWithQuestionsSchema = QuizSchema.extend({
  questions: z.array(
    QuestionSchema.extend({
      options: z.array(OptionSchema),
      acceptedAnswers: z.array(AcceptedAnswerSchema),
    }),
  ),
});

export const quizWithQuestionsInclude = {
  questions: {
    orderBy: { position: "asc" },
    include: {
      options: { orderBy: { position: "asc" } },
      acceptedAnswers: true,
    },
  },
} as const;
