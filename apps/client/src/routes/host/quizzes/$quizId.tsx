import { useEffect, useRef, useState, type SubmitEvent } from "react";
import {
  createFileRoute,
  Link,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { DragDropProvider, useDroppable } from "@dnd-kit/react";
import type {
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
} from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import { move } from "@dnd-kit/helpers";
import { iconNames } from "lucide-react/dynamic";
import {
  DEFAULT_PARTICIPANT_TREE,
  type LayoutNode,
  type Widget,
} from "@durance/db/customSchemas";
import type { QuestionKind } from "@durance/db/zod";
import { CategoryIcon, isIconName } from "../../../lib/CategoryIcon";
import { presets, stacked } from "../../../lib/layout";
import { AnswerGrid, LayoutView } from "../../../lib/quizView";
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

const splitIds = (joined: string) => (joined ? joined.split(",") : []);
const KIND_LABEL: Record<QuestionKind, string> = {
  single: "single choice",
  multiple: "multiple choice",
  text: "typed answer",
};

function Grip() {
  return (
    <svg viewBox="0 0 16 16" className="size-4 fill-current" aria-hidden="true">
      {[3, 8, 13].map((y) =>
        [5, 11].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />),
      )}
    </svg>
  );
}

function QuizEditor() {
  const { quiz, layouts, media, categories } = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();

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
  const selectedName = selectedCategory?.name ?? "Uncategorised";

  // When set, the right-hand card edits this category in place of a question
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null,
  );
  const editingCategory =
    categories.find((c) => c.id === editingCategoryId) ?? null;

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
  const [starting, setStarting] = useState(false);

  // ---- the question editor ----
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = quiz.questions.find((q) => q.id === editingId) ?? null;
  const [layoutId, setLayoutId] = useState("");
  const [mediaId, setMediaId] = useState("");
  const [categoryId, setCategoryId] = useState(selected);
  const [kind, setKind] = useState<QuestionKind>("single");
  const [prompt, setPrompt] = useState("");
  const [explanation, setExplanation] = useState("");
  const [timeLimit, setTimeLimit] = useState(30);
  const [points, setPoints] = useState(1);
  const [options, setOptions] = useState<Option[]>(blankOptions);
  const [accepted, setAccepted] = useState<string[]>([""]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const mediaInput = useRef<HTMLInputElement>(null);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // ---- the layout preview ----
  const layout = layouts.find((l) => l.id === layoutId);
  const mediaItem = media.find((m) => m.id === mediaId);
  const participantTree = layout?.participant ?? DEFAULT_PARTICIPANT_TREE;
  // The same rule the live projector uses: no media means the participant arrangement
  const defaultProjector = Object.values(presets)[0]; // any preset works as the fallback
  const projectorTree = mediaItem
    ? (layout?.projector ?? defaultProjector)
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
    setExplanation("");
    setTimeLimit(30);
    setPoints(1);
    setOptions(blankOptions());
    setAccepted([""]);
    setError(null);
  }

  function startEdit(q: Question) {
    setEditingCategoryId(null);
    setEditingId(q.id);
    setLayoutId(q.layoutId ?? "");
    setMediaId(q.mediaId ?? "");
    setCategoryId(q.categoryId ?? "");
    setKind(q.kind);
    setPrompt(q.prompt);
    setExplanation(q.explanation ?? "");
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
    if (id !== editingCategoryId) setEditingCategoryId(null);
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
      explanation: explanation.trim() || null,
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
          explanation: values.explanation,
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

  async function deleteQuestion() {
    if (!editing || !confirm("Delete this question? This can't be undone."))
      return;
    setError(null);
    try {
      await api.question.delete({ id: editing.id });
      resetForm();
      await router.invalidate();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  async function uploadMedia(file: File) {
    setUploadError(null);
    setUploadingName(file.name);
    try {
      const created = await api.media.upload({ file });
      await router.invalidate(); // reloads the media list, and keeps the form as it is
      setMediaId(created.id);
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploadingName(null);
      if (mediaInput.current) mediaInput.current.value = "";
    }
  }

  async function startSession() {
    setListError(null);
    setStarting(true);
    try {
      const session = await api.session.create({ quizId: quiz.id });
      await navigate({
        to: "/host/sessions/$sessionId",
        params: { sessionId: session.id },
      });
    } catch (e) {
      setListError(e instanceof Error ? e.message : "Something went wrong");
      setStarting(false);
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
    <section className="flex h-[calc(100dvh-92px)] min-h-[640px] flex-col gap-4">
      <div className="flex shrink-0 items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="truncate text-[30px] font-extrabold">{quiz.title}</h1>
          <div className="text-[15px] text-quiz-muted">
            {quiz.questions.length}{" "}
            {quiz.questions.length === 1 ? "question" : "questions"} ·{" "}
            {categories.length}{" "}
            {categories.length === 1 ? "category" : "categories"}
          </div>
        </div>
        <div className="flex shrink-0 gap-3">
          <button
            type="button"
            className="btn btn-outline"
            disabled={starting || quiz.questions.length === 0}
            onClick={startSession}
          >
            Start a session
          </button>
          <Link to="/host/quizzes" className="btn btn-outline">
            Back to quizzes
          </Link>
        </div>
      </div>

      <DragDropProvider
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
      >
        <div className="flex min-h-0 flex-1 gap-4">
          <div className="flex min-h-0 w-[380px] shrink-0 flex-col gap-4">
            {/* categories */}
            <section className="card flex h-[340px] shrink-0 flex-col gap-3.5 p-5">
              <h2 className="text-[22px] font-bold">Categories</h2>
              <form onSubmit={addCategory} className="flex shrink-0 gap-2">
                <input
                  aria-label="New category"
                  className="field h-12 min-w-0 flex-1 bg-quiz-dark text-base"
                  placeholder="New category"
                  value={newCategory}
                  maxLength={60}
                  onChange={(e) => setNewCategory(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!newCategory.trim()}
                >
                  Add
                </button>
              </form>
              {categoryError && (
                <p role="alert" className="text-sm text-red-300">
                  {categoryError}
                </p>
              )}

              <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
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
                      onEdit={() => setEditingCategoryId(id)}
                      onDeleted={() => {
                        setPicked(null);
                        setEditingCategoryId(null);
                        resetForm(
                          categories.find((c) => c.id !== id)?.id ?? "",
                        );
                      }}
                    />
                  ) : null;
                })}
              </ul>
            </section>

            {/* questions in the selected category */}
            <section className="card flex min-h-0 flex-1 flex-col gap-3 p-5">
              <div className="flex shrink-0 items-center justify-between gap-3">
                <h2 className="text-[22px] font-bold">Question order</h2>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setEditingCategoryId(null);
                    resetForm();
                  }}
                >
                  Add question
                </button>
              </div>
              <p className="shrink-0 text-sm text-quiz-muted">
                {selectedName}. Drag to reorder, or drop on a category to move.
              </p>
              {listError && (
                <p role="alert" className="text-sm text-red-300">
                  {listError}
                </p>
              )}
              {shownQuestionIds.length === 0 ? (
                <p className="text-quiz-muted">No questions here yet.</p>
              ) : (
                <ol className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
                  {shownQuestionIds.map((id, index) => {
                    const q = questionsById.get(id)!;
                    return (
                      <QuestionRow
                        key={id}
                        question={q}
                        index={index}
                        active={id === editingId && !editingCategory}
                        mediaName={
                          media.find((m) => m.id === q.mediaId)?.filename
                        }
                        onSelect={() => startEdit(q)}
                      />
                    );
                  })}
                </ol>
              )}
            </section>
          </div>

          {/* the editor: a category, or a question */}
          {editingCategory ? (
            <CategoryEditor
              key={editingCategory.id}
              category={editingCategory}
              onClose={() => setEditingCategoryId(null)}
              onDeleted={() => {
                setPicked(null);
                setEditingCategoryId(null);
                resetForm(
                  categories.find((c) => c.id !== editingCategory.id)?.id ?? "",
                );
              }}
            />
          ) : (
            <form
              onSubmit={onSubmit}
              className="card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-0"
            >
              <div className="flex shrink-0 flex-col gap-1 px-6 py-5">
                <h2 className="text-[22px] font-bold">
                  {editing ? "Edit question" : "New question"}
                </h2>
                <div className="text-[15px] text-quiz-muted">
                  {editing
                    ? `Question ${position} in ${selectedName}`
                    : `New question in ${selectedName}`}
                </div>
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto p-6 pt-1">
                <div className="flex flex-col gap-2">
                  <label htmlFor="prompt" className="text-[15px] font-semibold">
                    Prompt
                  </label>
                  <textarea
                    id="prompt"
                    className="field h-auto min-h-[84px] bg-quiz-dark py-3"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="explanation"
                    className="text-[15px] font-semibold"
                  >
                    Explanation{" "}
                    <span className="font-normal text-quiz-muted">
                      (optional, shown on the projector at the reveal)
                    </span>
                  </label>
                  <textarea
                    id="explanation"
                    className="field h-auto min-h-[64px] bg-quiz-dark py-3"
                    maxLength={500}
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                  />
                </div>

                <div className="flex gap-4">
                  <div className="flex w-full flex-col gap-2">
                    <label htmlFor="kind" className="text-[15px] font-semibold">
                      Kind
                    </label>
                    <select
                      id="kind"
                      className="field"
                      value={kind}
                      onChange={(e) =>
                        changeKind(e.target.value as QuestionKind)
                      }
                    >
                      <option value="single">Single choice</option>
                      <option value="multiple">Multiple choice</option>
                      <option value="text">Typed answer</option>
                    </select>
                  </div>
                  <div className="flex w-full flex-col gap-2">
                    <label htmlFor="time" className="text-[15px] font-semibold">
                      Time limit (seconds)
                    </label>
                    <input
                      id="time"
                      type="number"
                      min={5}
                      max={600}
                      className="field"
                      value={timeLimit}
                      onChange={(e) => setTimeLimit(Number(e.target.value))}
                    />
                  </div>
                  <div className="flex w-full flex-col gap-2">
                    <label
                      htmlFor="points"
                      className="text-[15px] font-semibold"
                    >
                      Points
                    </label>
                    <input
                      id="points"
                      type="number"
                      min={0}
                      className="field"
                      value={points}
                      onChange={(e) => setPoints(Number(e.target.value))}
                    />
                  </div>
                </div>

                <div className="flex gap-4">
                  <div className="flex w-full flex-col gap-2">
                    <label
                      htmlFor="layout"
                      className="text-[15px] font-semibold"
                    >
                      Layout
                    </label>
                    <select
                      id="layout"
                      className="field"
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
                  </div>
                  <div className="flex w-full flex-col gap-2">
                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor="media"
                        className="text-[15px] font-semibold"
                      >
                        Media
                      </label>
                      <button
                        type="button"
                        className="min-w-0 truncate text-sm font-semibold text-quiz-sky"
                        disabled={!!uploadingName}
                        onClick={() => mediaInput.current?.click()}
                      >
                        {uploadingName
                          ? `Uploading ${uploadingName}…`
                          : "Upload new"}
                      </button>
                      <input
                        ref={mediaInput}
                        type="file"
                        accept="audio/*,.opus,video/*,image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void uploadMedia(file);
                        }}
                      />
                    </div>
                    <select
                      id="media"
                      className="field"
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
                    {uploadError && (
                      <p role="alert" className="text-sm text-red-300">
                        {uploadError}
                      </p>
                    )}
                  </div>
                </div>

                {kind === "text" ? (
                  <div className="flex flex-col gap-3">
                    <div className="text-[15px] font-semibold">
                      Accepted answers
                    </div>
                    {accepted.map((answer, i) => (
                      <div key={i} className="flex items-center gap-3">
                        <input
                          aria-label={`Accepted answer ${i + 1}`}
                          className="field flex-1"
                          value={answer}
                          onChange={(e) =>
                            setAccepted((prev) =>
                              prev.map((a, j) =>
                                j === i ? e.target.value : a,
                              ),
                            )
                          }
                        />
                        {accepted.length > 1 && (
                          <button
                            type="button"
                            className="h-11 px-3 text-[15px] font-semibold"
                            onClick={() =>
                              setAccepted((prev) =>
                                prev.filter((_, j) => j !== i),
                              )
                            }
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    ))}
                    <div>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => setAccepted((p) => [...p, ""])}
                      >
                        Add accepted answer
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <div className="text-[15px] font-semibold">Options</div>
                    {options.map((option, i) => (
                      <div key={i} className="flex items-center gap-3">
                        <button
                          type="button"
                          aria-pressed={option.isCorrect}
                          aria-label={`Option ${String.fromCharCode(65 + i)}, mark as correct`}
                          className={`grid size-11 shrink-0 place-items-center rounded-control text-lg font-extrabold ${
                            option.isCorrect
                              ? "bg-white text-quiz-dark"
                              : "bg-white/12 text-white"
                          }`}
                          onClick={() => markCorrect(i, !option.isCorrect)}
                        >
                          {String.fromCharCode(65 + i)}
                        </button>
                        <input
                          aria-label={`Option ${String.fromCharCode(65 + i)}`}
                          className="field flex-1"
                          value={option.text}
                          onChange={(e) =>
                            setOptions((prev) =>
                              prev.map((o, j) =>
                                j === i ? { ...o, text: e.target.value } : o,
                              ),
                            )
                          }
                        />
                        <div className="w-28 shrink-0 text-sm font-bold">
                          {option.isCorrect ? (
                            <span className="text-quiz-sky">
                              Correct answer
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="font-semibold text-quiz-muted"
                              onClick={() => markCorrect(i, true)}
                            >
                              Mark correct
                            </button>
                          )}
                        </div>
                        {options.length > 2 && (
                          <button
                            type="button"
                            className="h-11 px-3 text-[15px] font-semibold"
                            onClick={() =>
                              setOptions((prev) =>
                                prev.filter((_, j) => j !== i),
                              )
                            }
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    ))}
                    {options.length <= 2 && (
                      <p className="text-sm text-quiz-muted">
                        A choice question needs at least two options.
                      </p>
                    )}
                    <div>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() =>
                          setOptions((p) => [
                            ...p,
                            { text: "", isCorrect: false },
                          ])
                        }
                      >
                        Add option
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-3 border-t border-quiz-line pt-4">
                  <div className="text-[15px] font-semibold">Preview</div>
                  <div className="flex flex-wrap items-start gap-6">
                    <figure className="flex flex-col gap-1">
                      <figcaption className="text-sm text-quiz-muted">
                        Projector
                        {!mediaItem &&
                          " (no media, so it uses the participant layout)"}
                      </figcaption>
                      <PreviewFrame
                        width={1280}
                        height={720}
                        scale={0.34}
                        node={projectorTree}
                        columns={projectorColumns}
                        content={preview}
                      />
                    </figure>
                    <figure className="flex flex-col gap-1">
                      <figcaption className="text-sm text-quiz-muted">
                        Phone
                      </figcaption>
                      <PreviewFrame
                        width={390}
                        height={844}
                        scale={0.3}
                        phone
                        node={stacked(participantTree)}
                        columns={layout?.mobileColumns ?? 1}
                        content={preview}
                      />
                    </figure>
                  </div>
                  {!layout && (
                    <p className="text-sm text-quiz-muted">
                      No layout chosen, so the default arrangement is shown.
                    </p>
                  )}
                </div>
              </div>

              {error && (
                <p role="alert" className="shrink-0 px-6 pb-2 text-red-300">
                  {error}
                </p>
              )}
              <div className="flex shrink-0 gap-3 border-t border-quiz-line px-6 py-4">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={saving || !prompt.trim()}
                >
                  {editing ? "Save question" : "Add question"}
                </button>
                {editing && (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={deleteQuestion}
                  >
                    Delete question
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </DragDropProvider>
    </section>
  );
}

// ---------- editing a category ----------

const STARTER_ICONS = [
  "music",
  "film",
  "tv",
  "newspaper",
  "globe",
  "flask-conical",
  "book-open",
  "trophy",
  "rocket",
  "gamepad-2",
  "cpu",
  "code",
  "brain",
  "landmark",
  "utensils",
  "dumbbell",
  "palette",
  "calendar",
  "clock",
  "map",
  "mic",
  "headphones",
  "star",
  "lightbulb",
  "puzzle",
  "history",
  "atom",
  "microscope",
  "bug",
  "terminal",
  "server",
  "wifi",
  "mail",
  "camera",
  "plane",
  "car",
  "leaf",
  "paw-print",
  "heart",
  "flag",
];

function IconPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (name: string | null) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = (
    q
      ? iconNames.filter((n) => n.includes(q))
      : STARTER_ICONS.filter(isIconName)
  ).slice(0, 80);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <input
          aria-label="Search icons"
          className="field min-w-0 flex-1"
          placeholder="Search icons, for example music"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        />
        {value && (
          <button
            type="button"
            className="shrink-0 text-[15px] font-semibold"
            onClick={() => onChange(null)}
          >
            No icon
          </button>
        )}
      </div>
      <div className="grid max-h-64 grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2 overflow-y-auto">
        {shown.map((name) => (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={name}
            aria-pressed={name === value}
            className={`grid h-11 place-items-center rounded-control ${
              name === value ? "bg-quiz-blue" : "bg-white/8 hover:bg-white/14"
            }`}
            onClick={() => onChange(name)}
          >
            <CategoryIcon name={name} className="size-6" />
          </button>
        ))}
      </div>
      {q && shown.length === 0 && (
        <p className="text-sm text-quiz-muted">No icons match.</p>
      )}
      {value && <p className="text-sm text-quiz-muted">Selected: {value}</p>}
    </div>
  );
}

function CategoryEditor({
  category,
  onClose,
  onDeleted,
}: {
  category: Category;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(category.name);
  const [description, setDescription] = useState(category.description ?? "");
  const [icon, setIcon] = useState<string | null>(category.icon);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSave(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.category.rename({
        id: category.id,
        name,
        description: description.trim() || null,
        icon,
      });
      await router.invalidate();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  }

  async function onDelete() {
    if (!confirm(`Delete the category "${category.name}"?`)) return;
    setError(null);
    setBusy(true);
    try {
      await api.category.delete({ id: category.id });
      await router.invalidate();
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSave}
      className="card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-0"
    >
      <div className="flex shrink-0 flex-col gap-1 px-6 py-5">
        <h2 className="text-[22px] font-bold">Edit category</h2>
        <div className="text-[15px] text-quiz-muted">
          {category.questionCount}{" "}
          {category.questionCount === 1 ? "question" : "questions"}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto p-6 pt-1">
        <div className="flex flex-col gap-2">
          <label htmlFor="category-name" className="text-[15px] font-semibold">
            Name
          </label>
          <input
            id="category-name"
            className="field"
            value={name}
            maxLength={60}
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label
            htmlFor="category-description"
            className="text-[15px] font-semibold"
          >
            Description{" "}
            <span className="font-normal text-quiz-muted">
              (optional, shown on the round screen)
            </span>
          </label>
          <textarea
            id="category-description"
            className="field h-auto min-h-[96px] bg-quiz-dark py-3"
            maxLength={280}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="text-[15px] font-semibold">Icon</div>
          <IconPicker value={icon} onChange={setIcon} />
        </div>
      </div>

      {error && (
        <p role="alert" className="shrink-0 px-6 pb-2 text-red-300">
          {error}
        </p>
      )}
      <div className="flex shrink-0 gap-3 border-t border-quiz-line px-6 py-4">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || !name.trim()}
        >
          Save category
        </button>
        <button type="button" className="btn btn-outline" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-outline"
          disabled={busy}
          onClick={onDelete}
        >
          Delete category
        </button>
      </div>
    </form>
  );
}

// ---------- the lists ----------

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
    <li ref={drop.ref}>
      <button
        type="button"
        onClick={onSelect}
        className={`flex min-h-13 w-full items-center gap-3 rounded-[14px] px-3.5 text-left ${
          drop.isDropTarget
            ? "border-2 border-dashed border-quiz-sky"
            : selected
              ? "border border-quiz-line bg-quiz-blue text-white"
              : "border-2 border-dashed border-white/30 text-quiz-muted"
        }`}
      >
        <span className="flex-1 text-base font-semibold">Uncategorised</span>
        {drop.isDropTarget ? (
          <span className="text-[13px] font-bold text-quiz-sky">Drop here</span>
        ) : (
          <span className="text-[15px]">{count}</span>
        )}
      </button>
    </li>
  );
}

