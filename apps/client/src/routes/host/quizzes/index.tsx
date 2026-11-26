import { useState, type SubmitEvent } from "react";
import {
  createFileRoute,
  Link,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { ago } from "../../../lib/ago";
import { api } from "../../../lib/orpc";

export const Route = createFileRoute("/host/quizzes/")({
  loader: () => api.quiz.readMany(),
  component: Quizzes,
});

// The API wants a unique slug, so derive one from the title.
const slugify = (title: string) =>
  title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

function Quizzes() {
  const quizzes = Route.useLoaderData();
  const navigate = useNavigate();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  function onCreate(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    return run(async () => {
      const quiz = await api.quiz.create({ title, slug: slugify(title) });
      await navigate({
        to: "/host/quizzes/$quizId",
        params: { quizId: quiz.id },
      });
    });
  }

  const startSession = (quizId: string) =>
    run(async () => {
      const session = await api.session.create({ quizId });
      await navigate({
        to: "/host/sessions/$sessionId",
        params: { sessionId: session.id },
      });
    });

  const remove = (id: string, name: string) =>
    confirm(`Delete "${name}"?`) &&
    run(async () => {
      await api.quiz.delete({ id });
      await router.invalidate();
    });

  return (
    <section className="flex flex-col gap-7">
      <div className="flex flex-col gap-2">
        <h1 className="text-[40px] font-extrabold tracking-tight">Quizzes</h1>
        <p className="text-lg text-quiz-muted">
          Create and edit quizzes. A quiz holds categories, and categories hold
          questions.
        </p>
      </div>

      <form onSubmit={onCreate} className="card flex items-end gap-4">
        <div className="flex w-full flex-col gap-2">
          <label htmlFor="new-quiz" className="text-[15px] font-semibold">
            New quiz
          </label>
          <input
            id="new-quiz"
            className="field"
            placeholder="Quiz title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || !slugify(title)}
        >
          Create quiz
        </button>
      </form>

      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}

      <section className="card overflow-hidden p-0">
        {quizzes.length === 0 ? (
          <p className="p-6 text-quiz-muted">No quizzes yet.</p>
        ) : (
          <ul className="flex flex-col">
            {quizzes.map((q, i) => (
              <li
                key={q.id}
                className={`flex min-h-22 items-center gap-6 px-6 py-4 ${i > 0 ? "border-t border-quiz-line" : ""}`}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="truncate text-[22px] font-bold">
                    {q.title}
                  </div>
                  <div className="text-base text-quiz-muted">
                    {q.questionCount}{" "}
                    {q.questionCount === 1 ? "question" : "questions"} ·{" "}
                    {q.categoryCount}{" "}
                    {q.categoryCount === 1 ? "category" : "categories"} ·
                    Created {ago(q.createdAt)}
                  </div>
                </div>
                <Link
                  to="/host/quizzes/$quizId"
                  params={{ quizId: q.id }}
                  className="btn btn-primary"
                >
                  Edit
                </Link>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busy || q.questionCount === 0}
                  onClick={() => startSession(q.id)}
                >
                  Start session
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busy}
                  onClick={() => remove(q.id, q.title)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
