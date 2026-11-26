import { useState, type SubmitEvent } from "react";
import {
  createFileRoute,
  Link,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { ago } from "../../../lib/ago";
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
  const router = useRouter();
  const [quizId, setQuizId] = useState(quizzes[0]?.id ?? "");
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
      const session = await api.session.create({ quizId });
      await navigate({
        to: "/host/sessions/$sessionId",
        params: { sessionId: session.id },
      });
    });
  }

  const remove = (id: string, name: string) =>
    confirm(`Delete this session of "${name}" and all its answers?`) &&
    run(async () => {
      await api.session.delete({ id });
      await router.invalidate();
    });

  return (
    <section className="flex flex-col gap-7">
      <div className="flex flex-col gap-2">
        <h1 className="text-[40px] font-extrabold tracking-tight">Sessions</h1>
        <p className="text-lg text-quiz-muted">
          A session is one live run of a quiz. Players join by QR code or link.
        </p>
      </div>

      <form onSubmit={onCreate} className="card flex items-end gap-4">
        <div className="flex w-full flex-col gap-2">
          <label htmlFor="session-quiz" className="text-[15px] font-semibold">
            Quiz
          </label>
          <select
            id="session-quiz"
            className="field"
            value={quizId}
            onChange={(e) => setQuizId(e.target.value)}
          >
            {quizzes.map((q) => (
              <option key={q.id} value={q.id}>
                {q.title}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || !quizId}
        >
          Create session
        </button>
      </form>

      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}

      <section className="card overflow-hidden p-0">
        {sessions.length === 0 ? (
          <p className="p-6 text-quiz-muted">No sessions yet.</p>
        ) : (
          <ul className="flex flex-col">
            {sessions.map((s, i) => (
              <li
                key={s.id}
                className={`flex min-h-22 items-center gap-6 px-6 py-4 ${i > 0 ? "border-t border-quiz-line" : ""}`}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex items-center gap-3">
                    <span className="truncate text-[22px] font-bold">
                      {s.quizTitle}
                    </span>
                    <span
                      className={`inline-flex h-7 items-center rounded-full px-3 text-[13px] font-bold tracking-wide ${
                        s.phase === "finished"
                          ? "bg-white/12 text-quiz-muted"
                          : "bg-quiz-blue"
                      }`}
                    >
                      {s.phase === "lobby"
                        ? "Lobby"
                        : s.phase === "finished"
                          ? "Finished"
                          : "Live"}
                    </span>
                  </div>
                  <div className="text-base text-quiz-muted">
                    {s.participantCount}{" "}
                    {s.participantCount === 1 ? "player" : "players"} · Created{" "}
                    {ago(s.createdAt)}
                  </div>
                </div>
                <Link
                  to="/host/sessions/$sessionId"
                  params={{ sessionId: s.id }}
                  className="btn btn-primary"
                >
                  Open control panel
                </Link>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busy}
                  onClick={() => remove(s.id, s.quizTitle)}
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