function CategoryRow({
  category,
  index,
  selected,
  onSelect,
  onEdit,
  onDeleted,
}: {
  category: Category;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onEdit: () => void;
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
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onDelete() {
    if (!confirm(`Delete the category "${category.name}"?`)) return;
    setError(null);
    setBusy(true);
    try {
      await api.category.delete({ id: category.id });
      onDeleted();
      await router.invalidate();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li ref={drop.ref}>
      <div
        ref={sortable.ref}
        className={`flex min-h-[52px] flex-col justify-center rounded-[14px] px-3.5 ${
          drop.isDropTarget
            ? "border-2 border-dashed border-quiz-sky"
            : selected
              ? "border border-quiz-line bg-quiz-blue"
              : "border border-quiz-line"
        } ${sortable.isDragging ? "opacity-60" : ""}`}
      >
        <div className="flex min-h-[50px] items-center gap-3">
          <button
            ref={sortable.handleRef}
            type="button"
            aria-label="Drag to reorder"
            className="cursor-grab text-quiz-muted"
          >
            <Grip />
          </button>
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
            onClick={onSelect}
          >
            <CategoryIcon name={category.icon} className="size-5 shrink-0" />
            <span className="flex-1 truncate text-base font-semibold">
              {category.name}
            </span>
            {drop.isDropTarget ? (
              <span className="text-[13px] font-bold text-quiz-sky">
                Drop here
              </span>
            ) : (
              <span
                className={`text-[15px] ${selected ? "text-white" : "text-quiz-muted"}`}
              >
                {category.questionCount}
              </span>
            )}
          </button>
        </div>
        {selected && (
          <div className="flex gap-4 pb-2 pl-7 text-sm font-semibold">
            <button type="button" className="underline" onClick={onEdit}>
              Edit
            </button>
            <button
              type="button"
              className="underline"
              disabled={busy}
              onClick={onDelete}
            >
              Delete
            </button>
          </div>
        )}
        {error && <p className="pb-2 text-sm text-red-200">{error}</p>}
      </div>
    </li>
  );
}

function QuestionRow({
  question,
  index,
  active,
  mediaName,
  onSelect,
}: {
  question: Question;
  index: number;
  active: boolean;
  mediaName?: string;
  onSelect: () => void;
}) {
  const { ref, handleRef, isDragging } = useSortable({
    id: question.id,
    index,
    type: "question",
    accept: "question",
    group: "questions",
  });

  return (
    <li
      ref={ref}
      className={`flex items-start gap-3 rounded-[14px] px-3.5 py-3 ${
        isDragging
          ? "border-2 border-quiz-sky opacity-60"
          : active
            ? "border-2 border-white"
            : "border border-quiz-line"
      }`}
    >
      <button
        ref={handleRef}
        type="button"
        aria-label="Drag to reorder"
        className="mt-0.5 cursor-grab text-quiz-muted"
      >
        <Grip />
      </button>
      <span className="w-[22px] shrink-0 text-[15px] font-extrabold text-quiz-muted">
        {index + 1}
      </span>
      <button
        type="button"
        className="flex min-w-0 flex-1 flex-col gap-1 text-left"
        onClick={onSelect}
      >
        <span className="text-base font-semibold">{question.prompt}</span>
        <span className="text-[13px] text-quiz-muted">
          {KIND_LABEL[question.kind]} · {question.timeLimit}s ·{" "}
          {question.points} pt
          {mediaName && ` · ${mediaName}`}
        </span>
      </button>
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
          <div className="grid h-full place-items-center text-quiz-muted">
            {content.media ?? "no media"}
          </div>
        );
      case "answers":
        return content.kind === "text" ? (
          <p
            className={
              phone ? "text-lg text-quiz-muted" : "text-3xl text-quiz-muted"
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
        <div className="flex h-full flex-col bg-quiz-dark">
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
