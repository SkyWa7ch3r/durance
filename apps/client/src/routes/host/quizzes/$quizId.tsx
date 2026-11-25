import { useRef, useState, type SubmitEvent } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import type { QuestionKind } from "@quiz/db/zod";
import { api } from "../../../lib/orpc";

export const Route = createFileRoute("/host/quizzes/$quizId")({
  loader: async ({ params }) => {
    const [quiz, layouts, media] = await Promise.all([
      api.quiz.read({ id: params.quizId }),
      api.layout.readMany(),
      api.media.readMany(),
    ]);
    return { quiz, layouts, media };
  },
  component: QuizEditor,
});

type Question = Awaited<ReturnType<typeof api.quiz.read>>["questions"][number];
type Option = { text: string; isCorrect: boolean };

const blankOptions = (): Option[] => [
  { text: "", isCorrect: false },
  { text: "", isCorrect: false },
];

function QuizEditor() {
  const { quiz, layouts, media } = Route.useLoaderData();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);

  // null = adding a new question, otherwise the id of the question being edited
  const [editingId, setEditingId] = useState<string | null>(null);
  const [layoutId, setLayoutId] = useState(""); // "" = none
  const [mediaId, setMediaId] = useState(""); // "" = none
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
          ...(before !== JSON.stringify(answers) && { answers }),
        });
      } else {
        await api.question.create({ quizId: quiz.id, ...values });
      }
      await router.invalidate(); // re-runs the loader so the cards update
      const keepLayout = editing ? "" : layoutId;
      const keepMedia = editing ? "" : mediaId;
      resetForm();
      setLayoutId(keepLayout);
      setMediaId(keepMedia);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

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

      <ol className="flex flex-col gap-4">
        {quiz.questions.map((q) => (
          <QuestionCard
            key={q.id}
            question={q}
            isEditing={q.id === editingId}
            layoutName={layouts.find((l) => l.id === q.layoutId)?.name}
            mediaName={media.find((m) => m.id === q.mediaId)?.filename}
            onEdit={() => startEdit(q)}
            onDeleted={() => q.id === editingId && resetForm()}
          />
        ))}
      </ol>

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
