import * as z from "zod";
import {
  AcceptedAnswerSchema,
  OptionSchema,
  QuestionSchema,
} from "@durance/db/zod";

export const QuestionWithAnswersSchema = QuestionSchema.extend({
  options: z.array(OptionSchema),
  acceptedAnswers: z.array(AcceptedAnswerSchema),
});

export const questionWithAnswersInclude = {
  options: { orderBy: { position: "asc" } },
  acceptedAnswers: true,
} as const;

export function checkAnswerShape(
  q: {
    kind: "single" | "multiple" | "text";
    options: { isCorrect: boolean }[];
    acceptedAnswers: string[];
  },
  ctx: z.core.$RefinementCtx,
) {
  const fail = (path: string, message: string) =>
    ctx.addIssue({ code: "custom", path: [path], message });
  const correct = q.options.filter((o) => o.isCorrect).length;

  if (q.kind === "text") {
    if (q.options.length > 0) fail("options", "Text questions have no options");
    if (q.acceptedAnswers.length === 0)
      fail("acceptedAnswers", "Add at least one accepted answer");
    return;
  }
  if (q.acceptedAnswers.length > 0)
    fail("acceptedAnswers", "Only text questions have accepted answers");
  if (q.options.length < 2) fail("options", "Add at least two options");
  if (q.kind === "single" && correct !== 1)
    fail("options", "Mark exactly one option correct");
  if (q.kind === "multiple" && correct < 1)
    fail("options", "Mark at least one option correct");
}
