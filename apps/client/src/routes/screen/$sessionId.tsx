import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import type { PublicQuestion, SessionState } from "@durance/api";
import {
  DEFAULT_PARTICIPANT_TREE,
  type Widget,
} from "@durance/db/customSchemas";
import { CategoryIcon } from "../../lib/CategoryIcon";
import { FitText } from "../../lib/FitText";
import { presets } from "../../lib/layout";
import { AnswerGrid, isTrueFalse, LayoutView } from "../../lib/quizView";
import { MediaPlayer } from "../../lib/MediaPlayer";
import { useSession } from "../../lib/useSession";

export const Route = createFileRoute("/screen/$sessionId")({
  component: Screen,
});

const EVENT_LABEL = "Durance Quiz";

// The design is drawn at 1920 × 1080. The stage keeps that size and scales to fit the window,
// so every pixel value below is the design's, at any resolution.
const STAGE_WIDTH = 1920;
const STAGE_HEIGHT = 1080;
const fit = () =>
  Math.min(window.innerWidth / STAGE_WIDTH, window.innerHeight / STAGE_HEIGHT);

function Stage({ children }: { children: ReactNode }) {
  const [scale, setScale] = useState(fit);
  useEffect(() => {
    const onResize = () => setScale(fit());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <div className="relative h-dvh w-dvw overflow-hidden bg-quiz-dark">
      <div
        className="absolute top-1/2 left-1/2 overflow-hidden bg-quiz-dark text-white"
        style={{
          width: STAGE_WIDTH,
          height: STAGE_HEIGHT,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

// Browsers only allow sound after someone has clicked the page once
function SoundBanner() {
  const [active, setActive] = useState(
    () => navigator.userActivation?.hasBeenActive ?? false,
  );
  useEffect(() => {
    if (active) return;
    const on = () => setActive(true);
    window.addEventListener("pointerdown", on, { once: true });
    window.addEventListener("keydown", on, { once: true });
    return () => {
      window.removeEventListener("pointerdown", on);
      window.removeEventListener("keydown", on);
    };
  }, [active]);

  if (active) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-10 bg-quiz-sky px-4 py-2 text-center text-lg font-semibold text-quiz-dark">
      Click anywhere once to enable sound
    </div>
  );
}

function Screen() {
  const { sessionId } = Route.useParams();
  const { state, connected, secondsLeft } = useSession(sessionId, "screen");

  return (
    <>
      <Stage>
        {state ? (
          <Screens
            state={state}
            sessionId={sessionId}
            secondsLeft={secondsLeft}
          />
        ) : (
          <div className="grid h-full place-items-center text-5xl text-quiz-muted">
            {connected ? "Loading…" : "Connecting…"}
          </div>
        )}
      </Stage>
      <SoundBanner />
    </>
  );
}

function Screens({
  state,
  sessionId,
  secondsLeft,
}: {
  state: SessionState;
  sessionId: string;
  secondsLeft: number | null;
}) {
  if (state.phase === "lobby")
    return <Lobby state={state} sessionId={sessionId} />;

  const showBoard =
    state.showLeaderboard ||
    state.phase === "standings" ||
    state.phase === "leaderboard" ||
    state.phase === "finished";
  if (showBoard && state.leaderboard) return <Board state={state} />;

  if (state.phase === "category" && state.round)
    return <CategoryCard state={state} />;

  if (state.question)
    return (
      <QuestionScreen
        state={state}
        q={state.question}
        secondsLeft={secondsLeft}
      />
    );

  return (
    <div className="grid h-full place-items-center text-5xl text-quiz-muted">
      …
    </div>
  );
}

// ---------- shared pieces ----------

function Header({
  title,
  pill,
  right,
}: {
  title: string;
  pill?: string | null;
  right?: ReactNode;
}) {
  return (
    <header className="flex h-32 shrink-0 items-center justify-between border-b border-quiz-line px-16">
      <div className="flex items-center gap-7">
        <div className="text-4xl font-bold tracking-tight">{title}</div>
        {pill && (
          <div className="flex h-11 items-center rounded-full bg-quiz-blue px-[22px] text-[22px] font-semibold uppercase tracking-[0.04em]">
            {pill}
          </div>
        )}
      </div>
      <div className="flex items-center gap-10">{right}</div>
    </header>
  );
}

function Footer({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <footer className="flex h-26 shrink-0 items-center justify-between border-t border-quiz-line px-16 text-[26px]">
      <div>{left}</div>
      <div>{right}</div>
    </footer>
  );
}

function Ring({ seconds, total }: { seconds: number; total: number }) {
  const circumference = 2 * Math.PI * 38;
  const fraction = total > 0 ? Math.min(1, seconds / total) : 0;
  return (
    <div className="relative size-22">
      <svg
        viewBox="0 0 88 88"
        className="-rotate-90"
        role="img"
        aria-label={`${seconds} seconds remaining`}
      >
        <circle
          cx="44"
          cy="44"
          r="38"
          fill="none"
          strokeWidth="8"
          className="stroke-white/16"
        />
        <circle
          cx="44"
          cy="44"
          r="38"
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          className="stroke-quiz-sky transition-[stroke-dashoffset] duration-1000 ease-linear"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-[34px] font-bold">
        {seconds}
      </div>
    </div>
  );
}

// `current` is 0-based. With `done`, the current round is counted as finished.
function RoundBar({
  rounds,
  current,
  done,
}: {
  rounds: string[];
  current: number;
  done?: boolean;
}) {
  const label = done
    ? `Round ${current + 1} of ${rounds.length} complete`
    : `Round ${current + 1} of ${rounds.length}`;
  return (
    <div className="flex items-center gap-10" aria-label={label}>
      <span className="font-medium text-quiz-muted">{label}</span>
      <div className="flex items-center gap-2.5">
        {rounds.map((name, i) => (
          <div
            key={`${i}-${name}`}
            className={`h-3 rounded-md ${rounds.length > 8 ? "w-12" : "w-24"} ${
              i < current || (done && i === current)
                ? "bg-quiz-sky"
                : i === current
                  ? "bg-white"
                  : "bg-white/18"
            }`}
          />
        ))}
      </div>
      {!done && <span className="font-semibold">{rounds[current]}</span>}
    </div>
  );
}

function Progress({
  label,
  value,
  total,
}: {
  label: string;
  value: number;
  total: number;
}) {
  return (
    <div className="flex items-center gap-6">
      <span className="text-quiz-muted">{label}</span>
      <div className="h-3 w-90 rounded-md bg-white/16">
        <div
          className="h-3 rounded-md bg-quiz-sky transition-[width] duration-500"
          style={{
            width: `${total > 0 ? Math.min(100, (value / total) * 100) : 0}%`,
          }}
        />
      </div>
    </div>
  );
}

// ---------- lobby ----------

function Lobby({
  state,
  sessionId,
}: {
  state: SessionState;
  sessionId: string;
}) {
  const joinUrl = `${window.location.origin}/play/${sessionId}`;
  const shown = state.players.slice(0, 14);
  const more = state.playerCount - shown.length;

  return (
    <div className="flex h-full flex-col px-16 py-14">
      <div className="flex flex-1 items-center justify-between gap-16">
        <div className="flex min-w-0 flex-col gap-8">
          <div className="text-[28px] font-semibold uppercase tracking-[0.08em] text-quiz-sky">
            {EVENT_LABEL}
          </div>
          <h1 className="text-[112px] font-bold leading-none tracking-tight">
            {state.quizTitle}
          </h1>
          <div className="flex flex-col gap-2">
            <div className="text-[30px] text-quiz-muted">
              Scan the code, or go to
            </div>
            <div className="break-all text-[38px] font-semibold">{joinUrl}</div>
          </div>
        </div>
        <div className="shrink-0 rounded-panel bg-white p-8">
          <QRCodeSVG
            value={joinUrl}
            size={420}
            bgColor="#ffffff"
            fgColor="#282425"
          />
        </div>
      </div>

      <div className="flex flex-col gap-5 border-t border-quiz-line pt-8">
        <div className="text-[34px] font-semibold">
          {state.playerCount} {state.playerCount === 1 ? "player" : "players"}{" "}
          in
        </div>
        <div className="flex flex-wrap gap-3">
          {shown.map((name, i) => (
            <div
              key={`${i}-${name}`}
              className="rounded-full bg-white/10 px-6 py-3 text-[28px] font-medium"
            >
              {name}
            </div>
          ))}
          {more > 0 && (
            <div className="rounded-full px-6 py-3 text-[28px] font-medium text-quiz-muted">
              + {more} more
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- round title card ----------

const MEDIA_LABELS = {
  audio: "Audio",
  video: "Video",
  youtube: "Video",
  image: "Images",
} as const;

function CategoryCard({ state }: { state: SessionState }) {
  const round = state.round!;
  const media = [...new Set(round.media.map((m) => MEDIA_LABELS[m]))];
  const chips = [
    `${round.questionCount} ${round.questionCount === 1 ? "question" : "questions"}`,
    media.length > 0 ? media.join(" and ") : null,
    round.seconds ? `${round.seconds} seconds each` : null,
  ].filter(Boolean);

  return (
    <div className="flex h-full flex-col">
      <Header
        title={state.quizTitle}
        right={
          round.count > 1 && (
            <div className="text-[28px] font-medium text-quiz-muted">
              Round {round.number} of {round.count}
            </div>
          )
        }
      />
      <div className="flex flex-1 items-center justify-between gap-16 px-16">
        <div className="flex min-w-0 flex-col gap-8">
          <div className="text-[28px] font-semibold uppercase tracking-[0.08em] text-quiz-sky">
            Round {round.number}
          </div>
          <h1 className="text-[120px] font-bold leading-none tracking-tight">
            {round.name}
          </h1>
          {round.description && (
            <p className="max-w-[1100px] text-[34px] leading-snug text-quiz-muted">
              {round.description}
            </p>
          )}
          <div className="flex flex-wrap gap-4">
            {chips.map((chip) => (
              <div
                key={chip}
                className="rounded-full border border-quiz-line px-6 py-3 text-[26px]"
              >
                {chip}
              </div>
            ))}
          </div>
        </div>
        {round.icon ? (
          <div
            aria-hidden="true"
            className="grid size-80 shrink-0 place-items-center rounded-panel bg-quiz-blue"
          >
            <CategoryIcon
              name={round.icon}
              className="size-48 text-white"
              strokeWidth={1.5}
            />
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="flex h-80 shrink-0 items-end gap-3"
          >
            {[60, 130, 220, 150, 300, 190, 260, 110, 70].map((h, i) => (
              <div
                key={i}
                className="w-8 rounded-full bg-quiz-sky/60"
                style={{ height: h }}
              />
            ))}
          </div>
        )}
      </div>
      {state.rounds.length > 1 && (
        <div className="flex gap-6 px-16 pb-12">
          {state.rounds.map((name, i) => (
            <div key={`${i}-${name}`} className="flex flex-1 flex-col gap-3">
              <div
                className={`h-3 rounded-md ${
                  i < round.number - 1
                    ? "bg-quiz-sky"
                    : i === round.number - 1
                      ? "bg-white"
                      : "bg-white/18"
                }`}
              />
              <div
                className={`text-[22px] ${i === round.number - 1 ? "font-semibold text-white" : "text-quiz-muted"}`}
              >
                {name}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- leaderboard, standings and final scores ----------

function useGrown() {
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return grown;
}

function Board({ state }: { state: SessionState }) {
  const grown = useGrown();
  const rows = state.leaderboard ?? [];
  const top = Math.max(1, rows[0]?.score ?? 0);
  const standings = state.phase === "standings" && !!state.round;
  const final = state.phase === "finished";

  const podium = [
    { row: rows[1], rank: 2, height: 330, tone: "bg-quiz-blue text-white" },
    { row: rows[0], rank: 1, height: 440, tone: "bg-white text-quiz-dark" },
    { row: rows[2], rank: 3, height: 260, tone: "bg-quiz-blue text-white" },
  ];

  return (
    <div className="flex h-full flex-col">
      <Header
        title={state.quizTitle}
        pill={final ? "Final scores" : standings ? "Standings" : "Leaderboard"}
        right={
          standings && state.round ? (
            <div className="text-[28px] font-medium text-quiz-muted">
              After round {state.round.number} of {state.round.count}
            </div>
          ) : null
        }
      />

      <div className="flex min-h-0 flex-1 flex-col justify-between px-16 py-10">
        <div className="flex items-end justify-center gap-6">
          {podium.map(({ row, rank, height, tone }) =>
            row ? (
              <div
                key={rank}
                className={`flex w-105 flex-col items-center justify-between rounded-t-tile px-6 py-8 text-center transition-[height] duration-700 ${tone}`}
                style={{ height: grown ? height : 0, overflow: "hidden" }}
              >
                <div className="min-w-0">
                  <div className="truncate text-[40px] font-bold">
                    {row.name}
                  </div>
                  <div className="text-[30px] opacity-80">
                    {row.score} points
                  </div>
                </div>
                <div className="text-[96px] font-bold leading-none opacity-30">
                  {rank}
                </div>
              </div>
            ) : (
              <div key={rank} className="w-105" />
            ),
          )}
        </div>

        <ol className="mt-8 flex flex-col gap-4">
          {rows.slice(3, 10).map((r, i) => (
            <li
              key={r.id}
              className="grid grid-cols-[72px_280px_1fr_150px] items-center gap-8 text-[30px]"
            >
              <span className="font-bold text-quiz-muted">{i + 4}</span>
              <span className="truncate font-semibold">{r.name}</span>
              <div className="h-4 rounded-md bg-white/16">
                <div
                  className="h-4 rounded-md bg-quiz-sky transition-[width] duration-700"
                  style={{ width: grown ? `${(r.score / top) * 100}%` : "0%" }}
                />
              </div>
              <span className="text-right font-semibold tabular-nums">
                {r.score} pts
              </span>
            </li>
          ))}
        </ol>
      </div>

      {standings && state.round && state.rounds.length > 1 && (
        <Footer
          left={
            <RoundBar
              rounds={state.rounds}
              current={state.round.number - 1}
              done
            />
          }
          right={
            state.rounds[state.round.number] && (
              <span className="text-quiz-muted">
                Next:{" "}
                <span className="font-semibold text-white">
                  {state.rounds[state.round.number]}
                </span>
              </span>
            )
          }
        />
      )}
    </div>
  );
}

// ---------- the question ----------

function QuestionScreen({
  state,
  q,
  secondsLeft,
}: {
  state: SessionState;
  q: PublicQuestion;
  secondsLeft: number | null;
}) {
  const hasMedia = !!q.media;
  const defaultProjector = Object.values(presets)[0]; // any preset works as the fallback
  const tree = hasMedia
    ? (q.layout?.projector ?? defaultProjector)
    : (q.layout?.participant ?? DEFAULT_PARTICIPANT_TREE);
  const columns = hasMedia
    ? (q.layout?.projectorColumns ?? 1)
    : (q.layout?.participantColumns ?? 1);

  const revealing = state.phase === "reveal";
  const number = (state.questionIndex ?? 0) + 1;
  const trueFalse = isTrueFalse(q.options);

  const eyebrow =
    q.kind === "text"
      ? "Type your answer"
      : trueFalse
        ? "True or false"
        : `Question ${number}`;
  const hint = revealing
    ? null
    : q.kind === "multiple"
      ? "Pick every answer that applies on your device."
      : q.kind === "single"
        ? trueFalse
          ? "Choose True or False on your device."
          : "Pick one answer on your device."
        : null;

  const ringSeconds =
    state.phase === "preview"
      ? q.timeLimit
      : state.phase === "question"
        ? (secondsLeft ?? q.timeLimit)
        : 0;

  function renderWidget(widget: Widget) {
    switch (widget) {
      case "question":
        return (
          <div className="flex h-full min-h-0 flex-col gap-4">
            <div className="shrink-0 text-2xl font-semibold uppercase tracking-[0.08em] text-quiz-sky">
              {eyebrow}
            </div>
            <div className="min-h-0 flex-1">
              <FitText
                text={q.prompt}
                max={60}
                min={24}
                className="font-semibold leading-[1.1] tracking-tight"
              />
            </div>
            {hint && (
              <div className="shrink-0 text-[26px] text-quiz-muted">{hint}</div>
            )}
          </div>
        );
      case "media":
        return <MediaPlayer media={q.media} playback={state.playback} />;
      case "answers":
        if (q.kind === "text") {
          return state.reveal ? (
            <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
              <div className="shrink-0 text-2xl font-semibold uppercase tracking-[0.08em] text-quiz-sky">
                Accepted answers
              </div>
              {state.reveal.acceptedAnswers.slice(0, 4).map((a) => (
                <div
                  key={a}
                  className="flex max-h-28 min-h-0 flex-1 items-center rounded-tile bg-quiz-sky px-8 text-[36px] font-semibold text-quiz-dark"
                >
                  <span className="truncate">{a}</span>
                </div>
              ))}
              {state.reveal.acceptedAnswers.length > 4 && (
                <div className="shrink-0 text-2xl text-quiz-muted">
                  + {state.reveal.acceptedAnswers.length - 4} more
                </div>
              )}
            </div>
          ) : (
            <ol className="flex h-full flex-col justify-center gap-5 text-[30px]">
              {[
                "Type your answer on your device",
                "Press Submit before the timer ends",
              ].map((text, i) => (
                <li
                  key={text}
                  className="flex items-center gap-6 rounded-tile border border-quiz-line bg-quiz-panel px-8 py-6"
                >
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-quiz-blue font-bold">
                    {i + 1}
                  </span>
                  {text}
                </li>
              ))}
            </ol>
          );
        }
        return (
          <AnswerGrid
            options={q.options}
            columns={columns}
            correctIds={state.reveal?.correctOptionIds}
            counts={revealing ? state.reveal?.counts : undefined}
          />
        );
    }
  }

  return (
    <div className="flex h-full flex-col">
      <Header
        title={state.quizTitle}
        pill={state.round?.name}
        right={
          <>
            <div className="text-[28px] font-medium text-quiz-muted">
              Question {number} of {state.questionCount}
            </div>
            {revealing ? (
              <div className="rounded-full border border-quiz-line px-6 py-2 text-[26px] font-semibold uppercase tracking-[0.08em] text-quiz-sky">
                Answer
              </div>
            ) : (
              <Ring seconds={ringSeconds} total={q.timeLimit} />
            )}
          </>
        }
      />

      <div className="min-h-0 flex-1 px-16 py-10">
        <LayoutView node={tree} renderWidget={renderWidget} bare gap="gap-10" />
      </div>

      {revealing && state.reveal?.explanation && (
        <div className="mx-16 mb-5 flex shrink-0 items-baseline gap-5 rounded-card border border-quiz-line bg-quiz-panel px-8 py-4">
          <span className="shrink-0 text-lg font-bold tracking-[0.08em] text-quiz-sky uppercase">
            Why
          </span>
          <p className="line-clamp-3 text-[26px] leading-snug">
            {state.reveal.explanation}
          </p>
        </div>
      )}

      <Footer
        left={
          state.rounds.length > 0 && state.round ? (
            <RoundBar rounds={state.rounds} current={state.round.number - 1} />
          ) : null
        }
        right={
          revealing ? (
            <Progress
              label={`${state.reveal?.correctCount ?? 0} of ${state.playerCount} players got it right`}
              value={state.reveal?.correctCount ?? 0}
              total={state.playerCount}
            />
          ) : state.phase === "question" || state.phase === "locked" ? (
            <Progress
              label={`${state.answered} of ${state.playerCount} players answered`}
              value={state.answered}
              total={state.playerCount}
            />
          ) : null
        }
      />
    </div>
  );
}
