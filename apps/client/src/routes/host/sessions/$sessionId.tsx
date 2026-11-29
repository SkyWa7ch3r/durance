import { useState, type SubmitEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import type { SessionState } from "@durance/api";
import { api } from "../../../lib/orpc";
import { useSession } from "../../../lib/useSession";

export const Route = createFileRoute("/host/sessions/$sessionId")({
  loader: ({ params }) => api.session.read({ id: params.sessionId }),
  component: SessionControl,
});

type HostCommand = Parameters<typeof api.host.command>[0]["command"];

// The one command that moves the quiz forward. Exactly one of these is allowed in any phase.
const STEPS: { command: HostCommand; label: string }[] = [
  { command: "start", label: "Start quiz" },
  { command: "startCategory", label: "Start round" },
  { command: "startTimer", label: "Start timer" },
  { command: "lock", label: "Lock answers" },
  { command: "reveal", label: "Reveal answer" },
  { command: "next", label: "Next question" },
  { command: "finish", label: "Finish quiz" },
];

const MEDIA_COMMANDS = [
  { command: "mediaPlay", label: "Play" },
  { command: "mediaPause", label: "Pause" },
  { command: "mediaRestart", label: "Restart" },
] as const;

const PHASE_LABEL: Record<SessionState["phase"], string> = {
  lobby: "Lobby",
  category: "Round intro",
  preview: "Preview",
  question: "Question",
  locked: "Locked",
  reveal: "Reveal",
  standings: "Standings",
  leaderboard: "Leaderboard",
  finished: "Finished",
};

// Same idea as the server's matching: ignore case, accents, punctuation and spacing
const key = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

function SessionControl() {
  const session = Route.useLoaderData();
  const { state, connected, secondsLeft } = useSession(session.id, "host");
  const [base, setBase] = useState(window.location.origin);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const joinUrl = `${base.replace(/\/+$/, "")}/play/${session.id}`;
  const phase = state?.phase ?? session.phase;
  const q = state?.question ?? null;
  const allowed = state?.allowed ?? [];
  const step = STEPS.find((s) => allowed.includes(s.command));
  const stepLabel =
    step?.command === "next" && phase === "standings"
      ? "Continue"
      : step?.label;
  const playerCount = state?.playerCount ?? session.participantCount;
  const number = (state?.questionIndex ?? 0) + 1;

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

  const nowShowing = q
    ? q.prompt
    : phase === "lobby"
      ? "Waiting for players"
      : phase === "category" && state?.round
        ? `Round ${state.round.number}: ${state.round.name}`
        : phase === "finished"
          ? "Quiz finished"
          : "Leaderboard";

  return (
    <section className="flex h-[calc(100dvh-92px)] min-h-[640px] flex-col gap-4">
      <div className="flex shrink-0 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <h1 className="truncate text-[30px] font-extrabold">
            {session.quizTitle}
          </h1>
          <span className="inline-flex h-7 shrink-0 items-center rounded-full bg-quiz-blue px-3 text-[13px] font-bold">
            {PHASE_LABEL[phase]}
          </span>
          <span className="shrink-0 text-base text-quiz-muted">
            {q && state
              ? `Question ${number} of ${state.questionCount} · `
              : ""}
            {playerCount} {playerCount === 1 ? "player" : "players"}
            {!connected && " · reconnecting…"}
          </span>
        </div>
        <div className="flex shrink-0 gap-3">
          <a
            className="btn btn-outline"
            href={`/screen/${session.id}`}
            target="_blank"
            rel="noreferrer"
          >
            Projector screen
          </a>
          <a
            className="btn btn-outline"
            href={`/play/${session.id}`}
            target="_blank"
            rel="noreferrer"
          >
            Player page
          </a>
          <Link to="/host/sessions" className="btn btn-outline">
            All sessions
          </Link>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-4">
        {/* join and typed answers */}
        <div className="flex min-h-0 w-[300px] shrink-0 flex-col gap-4">
          <section className="card flex shrink-0 flex-col gap-3.5 p-5">
            <h2 className="text-[22px] font-bold">Join</h2>
            <div className="flex items-center gap-4">
              <div className="shrink-0 rounded-control bg-white p-2.5">
                <QRCodeSVG
                  value={joinUrl}
                  size={102}
                  bgColor="#ffffff"
                  fgColor="#282425"
                />
              </div>
              <div className="min-w-0 text-sm text-quiz-muted">
                Scan, or open{" "}
                <span className="font-semibold break-all text-white">
                  {joinUrl}
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="base" className="text-[15px] font-semibold">
                Address players will use
              </label>
              <input
                id="base"
                className="field"
                value={base}
                onChange={(e) => setBase(e.target.value)}
              />
            </div>
          </section>

          {state && q?.kind === "text" && <TypedAnswers state={state} />}
        </div>

        {/* now showing and controls */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
          <section className="card flex min-h-0 flex-1 flex-col justify-between gap-4 p-[22px]">
            <div className="flex items-start justify-between gap-6">
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="text-[13px] font-bold text-quiz-sky">
                  Now showing
                </div>
                <div className="text-[26px] leading-tight font-bold">
                  {nowShowing}
                </div>
              </div>
              {q && (phase === "question" || phase === "preview") && (
                <div className="shrink-0 text-right">
                  <div className="text-[40px] leading-none font-extrabold tabular-nums">
                    {phase === "question"
                      ? (secondsLeft ?? q.timeLimit)
                      : q.timeLimit}
                    s
                  </div>
                  <div className="text-[13px] text-quiz-muted">
                    {phase === "question" ? "left" : "time limit"}
                  </div>
                </div>
              )}
            </div>

            {q && q.kind !== "text" && (
              <div className="grid grid-cols-2 gap-2.5">
                {q.options.map((o, i) => {
                  const right = !!state?.reveal?.correctOptionIds.includes(
                    o.id,
                  );
                  return (
                    <div
                      key={o.id}
                      className={`flex h-12 items-center gap-3 rounded-control px-3.5 text-[17px] font-semibold ${
                        right ? "bg-white text-quiz-dark" : "bg-white/8"
                      }`}
                    >
                      <span className="font-extrabold">
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{o.text}</span>
                      {right && (
                        <span className="text-[13px] font-extrabold">
                          Correct answer
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {q?.kind === "text" && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-bold text-quiz-sky">
                  Accepted answers
                </span>
                {state?.reveal?.acceptedAnswers.map((a) => (
                  <span
                    key={a}
                    className="rounded-full bg-white px-3 py-1 text-[15px] font-semibold text-quiz-dark"
                  >
                    {a}
                  </span>
                ))}
              </div>
            )}

            {q &&
              state &&
              (phase === "question" ||
                phase === "locked" ||
                phase === "reveal") && (
                <div className="flex items-center gap-4">
                  <span className="text-[15px] font-semibold">
                    {state.answered} of {state.playerCount} answered
                  </span>
                  <div className="h-3 flex-1 rounded-md bg-white/14">
                    <div
                      className="h-3 rounded-md bg-quiz-sky transition-[width] duration-500"
                      style={{
                        width: `${state.playerCount > 0 ? Math.min(100, (state.answered / state.playerCount) * 100) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              )}
          </section>

          <section className="card flex shrink-0 flex-col gap-3.5 p-[22px]">
            <h2 className="text-[22px] font-bold">Controls</h2>
            <div className="flex flex-wrap items-center gap-3">
              {step && (
                <button
                  type="button"
                  className="btn btn-primary h-14 min-w-56 text-lg"
                  disabled={busy}
                  onClick={() => send(step.command)}
                >
                  {stepLabel}
                </button>
              )}
              {phase === "finished" && (
                <span className="text-quiz-muted">Quiz finished.</span>
              )}
              {allowed.includes("skip") && (
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busy}
                  onClick={() => send("skip")}
                >
                  Skip question
                </button>
              )}
              {state && (
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busy}
                  onClick={() => send("toggleLeaderboard")}
                >
                  {state.showLeaderboard
                    ? "Hide leaderboard"
                    : "Show leaderboard"}
                </button>
              )}
            </div>

            {q?.media &&
              q.media.kind !== "image" &&
              allowed.includes("mediaPlay") && (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[15px] font-semibold">
                    Projector media
                  </span>
                  {MEDIA_COMMANDS.map(({ command, label }) => (
                    <button
                      key={command}
                      type="button"
                      className="btn btn-outline"
                      disabled={busy}
                      onClick={() => send(command)}
                    >
                      {label}
                    </button>
                  ))}
                  <span className="text-sm text-quiz-muted">
                    {state?.playback.status}
                  </span>
                </div>
              )}

            {error && (
              <p role="alert" className="text-red-300">
                {error}
              </p>
            )}
          </section>
        </div>

        {/* players */}
        {state && <Players state={state} />}
      </div>
    </section>
  );
}

// ---------- typed answers ----------

function TypedAnswers({ state }: { state: SessionState }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const canAccept = state.allowed?.includes("grade") ?? false;

  // One row per distinct answer, ignoring case and punctuation
  const groups = new Map<
    string,
    { text: string; count: number; accepted: boolean }
  >();
  for (const r of state.participants ?? []) {
    if (!r.answered || !r.text?.trim()) continue;
    const k = key(r.text);
    const group = groups.get(k) ?? {
      text: r.text.trim(),
      count: 0,
      accepted: false,
    };
    group.count++;
    group.accepted ||= r.correct === true;
    groups.set(k, group);
  }
  const rows = [...groups.entries()].sort((a, b) => b[1].count - a[1].count);
  const addedByHost = new Map(
    (state.acceptedByHost ?? []).map((a) => [key(a.text), a.id]),
  );

  async function run(id: string, action: () => Promise<unknown>) {
    setError(null);
    setPending(id);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="card flex min-h-0 flex-1 flex-col gap-1.5 p-5">
      <h2 className="text-[22px] font-bold">Typed answers</h2>
      <p className="shrink-0 text-sm text-quiz-muted">
        Add a variant as an accepted answer to mark everyone who wrote it right.
      </p>
      {rows.length === 0 ? (
        <p className="pt-2 text-quiz-muted">No answers yet.</p>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {rows.map(([k, g]) => {
            const undoId = addedByHost.get(k);
            return (
              <li key={k} className="flex min-h-14 items-center gap-2.5">
                <span className="min-w-0 flex-1 truncate text-base font-semibold">
                  {g.text}
                </span>
                <span className="text-sm text-quiz-muted">{g.count}</span>
                {g.accepted ? (
                  <>
                    <span className="inline-flex h-7 items-center rounded-full bg-white/14 px-3 text-[13px] font-bold">
                      Accepted
                    </span>
                    {undoId && canAccept && (
                      <button
                        type="button"
                        className="text-sm font-semibold text-quiz-sky"
                        disabled={pending !== null}
                        onClick={() =>
                          run(k, () =>
                            api.host.undoAccept({
                              sessionId: state.id,
                              id: undoId,
                            }),
                          )
                        }
                      >
                        Undo
                      </button>
                    )}
                  </>
                ) : (
                  canAccept && (
                    <button
                      type="button"
                      className="btn btn-outline h-11 px-3.5"
                      disabled={pending !== null}
                      onClick={() =>
                        run(k, () =>
                          api.host.acceptAnswer({
                            sessionId: state.id,
                            text: g.text,
                          }),
                        )
                      }
                    >
                      Add
                    </button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}

// ---------- players ----------

function Players({ state }: { state: SessionState }) {
  const [error, setError] = useState<string | null>(null);
  const rows = [...(state.participants ?? [])].sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name),
  );
  const q = state.question;
  const showAnswers =
    !!q &&
    (state.phase === "question" ||
      state.phase === "locked" ||
      state.phase === "reveal");
  const letters = new Map(
    (q?.options ?? []).map((o, i) => [o.id, String.fromCharCode(65 + i)]),
  );

  async function adjust(participantId: string, delta: number) {
    setError(null);
    try {
      await api.host.adjustScore({ sessionId: state.id, participantId, delta });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  const summary = (r: (typeof rows)[number]) => {
    if (!r.answered)
      return state.phase === "question" ? "waiting…" : "no answer";
    const mark = r.correct === null ? "" : r.correct ? "✓ " : "✗ ";
    const what =
      q?.kind === "text"
        ? `“${r.text}”`
        : r.optionIds.map((id) => letters.get(id) ?? "?").join(", ");
    return `${mark}${what}`;
  };

  return (
    <section className="card flex min-h-0 w-[320px] shrink-0 flex-col gap-2 p-5">
      <div className="flex shrink-0 items-center justify-between">
        <h2 className="text-[22px] font-bold">Players</h2>
        <span className="text-[15px] text-quiz-muted">
          {rows.length} joined
        </span>
      </div>
      <p className="shrink-0 text-sm text-quiz-muted">
        − and + correct a score. Changes are kept in the score log.
      </p>

      <ul className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {rows.map((r) => (
          <li
            key={r.participantId}
            className="flex min-h-14 items-center gap-2.5"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-[17px] font-semibold">{r.name}</div>
              {showAnswers && (
                <div className="truncate text-[13px] text-quiz-muted">
                  {summary(r)}
                </div>
              )}
            </div>
            <span className="min-w-8 text-right text-[17px] font-extrabold tabular-nums">
              {r.score}
            </span>
            <button
              type="button"
              aria-label={`Remove a point from ${r.name}`}
              className="size-11 shrink-0 rounded-control border-2 border-white/35 text-xl font-bold hover:bg-white/8"
              onClick={() => adjust(r.participantId, -1)}
            >
              −
            </button>
            <button
              type="button"
              aria-label={`Add a point to ${r.name}`}
              className="size-11 shrink-0 rounded-control border-2 border-white/35 text-xl font-bold hover:bg-white/8"
              onClick={() => adjust(r.participantId, 1)}
            >
              +
            </button>
          </li>
        ))}
      </ul>

      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
      <RenameForm
        players={rows.map((r) => ({ id: r.participantId, name: r.name }))}
      />
    </section>
  );
}

function RenameForm({ players }: { players: { id: string; name: string }[] }) {
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.participant.renameAsHost({ id, name });
      setName("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex shrink-0 flex-col gap-2 border-t border-quiz-line pt-3"
    >
      <div className="text-[15px] font-semibold">Rename a player</div>
      <select
        className="field h-11 text-base"
        value={id}
        onChange={(e) => setId(e.target.value)}
      >
        <option value="">Choose a player…</option>
        {players.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <input
          className="field h-11 text-base"
          placeholder="New name"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary h-11 px-4"
          disabled={busy || !id || !name.trim()}
        >
          Save
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
    </form>
  );
}
