import { useEffect, useState, type ReactNode, type SubmitEvent } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { ORPCError } from "@orpc/client";
import type { Me, SessionState } from "@durance/api";
import {
  DEFAULT_PARTICIPANT_TREE,
  type Widget,
} from "@durance/db/customSchemas";
import { CategoryIcon } from "../../lib/CategoryIcon";
import { FitText } from "../../lib/FitText";
import { stacked } from "../../lib/layout";
import { AnswerGrid, isTrueFalse, LayoutView } from "../../lib/quizView";
import { NameEditor } from "../../lib/NameEditor";
import { useMinWidth } from "../../lib/useMinWidth";
import { useSession } from "../../lib/useSession";
import { api } from "../../lib/orpc";

const tokenKey = (sessionId: string) => `quiz:token:${sessionId}`;

const EVENT_LABEL = "HTTP 418 hour";
const NAME_MAX = 40;

export const Route = createFileRoute("/play/$sessionId")({
  loader: async ({ params }) => {
    const session = await api.session.lookup({ id: params.sessionId });

    let participant = null;
    const token = localStorage.getItem(tokenKey(session.id));
    if (token) {
      try {
        participant = await api.participant.rejoin({ token });
      } catch (e) {
        // Only forget the token if the server says it's gone, not on a network blip
        if (e instanceof ORPCError && e.code === "NOT_FOUND") {
          localStorage.removeItem(tokenKey(session.id));
        } else {
          throw e;
        }
      }
    }

    return {
      session,
      participant: participant?.sessionId === session.id ? participant : null,
    };
  },
  component: Play,
});

// ---------- small shared pieces ----------

const ICONS = {
  lock: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  cross: "M6 6l12 12M18 6L6 18",
  monitor: "M3 5h18v11H3zM8 20h8M12 16v4",
} as const;

