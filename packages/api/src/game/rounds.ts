// Where a quiz goes next, given its questions in running order.
export type RoundQuestion = { id: string; categoryId: string | null };

export type Entry = "category" | "preview";
export type After = "preview" | "category" | "standings" | "leaderboard";

// The screen shown on arriving at a question: the category's title card if it starts one.
export function entryTo(questions: RoundQuestion[], index: number): Entry {
  const q = questions[index];
  if (!q?.categoryId) return "preview";
  return index === 0 || questions[index - 1].categoryId !== q.categoryId
    ? "category"
    : "preview";
}

// Categories in the order they play. Only categories that have questions count.
export function categoryOrder(questions: RoundQuestion[]): string[] {
  const order: string[] = [];
  for (const q of questions) {
    if (q.categoryId && !order.includes(q.categoryId)) order.push(q.categoryId);
  }
  return order;
}

// A leaderboard follows a category unless it is one of the last two. Those are held back
// so the final standings land with some tension.
export function standingsDue(
  questions: RoundQuestion[],
  categoryId: string,
): boolean {
  const order = categoryOrder(questions);
  const position = order.indexOf(categoryId);
  return position !== -1 && position <= order.length - 3;
}

// What comes after question `index` is finished, whether it was revealed or skipped.
export function afterQuestion(
  questions: RoundQuestion[],
  index: number,
): After {
  if (index >= questions.length - 1) return "leaderboard";

  const current = questions[index];
  const next = questions[index + 1];
  const endsCategory =
    !!current.categoryId && current.categoryId !== next.categoryId;

  if (endsCategory && standingsDue(questions, current.categoryId!))
    return "standings";
  return entryTo(questions, index + 1);
}
