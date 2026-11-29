import * as z from "zod";
import { SessionSchema } from "@durance/db/zod";

export const SessionSummarySchema = SessionSchema.extend({
  quizTitle: z.string(),
  participantCount: z.number().int(),
});

export const sessionSummaryInclude = {
  quiz: { select: { title: true } },
  _count: { select: { participants: true } },
} as const;

export function toSummary<
  T extends { quiz: { title: string }; _count: { participants: number } },
>(row: T) {
  const { quiz, _count, ...session } = row;
  return {
    ...session,
    quizTitle: quiz.title,
    participantCount: _count.participants,
  };
}
