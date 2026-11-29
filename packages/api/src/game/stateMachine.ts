import type { SessionPhase } from "@durance/db/zod";

export const COMMANDS = [
  "start",
  "startCategory",
  "startTimer",
  "lock",
  "timerExpired", // sent by the server's own timer, never by a client
  "reveal",
  "next",
  "skip",
  "finish",
  "grade",
  "adjustScore",
  "toggleLeaderboard",
  "mediaPlay",
  "mediaPause",
  "mediaRestart",
  "openReview",
  "closeReview",
] as const;

export type Command = (typeof COMMANDS)[number];

// Where the quiz goes next depends on its categories, so the service works that out
// (see rounds.ts) and hands it over. The state machine only decides what's allowed.
export interface TransitionContext {
  /** What `start` leads to: the first category's title card, or straight to the question. */
  entry: "category" | "preview";
  /** Where `next` and `skip` lead once a question is finished. */
  after: "preview" | "category" | "standings" | "leaderboard";
  /** Where `next` leads from the standings: the next category's title card. */
  afterStandings: "category" | "preview";
}

export type TransitionResult =
  | { ok: true; phase: SessionPhase }
  | { ok: false; reason: string };

// Valid in every phase, never changes it.
const ANY_PHASE: readonly Command[] = ["adjustScore", "toggleLeaderboard"];

// Valid only in certain phases, never changes them.
const OVERLAYS: Partial<Record<SessionPhase, readonly Command[]>> = {
  preview: [
    "mediaPlay",
    "mediaPause",
    "mediaRestart",
    "openReview",
    "closeReview",
  ],
  question: ["mediaPlay", "mediaPause", "mediaRestart", "grade"],
  locked: ["grade"],
  reveal: ["openReview", "closeReview"],
  leaderboard: ["openReview", "closeReview"],
};

// Moves the session to a different phase.
function phaseChange(
  phase: SessionPhase,
  command: Command,
  ctx: TransitionContext,
): SessionPhase | null {
  switch (phase) {
    case "lobby":
      return command === "start" ? ctx.entry : null;
    case "category":
      return command === "startCategory" ? "preview" : null;
    case "preview":
      if (command === "startTimer") return "question";
      if (command === "skip") return ctx.after;
      return null;
    case "question":
      return command === "lock" || command === "timerExpired" ? "locked" : null;
    case "locked":
      return command === "reveal" ? "reveal" : null;
    case "reveal":
      return command === "next" ? ctx.after : null;
    case "standings":
      return command === "next" ? ctx.afterStandings : null;
    case "leaderboard":
      return command === "finish" ? "finished" : null;
    case "finished":
      return null;
  }
}

export function transition(
  phase: SessionPhase,
  command: Command,
  ctx: TransitionContext,
): TransitionResult {
  const next = phaseChange(phase, command, ctx);
  if (next) return { ok: true, phase: next };

  if (ANY_PHASE.includes(command) || OVERLAYS[phase]?.includes(command)) {
    return { ok: true, phase };
  }

  return {
    ok: false,
    reason: `"${command}" is not allowed in phase "${phase}"`,
  };
}

/**
 * The commands a host may send right now. The server includes this in the
 * host's state, so the host panel enables buttons from the server's answer
 * instead of re-implementing the rules.
 */
export function allowedCommands(
  phase: SessionPhase,
  ctx: TransitionContext,
): Command[] {
  return COMMANDS.filter(
    (c) => c !== "timerExpired" && transition(phase, c, ctx).ok,
  );
}
