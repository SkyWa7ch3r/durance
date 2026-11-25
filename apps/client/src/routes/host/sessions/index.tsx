import { useState, type SubmitEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { api } from "../../../lib/orpc";

export const Route = createFileRoute("/host/sessions/")({
  loader: async () => {
    const [sessions, quizzes] = await Promise.all([
      api.session.readMany({}),
      api.quiz.readMany(),
    ]);
    return { sessions, quizzes };
  },
  component: Sessions,
});

function Sessions() {
  const { sessions, quizzes } = Route.useLoaderData();
  const navigate = useNavigate();
  const [quizId, setQuizId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const session = await api.session.create({ quizId });
      await navigate({
        to: "/host/sessions/$sessionId",
        params: { sessionId: session.id },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Sessions</h1>

      <form onSubmit={onSubmit} className="flex items-end gap-2">
        <label className="flex flex-col gap-1">
          Start a session from
          <select
            className="rounded border px-3 py-2"
            value={quizId}
            onChange={(e) => setQuizId(e.target.value)}
          >
            <option value="">Choose a quiz…</option>
            {quizzes.map((q) => (
              <option key={q.id} value={q.id}>
                {q.title}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="rounded border px-3 py-2"
          disabled={busy || !quizId}
        >
          Start session
        </button>
      </form>
      {error && <p className="text-red-600">{error}</p>}

      {sessions.length === 0 && (
        <p className="text-neutral-500">No sessions yet.</p>
      )}

      <ul className="flex flex-col gap-2">
        {sessions.map((s) => (
          <li key={s.id}>
            <Link to="/host/sessions/$sessionId" params={{ sessionId: s.id }}>
              <span className="font-semibold">{s.quizTitle}</span>{" "}
              <span className="text-neutral-500">
                {s.phase} · {s.participantCount} players ·{" "}
                {s.createdAt.toLocaleString()}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
