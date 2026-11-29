import type { Prisma } from "@durance/db";

export type Placed = {
  id: string;
  position: number;
  categoryPosition: number | null;
};

// The order questions play in: uncategorised first, then by category, then by position within it.
export function runningOrder(questions: Placed[]) {
  return [...questions]
    .sort(
      (a, b) =>
        (a.categoryPosition ?? -1) - (b.categoryPosition ?? -1) ||
        a.position - b.position ||
        a.id.localeCompare(b.id),
    )
    .map((q, i) => ({ id: q.id, position: i }));
}

// Rewrites every question's position so the quiz plays in running order.
export async function renumberQuiz(
  tx: Prisma.TransactionClient,
  quizId: string,
) {
  const rows = await tx.question.findMany({
    where: { quizId },
    select: {
      id: true,
      position: true,
      category: { select: { position: true } },
    },
  });

  const target = runningOrder(
    rows.map((r) => ({
      id: r.id,
      position: r.position,
      categoryPosition: r.category?.position ?? null,
    })),
  );

  const current = new Map(rows.map((r) => [r.id, r.position]));
  for (const t of target) {
    if (current.get(t.id) !== t.position) {
      await tx.question.update({
        where: { id: t.id },
        data: { position: t.position },
      });
    }
  }
}
