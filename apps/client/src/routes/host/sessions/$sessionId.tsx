import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import { api } from "../../../lib/orpc";
import { useSession } from "../../../lib/useSession";
import type { SessionState } from "@quiz/api";
import { NameEditor } from "../../../lib/NameEditor";

export const Route = createFileRoute("/host/sessions/$sessionId")({
  loader: ({ params }) => api.session.read({ id: params.sessionId }),
  component: SessionControl,
});

// The one command that moves the quiz forward. Exactly one of these is allowed in any phase.
const STEPS: { command: HostCommand; label: string }[] = [
  { command: "start", label: "Start quiz" },
  { command: "startCategory", label: "Start category" },
  { command: "startTimer", label: "Start timer" },
  { command: "lock", label: "Lock answers" },
  { command: "reveal", label: "Reveal answer" },
  { command: "next", label: "Next question" },
  { command: "finish", label: "Finish quiz" },
];

type HostCommand = Parameters<typeof api.host.command>[0]["command"];

const MEDIA_COMMANDS = [
  { command: "mediaPlay", label: "Play" },
  { command: "mediaPause", label: "Pause" },
  { command: "mediaRestart", label: "Restart" },
] as const;

function SessionControl() {
  const session = Route.useLoaderData();
  const navigate = useNavigate();
  const { state, connected, secondsLeft } = useSession(session.id, "host");
  const [base, setBase] = useState(window.location.origin);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const joinUrl = `${base.replace(/\/+$/, "")}/play/${session.id}`;

  async function send(command: HostCommand) {
    setError(null);
    setBusy(true);
    try {
      await api.host.command({ sessionId: session.id, command });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    setError(null);
    try {
      await api.session.delete({ id: session.id });
      await navigate({ to: "/host/sessions" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  const phase = state?.phase ?? session.phase;
  const q = state?.question;
  const allowed = state?.allowed ?? [];
  const step = STEPS.find((s) => allowed.includes(s.command));
  const stepLabel =
    step?.command === "next" && state?.phase === "standings"
      ? "Continue"
      : step?.label;

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{session.quizTitle}</h1>
          <p className="text-neutral-500">
            {phase}
            {state?.round && ` · ${state.round.name}`}
            {" · "}
            {state?.playerCount ?? session.participantCount} players
            {phase === "question" &&
              secondsLeft !== null &&
              ` · ${secondsLeft}s left`}
            {!connected && " · reconnecting…"}
          </p>
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        {state && (
          <div className="flex flex-col gap-3">
            <div>
              <button
                type="button"
                className="rounded border px-3 py-1 text-sm"
                disabled={busy}
                onClick={() => send("toggleLeaderboard")}
              >
                {state.showLeaderboard
                  ? "Hide leaderboard"
                  : "Show leaderboard"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {step && (
                <button
                  type="button"
                  className="rounded border-2 px-6 py-3 text-lg font-semibold"
                  disabled={busy}
                  onClick={() => send(step.command)}
                >
                  {stepLabel}
                </button>
              )}
              {allowed.includes("skip") && (
                <button
                  type="button"
                  className="text-sm underline"
                  disabled={busy}
                  onClick={() => send("skip")}
                >
                  Skip question
                </button>
              )}
              {state.phase === "finished" && (
                <p className="text-neutral-500">Quiz finished.</p>
              )}
            </div>

            {q?.media &&
              q.media.kind !== "image" &&
              allowed.includes("mediaPlay") && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-neutral-500">
                    Media: {state.playback.status}
                  </span>
                  {MEDIA_COMMANDS.map(({ command, label }) => (
                    <button
                      key={command}
                      type="button"
                      className="rounded border px-3 py-1"
                      disabled={busy}
                      onClick={() => send(command)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
          </div>
        )}
      </div>
      {error && <p className="text-red-600">{error}</p>}
      {state && (
        <AnswersPanel state={state} busy={busy} onLock={() => send("lock")} />
      )}
      {q && state && (
        <div className="flex flex-col gap-2 rounded border p-4">
          <p className="text-sm text-neutral-500">
            Question {(state.questionIndex ?? 0) + 1} of {state.questionCount} ·{" "}
            {q.kind} · {q.timeLimit}s · {q.points} pt
          </p>
          <p className="text-xl font-semibold">{q.prompt}</p>
          <ul>
            {q.options.map((o) => (
              <li key={o.id}>
                {state.reveal?.correctOptionIds.includes(o.id) ? "✓" : "·"}{" "}
                {o.text}
              </li>
            ))}
            {state.reveal?.acceptedAnswers.map((a) => (
              <li key={a}>✓ {a}</li>
            ))}
          </ul>
          <p className="text-sm text-neutral-500">
            The host always sees the answer key.
          </p>
        </div>
      )}

      {state?.leaderboard && (
        <ol className="flex max-w-md flex-col gap-1">
          {state.leaderboard.map((r, i) => (
            <li key={r.id} className="flex justify-between border-b py-1">
              <span>
                {i + 1}. {r.name}
              </span>
              <span className="font-semibold">{r.score}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-wrap items-start gap-6 rounded border p-4">
        <div className="bg-white p-3">
          <QRCodeSVG value={joinUrl} size={160} />
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <a
            className="self-start rounded border-2 px-4 py-2 font-semibold"
            href={`/screen/${session.id}`}
            target="_blank"
            rel="noreferrer"
          >
            Open projector
          </a>
          <p className="break-all text-sm">{joinUrl}</p>
          <div className="flex flex-wrap items-end gap-2">
            <button
              type="button"
              className="rounded border px-3 py-1"
              onClick={() => navigator.clipboard?.writeText(joinUrl)}
            >
              Copy link
            </button>
            <label className="flex flex-col gap-1 text-sm">
              Address players will use
              <input
                className="rounded border px-2 py-1"
                value={base}
                onChange={(e) => setBase(e.target.value)}
              />
            </label>
          </div>
        </div>
      </div>

      {state?.phase === "lobby" && state.participants && (
        <div className="flex flex-col gap-2 rounded border p-4">
          <h2 className="text-lg font-semibold">
            Players ({state.participants.length})
          </h2>
          {state.participants.length === 0 && (
            <p className="text-neutral-500">Nobody has joined yet.</p>
          )}
          <ul className="flex flex-col gap-1">
            {state.participants.map((p) => (
              <li key={p.participantId} className="flex items-center gap-3">
                <span className="font-medium">{p.name}</span>
                <NameEditor
                  key={p.name}
                  current={p.name}
                  save={(name) =>
                    api.participant.renameAsHost({ id: p.participantId, name })
                  }
                  label="Rename"
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        className="self-start rounded border px-3 py-2"
        onClick={() =>
          confirm("Delete this session and all its answers?") && onDelete()
        }
      >
        Delete session
      </button>
    </section>
  );
}

function AnswersPanel({
  state,
  busy,
  onLock,
}: {
  state: SessionState;
  busy: boolean;
  onLock: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState<string | null>(null);

  const q = state.question;
  const rows = state.participants;
  if (!q || !rows || !["question", "locked", "reveal"].includes(state.phase))
    return null;

  const optionText = new Map(q.options.map((o) => [o.id, o.text]));
  const answered = rows.filter((r) => r.answered);
  const waiting = rows.filter((r) => !r.answered);
  const live = state.phase === "question";
  const graded = !live;
  const canAccept = state.allowed?.includes("grade") ?? false;

  const describe = (r: (typeof rows)[number]) =>
    q.kind === "text"
      ? (r.text ?? "")
      : r.optionIds.map((id) => optionText.get(id) ?? "?").join(", ");

  // Incorrect typed answers, grouped by what they say (ignoring case)
  const wrong = new Map<string, { text: string; names: string[] }>();
  if (q.kind === "text") {
    for (const r of answered) {
      if (r.correct !== false) continue;
      const text = (r.text ?? "").trim();
      const key = text.toLowerCase();
      const group = wrong.get(key) ?? { text, names: [] };
      group.names.push(r.name);
      wrong.set(key, group);
    }
  }

  async function accept(text: string) {
    setError(null);
    setAccepting(text);
    try {
      await api.host.acceptAnswer({ sessionId: state.id, text });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setAccepting(null);
    }
  }

  async function undo(id: string) {
    setError(null);
    setAccepting(id);
    try {
      await api.host.undoAccept({ sessionId: state.id, id });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setAccepting(null);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          Answers: {answered.length} of {rows.length}
        </h2>
        {state.phase === "question" && (
          <button
            type="button"
            className="rounded border px-3 py-1"
            disabled={busy || !state.allowed?.includes("lock")}
            onClick={onLock}
          >
            {waiting.length === 0
              ? "Everyone's in: lock answers"
              : "Lock answers now"}
          </button>
        )}
      </div>

      <div className="h-2 rounded bg-neutral-200">
        <div
          className="h-2 rounded bg-neutral-600"
          style={{
            width: `${rows.length ? (answered.length / rows.length) * 100 : 0}%`,
          }}
        />
      </div>

      {state.phase === "question" && waiting.length > 0 && (
        <p className="text-sm text-neutral-500">
          Waiting on{" "}
          {waiting
            .slice(0, 8)
            .map((r) => r.name)
            .join(", ")}
          {waiting.length > 8 && ` and ${waiting.length - 8} more`}
        </p>
      )}

      <table className="w-full text-left text-sm">
        <tbody>
          {rows.map((r) => (
            <tr key={r.participantId} className="border-t">
              <td className="py-1 pr-4 font-medium">
                {r.name}{" "}
                <NameEditor
                  key={r.name}
                  current={r.name}
                  save={(name) =>
                    api.participant.renameAsHost({ id: r.participantId, name })
                  }
                  label="Rename"
                />
              </td>
              <td className="py-1">
                {r.answered ? (
                  <>
                    {r.correct !== null && (
                      <span className="mr-2">{r.correct ? "✓" : "✗"}</span>
                    )}
                    {describe(r)}
                  </>
                ) : (
                  <span className="text-neutral-400">
                    {graded ? "no answer" : "…"}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {q.kind === "text" && (
        <div className="flex flex-col gap-2 border-t pt-3">
          <h3 className="font-semibold">
            Incorrect answers{live && " so far"}
          </h3>
          {wrong.size === 0 ? (
            <p className="text-sm text-neutral-500">None.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {[...wrong.entries()].map(([key, g]) => (
                <li key={key} className="flex flex-wrap items-center gap-3">
                  <span className="font-medium">“{g.text}”</span>
                  <span className="text-sm text-neutral-500">
                    {g.names.join(", ")}
                  </span>
                  {canAccept && (
                    <button
                      type="button"
                      className="rounded border px-2 py-0.5 text-sm"
                      disabled={accepting !== null}
                      onClick={() => accept(g.text)}
                    >
                      {accepting === g.text
                        ? "Accepting…"
                        : "Accept as correct"}
                    </button>
                  )}
                  {state.acceptedByHost && state.acceptedByHost.length > 0 && (
                    <div className="flex flex-col gap-2 border-t pt-3">
                      <h3 className="font-semibold">Accepted this session</h3>
                      <ul className="flex flex-col gap-2">
                        {state.acceptedByHost.map((a) => (
                          <li
                            key={a.id}
                            className="flex flex-wrap items-center gap-3"
                          >
                            <span className="font-medium">“{a.text}”</span>
                            {canAccept && (
                              <button
                                type="button"
                                className="rounded border px-2 py-0.5 text-sm"
                                disabled={accepting !== null}
                                onClick={() => undo(a.id)}
                              >
                                {accepting === a.id ? "Undoing…" : "Undo"}
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {error && <p className="text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
}
