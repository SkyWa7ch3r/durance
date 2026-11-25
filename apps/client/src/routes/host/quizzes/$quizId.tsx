import { useRef, useState, type SubmitEvent } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import type { QuestionKind } from "@quiz/db/zod";
import { api } from "../../../lib/orpc";

export const Route = createFileRoute("/host/quizzes/$quizId")({
  loader: async ({ params }) => {
    const [quiz, layouts, media, categories] = await Promise.all([
      api.quiz.read({ id: params.quizId }),
      api.layout.readMany(),
      api.media.readMany(),
      api.category.readMany({ quizId: params.quizId }),
    ]);
    return { quiz, layouts, media, categories };
  },
  component: QuizEditor,
});

type Question = Awaited<ReturnType<typeof api.quiz.read>>["questions"][number];
type Option = { text: string; isCorrect: boolean };
type Category = Awaited<ReturnType<typeof api.category.readMany>>[number];

const blankOptions = (): Option[] => [
  { text: "", isCorrect: false },
  { text: "", isCorrect: false },
];

function QuizEditor() {
  const { quiz, layouts, media, categories } = Route.useLoaderData();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);

  // null = adding a new question, otherwise the id of the question being edited
  const [editingId, setEditingId] = useState<string | null>(null);
  const [layoutId, setLayoutId] = useState(""); // "" = none
  const [mediaId, setMediaId] = useState(""); // "" = none
  const [categoryId, setCategoryId] = useState(""); // "" = none
  const [newCategory, setNewCategory] = useState("");
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const editing = quiz.questions.find((q) => q.id === editingId) ?? null;

  const [kind, setKind] = useState<QuestionKind>("single");
  const [prompt, setPrompt] = useState("");
  const [timeLimit, setTimeLimit] = useState(30);
  const [points, setPoints] = useState(1);
  const [options, setOptions] = useState<Option[]>(blankOptions);
  const [accepted, setAccepted] = useState<string[]>([""]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function resetForm() {
    setEditingId(null);
    setLayoutId("");
    setMediaId("");
    setCategoryId("");
    setKind("single");
    setPrompt("");
    setTimeLimit(30);
    setPoints(1);
    setOptions(blankOptions());
    setAccepted([""]);
    setError(null);
  }

  function startEdit(q: Question) {
    setEditingId(q.id);
    setLayoutId(q.layoutId ?? "");
    setMediaId(q.mediaId ?? "");
    setCategoryId(q.categoryId ?? "");
    setKind(q.kind);
    setPrompt(q.prompt);
    setTimeLimit(q.timeLimit);
    setPoints(q.points);
    setOptions(
      q.options.length
        ? q.options.map(({ text, isCorrect }) => ({ text, isCorrect }))
        : blankOptions(),
    );
    setAccepted(
      q.acceptedAnswers.length ? q.acceptedAnswers.map((a) => a.text) : [""],
    );
    setError(null);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function changeKind(next: QuestionKind) {
    setKind(next);
    if (next === "single") {
      // a single-choice question can only have one correct option
      setOptions((prev) => {
        let seen = false;
        return prev.map((o) => {
          const keep = o.isCorrect && !seen;
          if (keep) seen = true;
          return { ...o, isCorrect: keep };
        });
      });
    }
  }

  function markCorrect(i: number, checked: boolean) {
    setOptions((prev) =>
      prev.map((o, j) =>
        kind === "single"
          ? { ...o, isCorrect: j === i }
          : j === i
            ? { ...o, isCorrect: checked }
            : o,
      ),
    );
  }

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);

    const values = {
      kind,
      prompt: prompt.trim(),
      timeLimit,
      points,
      layoutId: layoutId || null,
      mediaId: mediaId || null,
      categoryId: categoryId || null,
      options:
        kind === "text"
          ? []
          : options
              .filter((o) => o.text.trim())
              .map((o) => ({ text: o.text.trim(), isCorrect: o.isCorrect })),
      acceptedAnswers:
        kind === "text" ? accepted.map((a) => a.trim()).filter(Boolean) : [],
    };

    try {
      if (editing) {
        // Only send the answer block if it changed. The server refuses to touch it once the
        // question has been answered in a session, and a prompt-only edit shouldn't trip that.
        const before = JSON.stringify({
          kind: editing.kind,
          options: editing.options.map(({ text, isCorrect }) => ({
            text,
            isCorrect,
          })),
          acceptedAnswers: editing.acceptedAnswers.map((a) => a.text),
        });
        const answers = {
          kind: values.kind,
          options: values.options,
          acceptedAnswers: values.acceptedAnswers,
        };

        await api.question.update({
          id: editing.id,
          prompt: values.prompt,
          timeLimit: values.timeLimit,
          points: values.points,
          layoutId: values.layoutId,
          mediaId: values.mediaId,
          categoryId: values.categoryId,
          ...(before !== JSON.stringify(answers) && { answers }),
        });
      } else {
        await api.question.create({ quizId: quiz.id, ...values });
      }
      await router.invalidate(); // re-runs the loader so the cards update
      const keepLayout = editing ? "" : layoutId;
      const keepMedia = editing ? "" : mediaId;
      const keepCategory = editing ? "" : categoryId;
      resetForm();
      setLayoutId(keepLayout);
      setMediaId(keepMedia);
      setCategoryId(keepCategory);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  async function addCategory(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setCategoryError(null);
    try {
      await api.category.create({ quizId: quiz.id, name: newCategory });
      setNewCategory("");
      await router.invalidate();
    } catch (e) {
      setCategoryError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  async function moveCategory(index: number, by: -1 | 1) {
    setCategoryError(null);
    const ids = categories.map((c) => c.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    try {
      await api.category.reorder({ quizId: quiz.id, ids });
      await router.invalidate(); // the questions follow, because the server renumbers the quiz
    } catch (e) {
      setCategoryError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  const uncategorised = quiz.questions.filter((q) => !q.categoryId);
  const renderCard = (q: Question) => (
    <QuestionCard
      key={q.id}
      question={q}
      isEditing={q.id === editingId}
      layoutName={layouts.find((l) => l.id === q.layoutId)?.name}
      mediaName={media.find((m) => m.id === q.mediaId)?.filename}
      onEdit={() => startEdit(q)}
      onDeleted={() => q.id === editingId && resetForm()}
    />
  );

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold">{quiz.title}</h1>
        <p className="text-neutral-500">
          {quiz.status} · {quiz.questions.length} questions
        </p>
      </header>

      {quiz.questions.length === 0 && (
        <p className="text-neutral-500">No questions yet.</p>
      )}

      <form onSubmit={addCategory} className="flex items-end gap-2">
        <label className="flex flex-col gap-1">
          New category
          <input
            className="rounded border px-3 py-2"
            value={newCategory}
            maxLength={60}
            onChange={(e) => setNewCategory(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className="rounded border px-3 py-2"
          disabled={!newCategory.trim()}
        >
          Add category
        </button>
      </form>
      {categoryError && <p className="text-red-600">{categoryError}</p>}

      <div className="flex flex-col gap-8">
        {uncategorised.length > 0 && (
          <div className="flex flex-col gap-3">
            {categories.length > 0 && (
              <h2 className="text-lg font-semibold">
                Uncategorised (plays first)
              </h2>
            )}
            <ol className="flex flex-col gap-4">
              {uncategorised.map(renderCard)}
            </ol>
          </div>
        )}

        {categories.map((c, i) => {
          const inCategory = quiz.questions.filter(
            (q) => q.categoryId === c.id,
          );
          return (
            <div key={c.id} className="flex flex-col gap-3">
              <CategoryRow
                category={c}
                canMoveUp={i > 0}
                canMoveDown={i < categories.length - 1}
                onMove={(by) => moveCategory(i, by)}
              />
              {inCategory.length === 0 ? (
                <p className="text-neutral-500">
                  No questions in this category.
                </p>
              ) : (
                <ol className="flex flex-col gap-4">
                  {inCategory.map(renderCard)}
                </ol>
              )}
            </div>
          );
        })}
      </div>

      <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">
          {editing ? "Edit question" : "Add question"}
        </h2>

        <label className="flex flex-col gap-1">
          Prompt
          <textarea
            className="rounded border px-3 py-2"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>

        <div className="flex gap-4">
          <label className="flex flex-col gap-1">
            Type
            <select
              className="rounded border px-3 py-2"
              value={kind}
              onChange={(e) => changeKind(e.target.value as QuestionKind)}
            >
              <option value="single">Single choice</option>
              <option value="multiple">Multiple choice</option>
              <option value="text">Typed answer</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Seconds
            <input
              type="number"
              min={5}
              max={600}
              className="w-24 rounded border px-3 py-2"
              value={timeLimit}
              onChange={(e) => setTimeLimit(Number(e.target.value))}
            />
          </label>
          <label className="flex flex-col gap-1">
            Points
            <input
              type="number"
              min={0}
              className="w-24 rounded border px-3 py-2"
              value={points}
              onChange={(e) => setPoints(Number(e.target.value))}
            />
          </label>
          <label className="flex flex-col gap-1">
            Layout
            <select
              className="rounded border px-3 py-2"
              value={layoutId}
              onChange={(e) => setLayoutId(e.target.value)}
            >
              <option value="">No layout</option>
              {layouts.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Media
            <select
              className="rounded border px-3 py-2"
              value={mediaId}
              onChange={(e) => setMediaId(e.target.value)}
            >
              <option value="">No media</option>
              {media.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.kind} · {m.filename}
                </option>
              ))}
            </select>
          </label>
          {categories.length > 0 && (
            <label className="flex flex-col gap-1">
              Category
              <select
                className="rounded border px-3 py-2"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">No category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {kind === "text" ? (
          <fieldset className="flex flex-col gap-2">
            <legend>Accepted answers</legend>
            {accepted.map((answer, i) => (
              <input
                key={i}
                className="rounded border px-3 py-2"
                value={answer}
                onChange={(e) =>
                  setAccepted((prev) =>
                    prev.map((a, j) => (j === i ? e.target.value : a)),
                  )
                }
              />
            ))}
            <button
              type="button"
              className="self-start text-sm underline"
              onClick={() => setAccepted((p) => [...p, ""])}
            >
              Add another accepted answer
            </button>
          </fieldset>
        ) : (
          <fieldset className="flex flex-col gap-2">
            <legend>
              Options (mark the correct {kind === "single" ? "one" : "ones"})
            </legend>
            {options.map((option, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  type={kind === "single" ? "radio" : "checkbox"}
                  name="correct"
                  checked={option.isCorrect}
                  onChange={(e) => markCorrect(i, e.target.checked)}
                />
                <input
                  className="flex-1 rounded border px-3 py-2"
                  value={option.text}
                  onChange={(e) =>
                    setOptions((prev) =>
                      prev.map((o, j) =>
                        j === i ? { ...o, text: e.target.value } : o,
                      ),
                    )
                  }
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    className="text-sm underline"
                    onClick={() =>
                      setOptions((prev) => prev.filter((_, j) => j !== i))
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              className="self-start text-sm underline"
              onClick={() =>
                setOptions((p) => [...p, { text: "", isCorrect: false }])
              }
            >
              Add option
            </button>
          </fieldset>
        )}

        {error && <p className="text-red-600">{error}</p>}

        <div className="flex gap-2">
          <button
            type="submit"
            className="rounded border px-3 py-2"
            disabled={saving || !prompt.trim()}
          >
            {editing ? "Update question" : "Add question"}
          </button>
          {editing && (
            <button
              type="button"
              className="rounded border px-3 py-2"
              onClick={resetForm}
            >
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

function QuestionCard({
  question,
  isEditing,
  layoutName,
  mediaName,
  onEdit,
  onDeleted,
}: {
  question: Question;
  isEditing: boolean;
  layoutName?: string;
  mediaName?: string;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onDelete() {
    setError(null);
    setBusy(true);
    try {
      await api.question.delete({ id: question.id });
      onDeleted();
      await router.invalidate();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <li className={isEditing ? "rounded border-2 p-4" : "rounded border p-4"}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-semibold">{question.prompt}</p>
          <p className="text-sm text-neutral-500">
            {question.kind} · {question.timeLimit}s · {question.points} pt
            {layoutName && ` · ${layoutName}`}
            {mediaName && ` · ${mediaName}`}
          </p>
        </div>
        <div className="flex gap-3 text-sm">
          <button type="button" className="underline" onClick={onEdit}>
            Update
          </button>
          <button
            type="button"
            className="underline"
            onClick={() => {
              setError(null);
              setConfirming((c) => !c);
            }}
          >
            Delete
          </button>
        </div>
      </div>

      <ul className="mt-2">
        {question.options.map((o) => (
          <li key={o.id}>
            {o.isCorrect ? "✓" : "·"} {o.text}
          </li>
        ))}
        {question.acceptedAnswers.map((a) => (
          <li key={a.id}>✓ {a.text}</li>
        ))}
      </ul>

      {confirming && (
        <div className="mt-4 flex flex-col gap-2 border-t pt-4">
          <p>Delete this question? This can't be undone.</p>
          {error && <p className="text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              className="rounded border px-3 py-1"
              disabled={busy}
              onClick={onDelete}
            >
              Delete question
            </button>
            <button
              type="button"
              className="rounded border px-3 py-1"
              onClick={() => setConfirming(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function CategoryRow({
  category,
  canMoveUp,
  canMoveDown,
  onMove,
}: {
  category: Category;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (by: -1 | 1) => void;
}) {
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(category.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await action();
      await router.invalidate();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  function onRename(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    return run(async () => {
      await api.category.rename({ id: category.id, name });
      setRenaming(false);
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-3">
        {renaming ? (
          <form onSubmit={onRename} className="flex gap-2">
            <input
              className="rounded border px-2 py-1"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
            />
            <button
              type="submit"
              className="rounded border px-2 py-1"
              disabled={busy || !name.trim()}
            >
              Save
            </button>
            <button
              type="button"
              className="rounded border px-2 py-1"
              onClick={() => {
                setRenaming(false);
                setName(category.name);
              }}
            >
              Cancel
            </button>
          </form>
        ) : (
          <h2 className="text-lg font-semibold">
            {category.name}{" "}
            <span className="text-sm font-normal text-neutral-500">
              {category.questionCount}{" "}
              {category.questionCount === 1 ? "question" : "questions"}
            </span>
          </h2>
        )}

        <div className="flex gap-3 text-sm">
          <button
            type="button"
            className="underline"
            disabled={!canMoveUp}
            onClick={() => onMove(-1)}
          >
            Move up
          </button>
          <button
            type="button"
            className="underline"
            disabled={!canMoveDown}
            onClick={() => onMove(1)}
          >
            Move down
          </button>
          <button
            type="button"
            className="underline"
            onClick={() => setRenaming((r) => !r)}
          >
            Rename
          </button>
          <button
            type="button"
            className="underline"
            disabled={busy}
            onClick={() =>
              confirm(`Delete the category "${category.name}"?`) &&
              run(async () => {
                await api.category.delete({ id: category.id });
              })
            }
          >
            Delete
          </button>
        </div>
      </div>
      {error && <p className="text-red-600">{error}</p>}
    </div>
  );
}
