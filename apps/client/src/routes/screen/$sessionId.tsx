import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import type { SessionState } from "@quiz/api";
import { DEFAULT_PARTICIPANT_TREE, type Widget } from "@quiz/db/customSchemas";
import { presets } from "../../lib/layout";
import { AnswerGrid, LayoutView } from "../../lib/quizView";
import { MediaPlayer, unlockAudio } from "../../lib/MediaPlayer";
import { useSession } from "../../lib/useSession";

export const Route = createFileRoute("/screen/$sessionId")({
  component: Screen,
});

const Message = ({ children }: { children: ReactNode }) => (
  <main className="grid min-h-dvh place-items-center p-8 text-3xl text-neutral-500">
    {children}
  </main>
);

function Leaderboard({
  rows,
}: {
  rows: NonNullable<SessionState["leaderboard"]>;
}) {
  return (
    <ol className="flex w-full max-w-3xl flex-col gap-2 text-3xl">
      {rows.slice(0, 10).map((r, i) => (
        <li
          key={r.id}
          className="flex justify-between rounded border px-4 py-2"
        >
          <span>
            {i + 1}. {r.name}
          </span>
          <span className="font-semibold">{r.score}</span>
        </li>
      ))}
    </ol>
  );
}

function Screen() {
  const [soundOn, setSoundOn] = useState(
    () => navigator.userActivation?.hasBeenActive ?? false,
  );

  useEffect(() => {
    if (soundOn) return;
    const unlock = () => {
      unlockAudio();
      setSoundOn(true);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [soundOn]);

  return (
    <>
      <ScreenContent />
      {!soundOn && (
        <div className="pointer-events-none fixed inset-x-0 top-0 bg-yellow-100 px-4 py-2 text-center text-lg">
          Click anywhere once to enable sound
        </div>
      )}
    </>
  );
}

function ScreenContent() {
  const { sessionId } = Route.useParams();
  const { state, connected, secondsLeft } = useSession(sessionId, "screen");

  if (!state)
    return <Message>{connected ? "Loading…" : "Connecting…"}</Message>;

  if (state.phase === "lobby") {
    const joinUrl = `${window.location.origin}/play/${sessionId}`;
    return (
      <main className="grid min-h-dvh place-items-center p-8">
        <div className="flex flex-col items-center gap-6 text-center">
          <h1 className="text-5xl font-bold">{state.quizTitle}</h1>
          <div className="bg-white p-4">
            <QRCodeSVG value={joinUrl} size={320} />
          </div>
          <p className="break-all text-xl">{joinUrl}</p>
          <p className="text-3xl">
            {state.playerCount} {state.playerCount === 1 ? "player" : "players"}{" "}
            joined
          </p>
        </div>
      </main>
    );
  }

  const showBoard =
    state.showLeaderboard ||
    state.phase === "standings" ||
    state.phase === "leaderboard" ||
    state.phase === "finished";
  if (showBoard && state.leaderboard) {
    const heading =
      state.phase === "finished"
        ? "Final scores"
        : state.phase === "standings" && state.round
          ? `Standings after ${state.round.name}`
          : "Leaderboard";
    return (
      <main className="grid min-h-dvh place-items-center p-8">
        <div className="flex w-full flex-col items-center gap-6">
          <h1 className="text-5xl font-bold">{heading}</h1>
          <Leaderboard rows={state.leaderboard} />
        </div>
      </main>
    );
  }
  if (state.phase === "category" && state.round) {
    const { name, number, count, questionCount } = state.round;
    return (
      <main className="grid min-h-dvh place-items-center p-8">
        <div className="flex flex-col items-center gap-4 text-center">
          {count > 1 && (
            <p className="text-3xl text-neutral-500">
              Category {number} of {count}
            </p>
          )}
          <h1 className="text-7xl font-bold">{name}</h1>
          <p className="text-3xl text-neutral-500">
            {questionCount} {questionCount === 1 ? "question" : "questions"}
          </p>
        </div>
      </main>
    );
  }
  const q = state.question;
  if (!q) return <Message>…</Message>;

  const hasMedia = !!q.media;
  const tree = hasMedia
    ? (q.layout?.projector ?? presets["Default"])
    : (q.layout?.participant ?? DEFAULT_PARTICIPANT_TREE);
  const columns = hasMedia
    ? (q.layout?.projectorColumns ?? 1)
    : (q.layout?.participantColumns ?? 1);
  const { playback } = state;

  function renderWidget(widget: Widget) {
    if (!q) return null;
    switch (widget) {
      case "question":
        return <p className="text-3xl font-semibold">{q.prompt}</p>;
      case "media":
        return <MediaPlayer media={q.media} playback={playback} />;
      case "answers":
        if (q.kind === "text") {
          return state?.reveal ? (
            <p className="text-3xl">
              {state.reveal.acceptedAnswers.join(" · ")}
            </p>
          ) : (
            <p className="text-3xl text-neutral-500">
              Type your answer on your phone
            </p>
          );
        }
        return (
          <AnswerGrid
            options={q.options}
            columns={columns}
            correctIds={state?.reveal?.correctOptionIds}
          />
        );
    }
  }

  const status =
    state.phase === "question" && secondsLeft !== null
      ? `${secondsLeft}s`
      : state.phase === "preview"
        ? "Get ready"
        : state.phase === "locked"
          ? "Answers closed"
          : "";

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="shrink-0 border-b px-6 py-3 text-xl font-semibold">
        {state.quizTitle}
        {state.round && (
          <span className="font-normal text-neutral-500">
            {" "}
            · {state.round.name}
          </span>
        )}
      </header>
      <div className="min-h-0 flex-1">
        <LayoutView node={tree} renderWidget={renderWidget} />
      </div>
      <footer className="flex shrink-0 justify-between border-t px-6 py-3 text-xl">
        <span>
          Question {(state.questionIndex ?? 0) + 1} of {state.questionCount}
        </span>
        <span className="font-semibold">{status}</span>
        <span>{state.playerCount} players</span>
      </footer>
    </div>
  );
}
