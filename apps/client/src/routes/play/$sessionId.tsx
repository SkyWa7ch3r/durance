import { useEffect, useState, type ReactNode, type SubmitEvent } from "react";
import { DEFAULT_PARTICIPANT_TREE, type Widget } from "@quiz/db/customSchemas";
import { stacked } from "../../lib/layout";
import { AnswerGrid, LayoutView, MediaView } from "../../lib/quizView";
import { useSession } from "../../lib/useSession";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { api } from "../../lib/orpc";
import { ORPCError } from "@orpc/client";
import { useMinWidth } from "../../lib/useMinWidth";
import { NameEditor } from "../../lib/NameEditor";

const tokenKey = (sessionId: string) => `quiz:token:${sessionId}`;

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
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-2 p-6">
        <h1 className="text-2xl font-bold">{session.quizTitle}</h1>
        <p className="text-neutral-500">This quiz has finished.</p>
      </main>
    );
  }

  if (session.mode === "team") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-2 p-6">
        <h1 className="text-2xl font-bold">{session.quizTitle}</h1>
        <p className="text-neutral-500">Team sessions aren't supported yet.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">{session.quizTitle}</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          Your name
          <input
            className="rounded border px-3 py-3 text-lg"
            value={name}
            maxLength={40}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {error && <p className="text-red-600">{error}</p>}
        <button
          type="submit"
          className="rounded border px-3 py-3 text-lg"
          disabled={busy || !name.trim()}
        >
          Join
        </button>
      </form>
    </main>
  );
}

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

