import type { Prisma } from "@durance/db";
import type { QuestionKind } from "@durance/db/zod";

// Lowercase, strip accents and punctuation, collapse whitespace.
export function normalise(s: string) {
  return s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export type GradableQuestion = {
  kind: QuestionKind;
  options: { id: string; isCorrect: boolean }[];
  acceptedAnswers: { text: string }[];
};

export function isCorrect(
  question: GradableQuestion,
  answer: { text: string | null; optionIds: string[] },
): boolean {
  if (question.kind === "text") {
    const given = normalise(answer.text ?? "");
    return (
      given !== "" &&
      question.acceptedAnswers.some((a) => normalise(a.text) === given)
    );
  }

  const correct = new Set(
    question.options.filter((o) => o.isCorrect).map((o) => o.id),
  );
  const chosen = new Set(answer.optionIds);
  return (
    correct.size > 0 &&
    correct.size === chosen.size &&
    [...chosen].every((id) => correct.has(id))
  );
}

// Grades every answer to a question. Runs inside the lock transaction.
export async function gradeQuestion(
  tx: Prisma.TransactionClient,
  questionId: string,
) {
  const question = await tx.question.findUnique({
    where: { id: questionId },
    include: { options: true, acceptedAnswers: true },
  });
  if (!question) return;

  const answers = await tx.answer.findMany({
    where: { questionId },
    include: { selections: true },
  });

  const right: string[] = [];
  const wrong: string[] = [];
  for (const a of answers) {
    const ok = isCorrect(question, {
      text: a.text,
      optionIds: a.selections.map((s) => s.optionId),
    });
    (ok ? right : wrong).push(a.id);
  }

  await tx.answer.updateMany({
    where: { id: { in: right } },
    data: { isCorrect: true, pointsAwarded: question.points },
  });
  await tx.answer.updateMany({
    where: { id: { in: wrong } },
    data: { isCorrect: false, pointsAwarded: 0 },
  });
}
