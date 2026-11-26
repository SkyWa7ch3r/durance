import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { DragDropProvider, useDroppable } from "@dnd-kit/react";
import type {
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
} from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import { move } from "@dnd-kit/helpers";
import type { QuestionKind } from "@quiz/db/zod";
import { api } from "../../../lib/orpc";
import {
  DEFAULT_PARTICIPANT_TREE,
  type LayoutNode,
} from "@quiz/db/customSchemas";
import { presets, stacked, type Widget } from "../../../lib/layout";
import { AnswerGrid, LayoutView } from "../../../lib/quizView";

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

const splitIds = (joined: string) => (joined ? joined.split(",") : []);

function QuizEditor() {
  const { quiz, layouts, media, categories } = Route.useLoaderData();
  const router = useRouter();

  // "" is the uncategorised bucket. null means nothing has been picked yet, so the first category shows.
  const uncategorisedCount = quiz.questions.filter((q) => !q.categoryId).length;
  const [picked, setPicked] = useState<string | null>(null);
  const selected =
    picked !== null &&
    (picked === ""
      ? uncategorisedCount > 0 || categories.length === 0
      : categories.some((c) => c.id === picked))
      ? picked
      : (categories[0]?.id ?? "");
  const selectedCategory = categories.find((c) => c.id === selected);

  const questionsById = new Map(quiz.questions.map((q) => [q.id, q]));
  const inSelected = quiz.questions.filter(
    (q) => (q.categoryId ?? "") === selected,
  );

  // The lists keep their own order while you drag, then reload from the server
  const serverCats = categories.map((c) => c.id).join(",");
  const serverQuestions = inSelected.map((q) => q.id).join(",");
  const [catIds, setCatIds] = useState(() => splitIds(serverCats));
  const [qIds, setQIds] = useState(() => splitIds(serverQuestions));
  useEffect(() => setCatIds(splitIds(serverCats)), [serverCats]);
  useEffect(() => setQIds(splitIds(serverQuestions)), [serverQuestions]);
  const shownQuestionIds = qIds.filter(
    (id) =>
      (questionsById.get(id)?.categoryId ?? "") === selected &&
      questionsById.has(id),
  );

  const latest = useRef({ catIds, qIds });
  const snapshot = useRef({ catIds, qIds });
  useEffect(() => {
    latest.current = { catIds, qIds };
  });

  const [draggingQuestion, setDraggingQuestion] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState("");

  // ---- the question editor ----
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = quiz.questions.find((q) => q.id === editingId) ?? null;
  const [layoutId, setLayoutId] = useState("");
  const [mediaId, setMediaId] = useState("");
  const [categoryId, setCategoryId] = useState(selected);
  const [kind, setKind] = useState<QuestionKind>("single");
  const [prompt, setPrompt] = useState("");
  const [timeLimit, setTimeLimit] = useState(30);
  const [points, setPoints] = useState(1);
  const [options, setOptions] = useState<Option[]>(blankOptions);
  const [accepted, setAccepted] = useState<string[]>([""]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const layout = layouts.find((l) => l.id === layoutId);
  const mediaItem = media.find((m) => m.id === mediaId);
  const participantTree = layout?.participant ?? DEFAULT_PARTICIPANT_TREE;
  // The same rule the live projector uses: no media means the participant arrangement
  const projectorTree = mediaItem
    ? (layout?.projector ?? presets["Three columns"])
    : participantTree;
  const projectorColumns = mediaItem
    ? (layout?.projectorColumns ?? 1)
    : (layout?.participantColumns ?? 1);
  const position = editing
    ? quiz.questions.findIndex((q) => q.id === editing.id) + 1
    : quiz.questions.length + 1;
  const preview = {
    header: [quiz.title, categories.find((c) => c.id === categoryId)?.name]
      .filter(Boolean)
      .join(" · "),
    prompt: prompt.trim(),
    kind,
    options: options.map((o, i) => ({
      id: String(i),
      text: o.text.trim() || `Option ${i + 1}`,
    })),
    media: mediaItem ? `${mediaItem.kind} · ${mediaItem.filename}` : null,
    footer: `Question ${position} of ${editing ? quiz.questions.length : quiz.questions.length + 1} · ${timeLimit}s`,
  };

  function resetForm(forCategory = selected) {
    setEditingId(null);
    setLayoutId("");
    setMediaId("");
    setCategoryId(forCategory);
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
  }

  function selectCategory(id: string) {
    setPicked(id);
    resetForm(id);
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
      await router.invalidate(); // re-runs the loader so the lists update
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

  async function addCategory(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setCategoryError(null);
    try {
      const created = await api.category.create({
        quizId: quiz.id,
        name: newCategory,
      });
      setNewCategory("");
      await router.invalidate();
      selectCategory(created.id);
    } catch (e) {
      setCategoryError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  // ---- drag and drop ----
  async function persist(action: () => Promise<unknown>) {
    setListError(null);
    try {
      await action();
    } catch (e) {
      setListError(e instanceof Error ? e.message : "Something went wrong");
      setCatIds(splitIds(serverCats)); // show what the server really has
      setQIds(splitIds(serverQuestions));
    }
    await router.invalidate();
  }

  function onDragStart(event: DragStartEvent) {
    snapshot.current = latest.current;
    setDraggingQuestion(
      latest.current.qIds.includes(String(event.operation.source?.id)),
    );
  }

  function onDragOver(event: DragOverEvent) {
    const { source, target } = event.operation;
    if (!source || !target || String(target.id).startsWith("drop:")) return;
    const id = String(source.id);
    if (latest.current.catIds.includes(id))
      setCatIds((ids) => move(ids, event));
    else if (latest.current.qIds.includes(id))
      setQIds((ids) => move(ids, event));
  }

  async function onDragEnd(event: DragEndEvent) {
    setDraggingQuestion(false);
    const { source, target } = event.operation;
    const before = snapshot.current;

    if (event.canceled || !source) {
      setCatIds(before.catIds);
      setQIds(before.qIds);
      return;
    }

    const id = String(source.id);

    // A question dropped on a category goes to the end of it
    if (
      target &&
      String(target.id).startsWith("drop:") &&
      before.qIds.includes(id)
    ) {
      setQIds(before.qIds);
      const to = String(target.id).slice("drop:".length);
      const toCategory = to === "none" ? null : to;
      if (toCategory !== (selected || null)) {
        if (editingId === id) resetForm();
        await persist(() =>
          api.question.update({ id, categoryId: toCategory }),
        );
      }
      return;
    }

    if (before.catIds.includes(id)) {
      const next = latest.current.catIds;
      if (next.join() !== before.catIds.join()) {
        await persist(() =>
          api.category.reorder({ quizId: quiz.id, ids: next }),
        );
      }
      return;
    }

    if (before.qIds.includes(id)) {
      const next = latest.current.qIds;
      if (next.join() !== before.qIds.join()) {
        await persist(() =>
          api.question.reorder({
            quizId: quiz.id,
            categoryId: selected || null,
            ids: next,
          }),
        );
      }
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

      <DragDropProvider
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
      >
        <div className="grid items-start gap-6 lg:grid-cols-[24rem_1fr]">
          <div className="flex flex-col gap-6">
            {/* categories */}
            <div className="flex flex-col gap-3 rounded border p-4">
              <h2 className="text-lg font-semibold">Categories</h2>
              <form onSubmit={addCategory} className="flex gap-2">
                <input
                  className="min-w-0 flex-1 rounded border px-3 py-2"
                  placeholder="New category"
                  value={newCategory}
                  maxLength={60}
                  onChange={(e) => setNewCategory(e.target.value)}
                />
                <button
                  type="submit"
                  className="rounded border px-3 py-2"
                  disabled={!newCategory.trim()}
                >
                  Add
                </button>
              </form>
              {categoryError && <p className="text-red-600">{categoryError}</p>}

              <ul className="flex flex-col gap-2">
                {(uncategorisedCount > 0 ||
                  categories.length === 0 ||
                  draggingQuestion) && (
                  <UncategorisedRow
                    count={uncategorisedCount}
                    selected={selected === ""}
                    onSelect={() => selectCategory("")}
                  />
                )}
                {catIds.map((id, index) => {
                  const category = categories.find((c) => c.id === id);
                  return category ? (
                    <CategoryRow
                      key={id}
                      category={category}
                      index={index}
                      selected={selected === id}
                      onSelect={() => selectCategory(id)}
                      onDeleted={() => {
                        setPicked(null);
                        resetForm(
                          categories.find((c) => c.id !== id)?.id ?? "",
                        );
                      }}
                    />
                  ) : null;
                })}
              </ul>
            </div>

            {/* questions in the selected category */}
            <div className="flex flex-col gap-3 rounded border p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">
                  {selectedCategory?.name ?? "Uncategorised"}
                </h2>
                <button
                  type="button"
                  className="rounded border px-3 py-1 text-sm"
                  onClick={() => resetForm()}
                >
                  + New question
                </button>
              </div>
              {listError && <p className="text-red-600">{listError}</p>}
              {shownQuestionIds.length === 0 ? (
                <p className="text-neutral-500">No questions here yet.</p>
              ) : (
                <ol className="flex flex-col gap-2">
                  {shownQuestionIds.map((id, index) => {
                    const q = questionsById.get(id)!;
                    return (
                      <QuestionRow
                        key={id}
                        question={q}
                        index={index}
                        active={id === editingId}
                        layoutName={
                          layouts.find((l) => l.id === q.layoutId)?.name
                        }
                        mediaName={
                          media.find((m) => m.id === q.mediaId)?.filename
                        }
                        onSelect={() => startEdit(q)}
                        onDeleted={() => id === editingId && resetForm()}
                      />
                    );
                  })}
                </ol>
              )}
            </div>
          </div>

          {/* the editor */}
          <form
            onSubmit={onSubmit}
            className="flex flex-col gap-3 rounded border p-4"
          >
            <h2 className="text-xl font-semibold">
              {editing
                ? "Edit question"
                : `New question in ${selectedCategory?.name ?? "Uncategorised"}`}
            </h2>

            <div className="flex flex-wrap items-start gap-6">
              <figure className="flex flex-col gap-1">
                <figcaption className="text-sm text-neutral-500">
                  Projector
                  {!mediaItem &&
                    " (no media, so it uses the participant layout)"}
                </figcaption>
                <PreviewFrame
                  width={1280}
                  height={720}
                  scale={0.4}
                  node={projectorTree}
                  columns={projectorColumns}
                  content={preview}
                />
              </figure>
              <figure className="flex flex-col gap-1">
                <figcaption className="text-sm text-neutral-500">
                  Phone
                </figcaption>
                <PreviewFrame
                  width={390}
                  height={844}
                  scale={0.34}
                  phone
                  node={stacked(participantTree)}
                  columns={layout?.mobileColumns ?? 1}
                  content={preview}
                />
              </figure>
            </div>
            {!layout && (
              <p className="text-sm text-neutral-500">
                No layout chosen, so the default arrangement is shown.
              </p>
            )}

            <label className="flex flex-col gap-1">
              Prompt
              <textarea
                className="rounded border px-3 py-2"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </label>

            <div className="flex flex-wrap gap-4">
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
                  <div key={i} className="flex items-center gap-2">
                    <input
                      className="flex-1 rounded border px-3 py-2"
                      value={answer}
                      onChange={(e) =>
                        setAccepted((prev) =>
                          prev.map((a, j) => (j === i ? e.target.value : a)),
                        )
                      }
                    />
                    {accepted.length > 1 && (
                      <button
                        type="button"
                        className="text-sm underline"
                        onClick={() =>
                          setAccepted((prev) => prev.filter((_, j) => j !== i))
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
                  onClick={() => setAccepted((p) => [...p, ""])}
                >
                  Add another accepted answer
                </button>
              </fieldset>
            ) : (
              <fieldset className="flex flex-col gap-2">
                <legend>
                  Options (mark the correct {kind === "single" ? "one" : "ones"}
                  )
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
                {options.length <= 2 && (
                  <p className="text-sm text-neutral-500">
                    A choice question needs at least two options.
                  </p>
                )}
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
                  onClick={() => resetForm()}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </div>
      </DragDropProvider>
    </section>
  );
}

function UncategorisedRow({
  count,
  selected,
  onSelect,
}: {
  count: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const drop = useDroppable({ id: "drop:none", accept: "question" });
  return (
    <li
      ref={drop.ref}
      className={drop.isDropTarget ? "rounded bg-neutral-200" : ""}
    >
      <button
        type="button"
        className={`w-full rounded border p-2 text-left ${selected ? "border-2" : ""}`}
        onClick={onSelect}
      >
        <span className="font-medium">Uncategorised</span>{" "}
        <span className="text-sm text-neutral-500">{count} · plays first</span>
      </button>
    </li>
  );
}

function CategoryRow({
  category,
  index,
  selected,
  onSelect,
  onDeleted,
}: {
  category: Category;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const sortable = useSortable({
    id: category.id,
    index,
    type: "category",
    accept: "category",
    group: "categories",
  });
  const drop = useDroppable({ id: `drop:${category.id}`, accept: "question" });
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
    <li
      ref={drop.ref}
      className={drop.isDropTarget ? "rounded bg-neutral-200" : ""}
    >
      <div
        ref={sortable.ref}
        className={`rounded border p-2 ${selected ? "border-2" : ""} ${sortable.isDragging ? "opacity-60" : ""}`}
      >
        <div className="flex items-center gap-2">
          <button
            ref={sortable.handleRef}
            type="button"
            aria-label="Drag to reorder"
            className="cursor-grab px-1"
          >
            ⋮
          </button>
          {renaming ? (
            <form onSubmit={onRename} className="flex min-w-0 flex-1 gap-2">
              <input
                className="min-w-0 flex-1 rounded border px-2 py-1"
                value={name}
                maxLength={60}
                autoFocus
                onChange={(e) => setName(e.target.value)}
              />
              <button
                type="submit"
                className="rounded border px-2 py-1 text-sm"
                disabled={busy || !name.trim()}
              >
                Save
              </button>
              <button
                type="button"
                className="text-sm underline"
                onClick={() => {
                  setRenaming(false);
                  setName(category.name);
                }}
              >
                Cancel
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={onSelect}
              >
                <span className="font-medium">{category.name}</span>{" "}
                <span className="text-sm text-neutral-500">
                  {category.questionCount}
                </span>
              </button>
              <button
                type="button"
                className="text-sm underline"
                onClick={() => setRenaming(true)}
              >
                Rename
              </button>
              <button
                type="button"
                className="text-sm underline"
                disabled={busy}
                onClick={() =>
                  confirm(`Delete the category "${category.name}"?`) &&
                  run(async () => {
                    await api.category.delete({ id: category.id });
                    onDeleted();
                  })
                }
              >
                Delete
              </button>
            </>
          )}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </li>
  );
}

function QuestionRow({
  question,
  index,
  active,
  layoutName,
  mediaName,
  onSelect,
  onDeleted,
}: {
  question: Question;
  index: number;
  active: boolean;
  layoutName?: string;
  mediaName?: string;
  onSelect: () => void;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const { ref, handleRef, isDragging } = useSortable({
    id: question.id,
    index,
    type: "question",
    accept: "question",
    group: "questions",
  });
  const [error, setError] = useState<string | null>(null);

  async function onDelete() {
    if (!confirm("Delete this question? This can't be undone.")) return;
    setError(null);
    try {
      await api.question.delete({ id: question.id });
      onDeleted();
      await router.invalidate();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  return (
    <li
      ref={ref}
      className={`rounded border p-2 ${active ? "border-2" : ""} ${isDragging ? "opacity-60" : ""}`}
    >
      <div className="flex items-start gap-2">
        <button
          ref={handleRef}
          type="button"
          aria-label="Drag to reorder"
          className="cursor-grab px-1"
        >
          ⋮
        </button>
        <button
          type="button"
          className="min-w-0 flex-1 text-left"
          onClick={onSelect}
        >
          <span className="block font-medium">{question.prompt}</span>
          <span className="block text-sm text-neutral-500">
            {question.kind} · {question.timeLimit}s · {question.points} pt
            {layoutName && ` · ${layoutName}`}
            {mediaName && ` · ${mediaName}`}
          </span>
        </button>
        <button type="button" className="text-sm underline" onClick={onDelete}>
          Delete
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </li>
  );
}

function PreviewFrame({
  width,
  height,
  scale,
  phone,
  node,
  columns,
  content,
}: {
  width: number;
  height: number;
  scale: number;
  phone?: boolean;
  node: LayoutNode;
  columns: number;
  content: {
    header: string;
    prompt: string;
    kind: QuestionKind;
    options: { id: string; text: string }[];
    media: string | null;
    footer: string;
  };
}) {
  function renderWidget(widget: Widget) {
    switch (widget) {
      case "question":
        return (
          <p
            className={
              phone ? "text-xl font-semibold" : "text-3xl font-semibold"
            }
          >
            {content.prompt || "Your question appears here"}
          </p>
        );
      case "media":
        return (
          <div className="grid h-full place-items-center text-neutral-500">
            {content.media ?? "no media"}
          </div>
        );
      case "answers":
        return content.kind === "text" ? (
          <p
            className={
              phone ? "text-lg text-neutral-500" : "text-3xl text-neutral-500"
            }
          >
            Players type their answer
          </p>
        ) : (
          <AnswerGrid options={content.options} columns={columns} />
        );
    }
  }

  return (
    <div
      className="overflow-hidden border"
      style={{ width: width * scale, height: height * scale }}
    >
      <div
        style={{
          width,
          height,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
      >
        <div className="flex h-full flex-col">
          <header className="shrink-0 border-b px-6 py-3 text-xl font-semibold">
            {content.header}
          </header>
          <div className="min-h-0 flex-1">
            <LayoutView node={node} renderWidget={renderWidget} />
          </div>
          <footer className="shrink-0 border-t px-6 py-3 text-xl">
            {content.footer}
          </footer>
        </div>
      </div>
    </div>
  );
}
