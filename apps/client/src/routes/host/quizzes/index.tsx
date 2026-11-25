import { useState, type SubmitEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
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
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const quiz = await api.quiz.create({ title, slug: slugify(title) });
      await navigate({ to: "/host/quizzes/$quizId", params: { quizId: quiz.id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Quizzes</h1>

      <form onSubmit={onSubmit} className="flex gap-2">
        <input
          className="rounded border px-3 py-2"
          placeholder="Quiz title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button
          type="submit"
          className="rounded border px-3 py-2"
          disabled={saving || !slugify(title)}
        >
          Create
        </button>
      </form>
      {error && <p className="text-red-600">{error}</p>}

      {quizzes.length === 0 && <p className="text-neutral-500">No quizzes yet.</p>}

      <ul className="flex flex-col gap-2">
        {quizzes.map((quiz) => (
          <li key={quiz.id}>
            <Link to="/host/quizzes/$quizId" params={{ quizId: quiz.id }}>
              <span className="font-semibold">{quiz.title}</span>{" "}
              <span className="text-neutral-500">{quiz.status}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}