function Icon({
  name,
  className = "size-5",
}: {
  name: keyof typeof ICONS;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

const ordinal = (n: number) => {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};

function Shell({
  title,
  right,
  children,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex h-dvh flex-col bg-quiz-dark text-white">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-quiz-line p-5">
        <div className="truncate text-lg font-bold">{title}</div>
        {right && (
          <div className="shrink-0 text-sm text-quiz-muted">{right}</div>
        )}
      </header>
      <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col">
        {children}
      </div>
    </div>
  );
}

const Notice = ({ children }: { children: ReactNode }) => (
  <div className="grid flex-1 place-items-center p-8 text-center text-xl text-quiz-muted">
    {children}
  </div>
);

// ---------- joining ----------

function Play() {
  const { session, participant } = Route.useLoaderData();
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const joined = await api.participant.join({
        sessionId: session.id,
        name,
      });
      localStorage.setItem(tokenKey(session.id), joined.token);
      await router.invalidate(); // re-runs the loader, which rejoins with the new token
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const token = localStorage.getItem(tokenKey(session.id));
  if (participant && token)
    return <PlayerGame sessionId={session.id} token={token} />;

  if (session.phase === "finished") {
    return (
      <Shell title={session.quizTitle} right={EVENT_LABEL}>
        <Notice>This quiz has finished.</Notice>
      </Shell>
    );
  }

  if (session.mode === "team") {
    return (
      <Shell title={session.quizTitle} right={EVENT_LABEL}>
        <Notice>Team sessions aren't supported yet.</Notice>
      </Shell>
    );
  }

  return (
    <Shell title={session.quizTitle} right={EVENT_LABEL}>
      <form
        onSubmit={onSubmit}
        className="flex flex-1 flex-col gap-7 px-5 pt-10 pb-6"
      >
        <div className="flex flex-col gap-3">
          <div className="text-[13px] font-bold uppercase tracking-[0.08em] text-quiz-sky">
            Join the quiz
          </div>
          <h1 className="text-4xl leading-[1.08] font-bold tracking-tight">
            What is your name?
          </h1>
        </div>

        <div className="flex flex-col gap-2.5">
          <label htmlFor="name" className="font-semibold">
            Your name
          </label>
          <input
            id="name"
            className="h-16 rounded-2xl border-2 border-white/35 bg-quiz-panel px-5 text-[22px] font-medium text-white placeholder:text-quiz-muted focus:border-quiz-sky"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
          <div className="flex justify-between gap-4 text-sm text-quiz-muted">
            <span>Shown on the big screen and leaderboard.</span>
            <span className="tabular-nums">
              {name.length} / {NAME_MAX}
            </span>
          </div>
          {error && (
            <p role="alert" className="text-red-300">
              {error}
            </p>
          )}
        </div>

        <div className="flex-1" />
        <button
          type="submit"
          className="h-17 rounded-[18px] bg-quiz-blue text-[22px] font-bold text-white disabled:bg-white/12 disabled:text-quiz-muted"
          disabled={busy || !name.trim()}
        >
          Join quiz
        </button>
      </form>
    </Shell>
  );
}

// ---------- the live game ----------

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

function ResultBanner({
  me,
  points,
  typed,
}: {
  me: Me | null;
  points: number;
  typed: boolean;
}) {
  const right = me?.correct === true;
  const answered = !!me?.answered;

  return (
    <div
      role="status"
      className={`mx-5 mt-4 flex shrink-0 animate-pop items-center gap-4 rounded-[20px] p-4 ${
        right ? "bg-quiz-sky text-quiz-dark" : "bg-white/10 text-white"
      }`}
    >
      <span
        className={`grid size-12 shrink-0 place-items-center rounded-full ${
          right ? "bg-quiz-blue text-white" : "bg-white/15"
        }`}
      >
        <Icon name={right ? "check" : "cross"} className="size-7" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[26px] leading-none font-extrabold">
          {right ? "Correct!" : answered ? "Not this time" : "No answer"}
        </div>
        <div className={`mt-1 text-[15px] ${right ? "" : "text-quiz-muted"}`}>
          {right
            ? `+${points} ${points === 1 ? "point" : "points"}`
            : answered
              ? typed
                ? "The accepted answers are below."
                : "The right answer is highlighted."
              : "You didn't answer in time."}
        </div>
      </div>
      {me?.score != null && (
        <div className="shrink-0 text-right">
          <div className="text-[12px] font-bold tracking-[0.08em] uppercase opacity-70">
            Score
          </div>
          <div className="text-[28px] leading-none font-extrabold tabular-nums">
            {me.score}
          </div>
        </div>
      )}
    </div>
  );
}

function PlayerGame({
  sessionId,
  token,
}: {
  sessionId: string;
  token: string;
}) {
  const { state, me, connected, secondsLeft } = useSession(
    sessionId,
    "player",
    token,
  );
  const wide = useMinWidth(1024);
  const [picked, setPicked] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [changing, setChanging] = useState(false); // "Change answer" was pressed on a typed answer
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const q = state?.question ?? null;

  // Adopt what the server holds for this player: on a new question, and after a reconnect
  const serverKey = `${q?.id}|${me?.optionIds.join(",")}|${me?.text ?? ""}`;
  useEffect(() => {
    setPicked(me?.optionIds ?? []);
    setTyped(me?.text ?? "");
    setChanging(false);
    setError(null);
  }, [serverKey]);

  async function submit(body: { optionIds?: string[]; text?: string }) {
    setError(null);
    setSending(true);
    try {
      await api.participant.submitAnswer({ token, ...body });
      setChanging(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSending(false);
    }
  }

  if (!state) {
    return (
      <div className="grid h-dvh place-items-center bg-quiz-dark text-xl text-quiz-muted">
        {connected ? "Loading…" : "Connecting…"}
      </div>
    );
  }

  if (state.phase === "lobby") {
    return (
      <Lobby
        state={state}
        me={me}
        onRename={(name) => api.participant.rename({ token, name })}
      />
    );
  }

  const showBoard =
    state.showLeaderboard ||
    state.phase === "standings" ||
    state.phase === "leaderboard" ||
    state.phase === "finished";
  if (showBoard && state.leaderboard) return <Board state={state} me={me} />;

  if (state.phase === "category" && state.round) {
    const { name, description, icon, number, count, questionCount } =
      state.round;
    return (
      <Shell title={state.quizTitle} right={me?.name}>
        <div className="flex flex-1 flex-col justify-center gap-4 overflow-auto px-5 text-center">
          {icon && (
            <div className="mx-auto grid size-24 place-items-center rounded-[28px] bg-quiz-blue">
              <CategoryIcon name={icon} className="size-14 text-white" />
            </div>
          )}
          <div className="text-[13px] font-bold uppercase tracking-[0.08em] text-quiz-sky">
            Round {number}
            {count > 1 && ` of ${count}`}
          </div>
          <h1 className="text-5xl leading-[1.05] font-bold tracking-tight">
            {name}
          </h1>
          {description && (
            <p className="text-xl leading-snug text-white/80">{description}</p>
          )}
          <p className="text-lg text-quiz-muted">
            {questionCount} {questionCount === 1 ? "question" : "questions"}
          </p>
        </div>
      </Shell>
    );
  }

  if (!q) {
    return (
      <div className="grid h-dvh place-items-center bg-quiz-dark text-xl text-quiz-muted">
        …
      </div>
    );
  }

  const question = q; // narrowed, so the helpers below can use it
  const open = state.phase === "question";
  const number = (state.questionIndex ?? 0) + 1;
  const trueFalse = isTrueFalse(question.options);
  const layout = question.layout;
  const participantTree = layout?.participant ?? DEFAULT_PARTICIPANT_TREE;
  const tree = wide ? participantTree : stacked(participantTree);
  const columns = wide
    ? (layout?.participantColumns ?? 1)
    : (layout?.mobileColumns ?? 1);

  const saved =
    !!me?.answered &&
    (question.kind === "text"
      ? (me.text ?? "") === typed.trim()
      : sameSet(picked, me.optionIds));
  const sent = saved && !changing; // a typed answer stays locked until "Change answer"
  const canSubmit =
    open &&
    !sending &&
    !saved &&
    (question.kind === "text" ? typed.trim() !== "" : picked.length > 0);

  function pick(id: string) {
    if (question.kind === "single") {
      setPicked([id]);
      void submit({ optionIds: [id] });
    } else {
      setPicked((p) =>
        p.includes(id) ? p.filter((x) => x !== id) : [...p, id],
      );
    }
  }

  const eyebrow =
    question.kind === "text"
      ? "Type your answer"
      : trueFalse
        ? "True or false"
        : `Question ${number}`;
  const mediaHint = !question.media
    ? null
    : question.media.kind === "audio"
      ? "Listen on the main screen"
      : question.media.kind === "image"
        ? "Look at the main screen"
        : "Watch the video on the main screen";

  function renderWidget(widget: Widget) {
    switch (widget) {
      case "question":
        return (
          <div className="flex h-full min-h-0 flex-col gap-2 py-3">
            <div className="shrink-0 text-[13px] font-semibold uppercase tracking-[0.08em] text-quiz-sky">
              {eyebrow}
            </div>
            <div className="min-h-0 flex-1">
              <FitText
                text={question.prompt}
                max={wide ? 44 : 26}
                min={15}
                className="font-semibold leading-[1.12] tracking-tight"
              />
            </div>
            {question.kind === "multiple" && (
              <div className="shrink-0 text-sm text-quiz-muted">
                Pick every answer that applies, then press Submit.
              </div>
            )}
            {mediaHint && (
              <div className="flex shrink-0 items-center gap-2 text-sm text-quiz-muted">
                <Icon name="monitor" className="size-4" />
                <span>{mediaHint}</span>
              </div>
            )}
          </div>
        );
      case "media":
        return null; // media plays on the projector only
      case "answers":
        if (question.kind === "text") {
          const revealed = !!state?.reveal;
          return (
            <div className="flex h-full flex-col justify-end gap-4 overflow-auto pb-4">
              {state?.reveal && (
                <div className="flex flex-col gap-2">
                  <div className="text-[13px] font-semibold tracking-[0.08em] text-quiz-sky uppercase">
                    Accepted answers
                  </div>
                  {state.reveal.acceptedAnswers.map((a) => (
                    <div
                      key={a}
                      className="rounded-[18px] bg-quiz-sky px-4 py-3 text-xl font-semibold text-quiz-dark"
                    >
                      {a}
                    </div>
                  ))}
                </div>
              )}
              <form
                className="flex flex-col gap-3"
                onSubmit={(e: SubmitEvent<HTMLFormElement>) => {
                  e.preventDefault();
                  if (canSubmit) void submit({ text: typed });
                }}
              >
                <label htmlFor="typed-answer" className="font-semibold">
                  Your answer
                </label>
                <input
                  id="typed-answer"
                  className={`h-16 rounded-2xl border-2 bg-quiz-panel px-5 text-[22px] font-medium text-white focus:border-quiz-sky disabled:opacity-60 ${
                    revealed && me?.correct
                      ? "border-quiz-sky"
                      : "border-white/35"
                  }`}
                  value={typed}
                  disabled={!open || sent}
                  maxLength={200}
                  autoComplete="off"
                  onChange={(e) => setTyped(e.target.value)}
                />
                {open &&
                  (sent ? (
                    <button
                      type="button"
                      className="h-17 rounded-[18px] border-2 border-white/40 text-[22px] font-bold"
                      onClick={() => setChanging(true)}
                    >
                      Change answer
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className="h-17 rounded-[18px] bg-quiz-blue text-[22px] font-bold text-white disabled:bg-white/12 disabled:text-quiz-muted"
                      disabled={!canSubmit}
                    >
                      Submit answer
                    </button>
                  ))}
              </form>
            </div>
          );
        }
        return (
          <AnswerGrid
            options={question.options}
            columns={columns}
            compact={!wide}
            selectedIds={picked}
            correctIds={state?.reveal?.correctOptionIds}
            onPick={open ? pick : undefined}
          />
        );
    }
  }

  const locked = (
    <span className="flex items-center gap-2.5 font-semibold text-white">
      <Icon name="lock" />
      Answer locked in. Waiting for the reveal.
    </span>
  );

  let status: ReactNode;
  switch (state.phase) {
    case "preview":
      status = "Get ready. The timer starts soon.";
      break;
    case "question":
      status = (question.kind === "text" ? sent : saved)
        ? locked
        : question.kind === "text"
          ? "You can change your answer until time is up."
          : "Tap an answer. You can change it until time is up.";
      break;
    case "locked":
      status = me?.answered ? locked : "Answers closed. You didn't answer.";
      break;
    default: // reveal
      status = "Waiting for the host to continue.";
  }

  const timerShown = state.phase === "preview" || state.phase === "question";
  const seconds =
    state.phase === "question"
      ? (secondsLeft ?? question.timeLimit)
      : question.timeLimit;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-quiz-dark text-white">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-quiz-line px-5 pt-5 pb-4">
        <div className="min-w-0">
          <div className="truncate text-lg font-bold">{state.quizTitle}</div>
          <div className="truncate text-sm text-quiz-muted">
            {me?.name}
            {!connected && " · reconnecting…"}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {state.round && (
            <span className="max-w-32 truncate rounded-full bg-quiz-blue px-3 py-1 text-xs font-semibold uppercase tracking-[0.04em]">
              {state.round.name}
            </span>
          )}
          <span className="text-sm text-quiz-muted tabular-nums">
            {number} / {state.questionCount}
          </span>
        </div>
      </header>

      {timerShown && (
        <div className="flex shrink-0 items-center gap-3 px-5 pt-4">
          <div className="h-2 flex-1 rounded bg-white/16">
            <div
              className="h-2 rounded bg-quiz-sky transition-[width] duration-1000 ease-linear"
              style={{
                width: `${Math.min(100, (seconds / question.timeLimit) * 100)}%`,
              }}
            />
          </div>
          <div className="w-10 text-right text-lg font-bold tabular-nums">
            {seconds}s
          </div>
        </div>
      )}

      {state.phase === "reveal" && (
        <ResultBanner
          me={me}
          points={question.points}
          typed={question.kind === "text"}
        />
      )}

      <div className="min-h-0 flex-1 px-5 pt-2">
        <LayoutView node={tree} renderWidget={renderWidget} bare gap="gap-3" />
      </div>

      <footer className="flex min-h-18 shrink-0 flex-col items-center justify-center gap-3 px-5 py-3 text-[15px] text-quiz-muted">
        {error && (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        )}
        {open && question.kind === "multiple" && (
          <button
            type="button"
            className="h-17 w-full rounded-[18px] bg-quiz-blue text-[22px] font-bold text-white disabled:bg-white/12 disabled:text-quiz-muted"
            disabled={!canSubmit}
            onClick={() => void submit({ optionIds: picked })}
          >
            {saved ? "Saved ✓" : "Submit answer"}
          </button>
        )}
        <div className="text-center">{status}</div>
      </footer>
    </div>
  );
}

// ---------- lobby ----------

function Lobby({
  state,
  me,
  onRename,
}: {
  state: SessionState;
  me: Me | null;
  onRename: (name: string) => Promise<unknown>;
}) {
  const shown = state.players.slice(0, 24);
  const more = state.playerCount - shown.length;

  return (
    <Shell title={state.quizTitle} right={EVENT_LABEL}>
      <div className="flex min-h-0 flex-1 flex-col gap-8 px-5 pt-10 pb-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="grid size-18 place-items-center rounded-full bg-quiz-blue">
            <Icon name="check" className="size-9" />
          </div>
          <div className="text-[13px] font-bold uppercase tracking-[0.08em] text-quiz-sky">
            You are in
          </div>
          <h1 className="text-[40px] leading-[1.08] font-bold tracking-tight break-words">
            {me?.name}
          </h1>
          <div className="flex items-center gap-3 text-lg text-white/80">
            <span>Waiting for the host to start</span>
            <span aria-hidden="true" className="flex gap-1.5">
              <span className="size-2 animate-pulse rounded-full bg-quiz-sky" />
              <span className="size-2 animate-pulse rounded-full bg-quiz-sky/60 [animation-delay:200ms]" />
              <span className="size-2 animate-pulse rounded-full bg-quiz-sky/30 [animation-delay:400ms]" />
            </span>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden rounded-card border border-quiz-line bg-quiz-panel p-5">
          <div className="font-bold tabular-nums">
            {state.playerCount} {state.playerCount === 1 ? "player" : "players"}{" "}
            in
          </div>
          <div className="flex flex-wrap content-start gap-2.5 overflow-hidden">
            {shown.map((name, i) => (
              <div
                key={`${i}-${name}`}
                className={`flex h-10 items-center rounded-full px-4 font-medium ${
                  name === me?.name ? "bg-quiz-blue" : "bg-white/10"
                }`}
              >
                {name}
              </div>
            ))}
            {more > 0 && (
              <div className="flex h-10 items-center px-1.5 text-quiz-muted">
                + {more} more
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col items-center gap-1 text-center text-sm text-quiz-muted">
          <span>Keep this page open. The quiz starts on its own.</span>
          <NameEditor
            current={me?.name ?? ""}
            save={onRename}
            variant="phone"
          />
        </div>
      </div>
    </Shell>
  );
}

// ---------- leaderboard ----------

function Board({ state, me }: { state: SessionState; me: Me | null }) {
  const rows = state.leaderboard ?? [];
  const index = rows.findIndex((r) => r.id === me?.id);
  const mine = index >= 0 ? rows[index] : null;
  const rank = index + 1;
  const gap = mine && index > 0 ? rows[index - 1].score - mine.score : 0;

  const standings = state.phase === "standings" && !!state.round;
  const right =
    state.phase === "finished"
      ? "Final scores"
      : standings && state.round
        ? `After round ${state.round.number} of ${state.round.count}`
        : "Leaderboard";
  const next =
    standings && state.round ? state.rounds[state.round.number] : undefined;

  return (
    <div className="flex h-dvh flex-col bg-quiz-dark text-white">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-quiz-line px-5 pt-5 pb-4">
        <div className="min-w-0">
          <div className="truncate text-lg font-bold">{state.quizTitle}</div>
          <div className="truncate text-sm text-quiz-muted">{me?.name}</div>
        </div>
        <div className="shrink-0 text-sm text-quiz-muted">{right}</div>
      </header>

      <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col">
        {mine && (
          <div className="mx-5 mt-5 flex items-center justify-between gap-4 rounded-[24px] bg-quiz-blue p-5">
            <div className="flex flex-col gap-1">
              <div className="text-[13px] font-bold uppercase tracking-[0.08em]">
                Your rank
              </div>
              <div className="flex items-baseline gap-1.5 leading-none">
                <span className="text-[64px] font-extrabold tracking-tighter">
                  {rank}
                </span>
                <span className="text-[28px] font-bold">
                  {ordinal(rank).slice(String(rank).length)}
                </span>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1.5 text-right">
              <div className="text-[28px] font-bold tabular-nums">
                {mine.score} {mine.score === 1 ? "point" : "points"}
              </div>
              <div className="text-[15px]">
                {rank === 1
                  ? "You're in the lead"
                  : gap > 0
                    ? `${gap} ${gap === 1 ? "point" : "points"} behind ${ordinal(rank - 1)}`
                    : `Level with ${ordinal(rank - 1)}`}
              </div>
            </div>
          </div>
        )}

        <ol className="mt-5 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-5 pb-2">
          {rows.map((r, i) => {
            const own = r.id === me?.id;
            return (
              <li
                key={r.id}
                className={`flex h-13 shrink-0 items-center gap-3.5 rounded-[14px] border px-4 ${
                  own
                    ? "border-transparent bg-quiz-blue"
                    : "border-quiz-line bg-quiz-panel"
                }`}
              >
                <div
                  className={`w-6 shrink-0 text-lg font-extrabold tabular-nums ${
                    own
                      ? "text-white"
                      : i < 3
                        ? "text-quiz-sky"
                        : "text-quiz-muted"
                  }`}
                >
                  {i + 1}
                </div>
                <div className="min-w-0 flex-1 truncate text-lg font-semibold">
                  {r.name}
                </div>
                <div className="shrink-0 text-[17px] font-bold tabular-nums">
                  {r.score}
                </div>
              </li>
            );
          })}
        </ol>

        {next && (
          <div className="flex h-16 shrink-0 items-center justify-center text-[15px] text-quiz-muted">
            Next round:{" "}
            <span className="ml-1.5 font-semibold text-white">{next}</span>
          </div>
        )}
      </div>
    </div>
  );
}
