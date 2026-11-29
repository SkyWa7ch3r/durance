import type { SessionPhase } from "@durance/db/zod";

export type Playback = {
  status: "playing" | "paused";
  rev: number; // goes up on every media command, so "play" after the clip ended is still a change
  restarts: number; // goes up on every restart
};

type Entry = {
  questionId: string;
  status: Playback["status"];
  rev: number;
  restarts: number;
};

const entries = new Map<string, Entry>();

// Counters never go backwards for a session, so a client can compare them with what it last saw.
export function playbackOf(
  sessionId: string,
  questionId: string | null,
  phase: SessionPhase,
): Playback {
  const e = entries.get(sessionId);
  const playable = phase === "preview" || phase === "question";
  const status =
    e && e.questionId === questionId && playable ? e.status : "paused";
  return { status, rev: e?.rev ?? 0, restarts: e?.restarts ?? 0 };
}

export function applyMedia(
  sessionId: string,
  questionId: string,
  command: "mediaPlay" | "mediaPause" | "mediaRestart",
) {
  const e = entries.get(sessionId);
  entries.set(sessionId, {
    questionId,
    status: command === "mediaPause" ? "paused" : "playing",
    rev: (e?.rev ?? 0) + 1,
    restarts: (e?.restarts ?? 0) + (command === "mediaRestart" ? 1 : 0),
  });
}

export const forget = (sessionId: string) => entries.delete(sessionId);