function Centered({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center p-6 text-center">
      {children}
    </main>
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
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const q = state?.question ?? null;

  // Adopt what the server holds for this player: on a new question, and after a reconnect
  const serverKey = `${q?.id}|${me?.optionIds.join(",")}|${me?.text ?? ""}`;
  useEffect(() => {
    setPicked(me?.optionIds ?? []);
    setTyped(me?.text ?? "");
    setError(null);
  }, [serverKey]);

  async function submit(body: { optionIds?: string[]; text?: string }) {
    setError(null);
    setSending(true);
    try {
      await api.participant.submitAnswer({ token, ...body });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSending(false);
    }
  }

  if (!state)
    return <Centered>{connected ? "Loading…" : "Connecting…"}</Centered>;

  if (state.phase === "lobby") {
    return (
      <Centered>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold">{state.quizTitle}</h1>
          <p>
            You're in as <strong>{me?.name}</strong>.
          </p>
          <NameEditor
            current={me?.name ?? ""}
            save={(name) => api.participant.rename({ token, name })}
          />
          <p className="text-neutral-500">
            Waiting for the host to start… ({state.playerCount} joined)
          </p>
        </div>
      </Centered>
    );
  }

  const showBoard =
    state.showLeaderboard ||
    state.phase === "standings" ||
    state.phase === "leaderboard" ||
    state.phase === "finished";
  if (showBoard && state.leaderboard) {
    const rank = state.leaderboard.findIndex((r) => r.id === me?.id) + 1;
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 p-6">
        <h1 className="text-2xl font-bold">
          {state.phase === "finished"
            ? "Final scores"
            : state.phase === "standings" && state.round
              ? `Standings after ${state.round.name}`
              : "Leaderboard"}
        </h1>
        {rank > 0 && (
          <p>
            You're {rank} of {state.leaderboard.length}
          </p>
        )}
        <ol className="flex flex-col gap-1">
          {state.leaderboard.map((r, i) => (
            <li
              key={r.id}
              className={`flex justify-between rounded border px-3 py-2 ${r.id === me?.id ? "border-2 font-bold" : ""}`}
            >
              <span>
                {i + 1}. {r.name}
              </span>
              <span>{r.score}</span>
            </li>
          ))}
        </ol>
      </main>
    );
  }
  if (state.phase === "category" && state.round) {
    const { name, number, count, questionCount } = state.round;
    return (
      <Centered>
        <div className="flex flex-col gap-2">
          {count > 1 && (
            <p className="text-neutral-500">
              Category {number} of {count}
            </p>
          )}
          <h1 className="text-3xl font-bold">{name}</h1>
          <p className="text-neutral-500">
            {questionCount} {questionCount === 1 ? "question" : "questions"}
          </p>
        </div>
      </Centered>
    );
  }
  if (!q) return <Centered>…</Centered>;

  const open = state.phase === "question";
  const layout = q.layout;
  const participant = layout?.participant ?? DEFAULT_PARTICIPANT_TREE;
  const tree = wide ? participant : stacked(participant);
  const columns = wide
    ? (layout?.participantColumns ?? 1)
    : (layout?.mobileColumns ?? 1);

  const saved =
    !!me?.answered &&
    (q.kind === "text"
      ? (me.text ?? "") === typed.trim()
      : sameSet(picked, me.optionIds));

  const needsSubmit = open && q.kind !== "single"; // single choice sends on tap
  const canSubmit =
    needsSubmit &&
    !sending &&
    !saved &&
    (q.kind === "text" ? typed.trim() !== "" : picked.length > 0);

  function pick(id: string) {
    if (!q) return;
    if (q.kind === "single") {
      setPicked([id]);
      submit({ optionIds: [id] });
    } else {
      setPicked((p) =>
        p.includes(id) ? p.filter((x) => x !== id) : [...p, id],
      );
    }
  }

  function renderWidget(widget: Widget) {
    if (!q) return null;
    switch (widget) {
      case "question":
        return <p className="text-xl font-semibold">{q.prompt}</p>;
      case "media":
        return <MediaView media={q.media} />;
      case "answers":
        if (q.kind === "text") {
          return (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e: SubmitEvent<HTMLFormElement>) => {
                e.preventDefault();
                if (canSubmit) submit({ text: typed });
              }}
            >
              <input
                className="rounded border px-3 py-3 text-lg"
                value={typed}
                disabled={!open}
                maxLength={200}
                onChange={(e) => setTyped(e.target.value)}
              />
              {state?.reveal && (
                <p className="text-sm">
                  Accepted: {state.reveal.acceptedAnswers.join(" · ")}
                </p>
              )}
            </form>
          );
        }
        return (
          <div className="flex h-full flex-col gap-2">
            <div className="min-h-0 flex-1">
              <AnswerGrid
                options={q.options}
                columns={columns}
                selectedIds={picked}
                correctIds={state?.reveal?.correctOptionIds}
                onPick={open ? pick : undefined}
              />
            </div>
          </div>
        );
    }
  }

  const timer = secondsLeft !== null ? `${secondsLeft}s · ` : "";
  const score = me?.score != null ? ` · Score ${me.score}` : "";
  let status: string;
  switch (state.phase) {
    case "preview":
      status = "Get ready…";
      break;
    case "question":
      status = `${timer}${saved ? "Answer saved ✓" : "Not answered yet"}`;
      break;
    case "locked":
      status = me?.answered
        ? "Answers closed · yours is in"
        : "Answers closed · you didn't answer";
      break;
    default: // reveal
      status =
        (me?.correct
          ? `Correct! +${q.points}`
          : me?.answered
            ? "Not this time"
            : "No answer") + score;
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex shrink-0 justify-between border-b px-4 py-2 text-sm">
        <span>
          {me?.name}
          {!connected && " · reconnecting…"}
        </span>
        <span>
          {state.round && `${state.round.name} · `}
          {(state.questionIndex ?? 0) + 1} / {state.questionCount}
        </span>
      </header>
      <div className="min-h-0 flex-1">
        <LayoutView node={tree} renderWidget={renderWidget} />
      </div>
      <footer className="shrink-0 border-t px-4 py-3 text-center">
        {error && <p className="text-red-600">{error}</p>}
        {needsSubmit && (
          <button
            type="button"
            className="mb-2 w-full rounded border px-3 py-3 text-lg"
            disabled={!canSubmit}
            onClick={() =>
              submit(
                q.kind === "text" ? { text: typed } : { optionIds: picked },
              )
            }
          >
            {saved ? "Saved ✓" : "Submit answer"}
          </button>
        )}
        <p className="font-semibold">{status}</p>
      </footer>
    </div>
  );
}
