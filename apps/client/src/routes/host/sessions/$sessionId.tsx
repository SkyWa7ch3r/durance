import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import { api } from "../../../lib/orpc";
import { useSession } from "../../../lib/useSession";

export const Route = createFileRoute("/host/sessions/$sessionId")({
  loader: ({ params }) => api.session.read({ id: params.sessionId }),
  component: SessionControl,
});

// The first six are the main flow, and the rest are side actions.
const COMMANDS = [
  { command: "start", label: "Start quiz" },
  { command: "startCategory", label: "Start category" },
  { command: "startTimer", label: "Start timer" },
  { command: "lock", label: "Lock answers" },
  { command: "reveal", label: "Reveal answer" },
  { command: "next", label: "Next question" },
  { command: "finish", label: "Finish quiz" },
  { command: "skip", label: "Skip question" },
  { command: "toggleLeaderboard", label: "Show / hide leaderboard" },
] as const;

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
        <a
          className="underline"
          href={`/screen/${session.id}`}
          target="_blank"
          rel="noreferrer"
        >
          Open projector
        </a>
      </header>

      <div className="flex flex-wrap gap-2">
        {COMMANDS.map(({ command, label }, i) => (
          <button
            key={command}
            type="button"
            className={`rounded border px-4 py-2 ${i < 6 ? "border-2 font-semibold" : ""}`}
            disabled={busy || !state?.allowed?.includes(command)}
            onClick={() => send(command)}
          >
            {command === "next" && state?.phase === "standings"
              ? "Continue"
              : label}
          </button>
        ))}
      </div>
      {q?.media && q.media.kind !== "image" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-neutral-500">
            Media: {state?.playback.status}
          </span>
          {MEDIA_COMMANDS.map(({ command, label }) => (
            <button
              key={command}
              type="button"
              className="rounded border px-3 py-1"
              disabled={busy || !state?.allowed?.includes(command)}
              onClick={() => send(command)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {error && <p className="text-red-600">{error}</p>}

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

      <details className="flex flex-col gap-3">
        <summary className="cursor-pointer">Join link and QR code</summary>
        <div className="mt-3 flex flex-col gap-3">
          <label className="flex max-w-md flex-col gap-1">
            Address players will use
            <input
              className="rounded border px-3 py-2"
              value={base}
              onChange={(e) => setBase(e.target.value)}
            />
          </label>
          <div className="inline-block self-start bg-white p-3">
            <QRCodeSVG value={joinUrl} size={192} />
          </div>
          <p className="break-all">{joinUrl}</p>
        </div>
      </details>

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
