import { ORPCError } from "@orpc/server";
import type { prisma } from "@durance/db";
import type { SessionPhase } from "@durance/db/zod";
import { emitChanged } from "./events";
import { gradeQuestion, normalise } from "./grading";
import { applyMedia, forget } from "./playback";
import { serialised } from "./queue";
import { afterQuestion, entryTo } from "./rounds";
import {
  allowedCommands,
  transition,
  type Command,
  type TransitionContext,
} from "./stateMachine";
import { cancel, scheduleAt } from "./timers";

type Db = typeof prisma;

export type QuestionRef = {
  id: string;
  timeLimit: number;
  categoryId: string | null;
};

type SessionState = {
  phase: SessionPhase;
  currentQuestionId: string | null;
  showLeaderboard: boolean;
};

export type SessionPatch = {
  phase: SessionPhase;
  currentQuestionId?: string;
  closesAt?: Date | null;
  startedAt?: Date;
  endedAt?: Date;
  showLeaderboard?: boolean;
};

const indexOf = (questions: QuestionRef[], id: string | null) =>
  questions.findIndex((q) => q.id === id);

// Works out where the quiz can go from here, for the state machine.
function contextFor(
  questions: QuestionRef[],
  currentId: string | null,
): TransitionContext {
  const index = indexOf(questions, currentId);
  return {
    entry: entryTo(questions, 0),
    after: index === -1 ? "preview" : afterQuestion(questions, index),
    afterStandings: index === -1 ? "preview" : entryTo(questions, index + 1),
  };
}

export function allowedFor(session: SessionState, questions: QuestionRef[]) {
  return allowedCommands(
    session.phase,
    contextFor(questions, session.currentQuestionId),
  );
}

export function plan(
  session: SessionState,
  questions: QuestionRef[],
  command: Command,
  now: Date,
): { ok: true; patch: SessionPatch } | { ok: false; reason: string } {
  if (questions.length === 0)
    return { ok: false, reason: "This quiz has no questions" };

  const index = indexOf(questions, session.currentQuestionId);

  const result = transition(
    session.phase,
    command,
    contextFor(questions, session.currentQuestionId),
  );
  if (!result.ok) return result;

  const patch: SessionPatch = { phase: result.phase };

  switch (command) {
    case "start":
      patch.currentQuestionId = questions[0].id;
      patch.startedAt = now;
      break;
    case "startTimer": {
      if (index === -1) return { ok: false, reason: "No current question" };
      patch.closesAt = new Date(
        now.getTime() + questions[index].timeLimit * 1000,
      );
      break;
    }
    case "lock":
    case "timerExpired":
      patch.closesAt = null;
      break;
    case "next":
    case "skip":
      // The pointer moves on, except when the quiz pauses on the standings or ends
      if (
        (result.phase === "preview" || result.phase === "category") &&
        index !== -1
      ) {
        patch.currentQuestionId = questions[index + 1]?.id;
      }
      break;
    case "finish":
      patch.endedAt = now;
      break;
    case "toggleLeaderboard":
      patch.showLeaderboard = !session.showLeaderboard;
      break;
  }

  return { ok: true, patch };
}

function armTimer(db: Db, sessionId: string, closesAt: Date) {
  scheduleAt(sessionId, closesAt, () => {
    runCommand(db, sessionId, "timerExpired").catch(() => {
      // already locked by the host, or the session is gone: nothing to do
    });
  });
}

export function runCommand(db: Db, sessionId: string, command: Command) {
  return serialised(sessionId, async () => {
    const session = await db.session.findUnique({ where: { id: sessionId } });
    if (!session) throw new ORPCError("NOT_FOUND");

    const questions = await db.question.findMany({
      where: { quizId: session.quizId },
      orderBy: { position: "asc" },
      select: { id: true, timeLimit: true, categoryId: true },
    });

    // Media commands change what the projector plays, not anything stored
    if (
      command === "mediaPlay" ||
      command === "mediaPause" ||
      command === "mediaRestart"
    ) {
      const allowed = transition(
        session.phase,
        command,
        contextFor(questions, session.currentQuestionId),
      );
      if (!allowed.ok)
        throw new ORPCError("CONFLICT", { message: allowed.reason });
      if (!session.currentQuestionId) {
        throw new ORPCError("CONFLICT", { message: "No current question" });
      }

      applyMedia(sessionId, session.currentQuestionId, command);
      emitChanged(sessionId);
      return { session, allowed: allowedFor(session, questions) };
    }

    const planned = plan(session, questions, command, new Date());
    if (!planned.ok)
      throw new ORPCError("CONFLICT", { message: planned.reason });

    const grading = command === "lock" || command === "timerExpired";
    const updated = await db.$transaction(async (tx) => {
      const next = await tx.session.update({
        where: { id: sessionId },
        data: planned.patch,
      });
      if (grading && next.currentQuestionId)
        await gradeQuestion(tx, next.currentQuestionId);
      return next;
    });

    if (command === "startTimer" && updated.closesAt)
      armTimer(db, sessionId, updated.closesAt);
    else if (command === "lock" || command === "timerExpired")
      cancel(sessionId);
    if (command === "finish") forget(sessionId);

    emitChanged(sessionId);
    return { session: updated, allowed: allowedFor(updated, questions) };
  });
}

// Call once on boot: re-arms the timer of every question that was open when the server stopped.
export async function resumeTimers(db: Db) {
  const open = await db.session.findMany({
    where: { phase: "question", closesAt: { not: null } },
    select: { id: true, closesAt: true },
  });
  for (const s of open) if (s.closesAt) armTimer(db, s.id, s.closesAt);
}

// Adds a typed answer to the current question's accepted answers. While the question is open
// that's all it does, since grading happens at lock. Once locked, everyone is re-graded.
export function acceptTypedAnswer(db: Db, sessionId: string, text: string) {
  return serialised(sessionId, async () => {
    const session = await db.session.findUnique({ where: { id: sessionId } });
    if (!session) throw new ORPCError("NOT_FOUND");

    const questions = await db.question.findMany({
      where: { quizId: session.quizId },
      orderBy: { position: "asc" },
      select: { id: true, timeLimit: true, categoryId: true },
    });

    const allowed = transition(
      session.phase,
      "grade",
      contextFor(questions, session.currentQuestionId),
    );
    if (!allowed.ok)
      throw new ORPCError("CONFLICT", { message: allowed.reason });

    const questionId = session.currentQuestionId;
    if (!questionId)
      throw new ORPCError("CONFLICT", { message: "No current question" });
    if (normalise(text) === "") {
      throw new ORPCError("BAD_REQUEST", {
        message: "That answer has nothing in it to match",
      });
    }

    await db.$transaction(async (tx) => {
      const question = await tx.question.findUnique({
        where: { id: questionId },
        include: { acceptedAnswers: true },
      });
      if (!question || question.kind !== "text") {
        throw new ORPCError("BAD_REQUEST", {
          message: "Only typed answers can be accepted",
        });
      }
      if (
        !question.acceptedAnswers.some(
          (a) => normalise(a.text) === normalise(text),
        )
      ) {
        await tx.acceptedAnswer.create({
          data: { questionId, text, addedBySessionId: sessionId },
        });
      }
      if (session.phase === "locked") await gradeQuestion(tx, questionId);
    });

    emitChanged(sessionId);
  });
}

// Removes an answer the host accepted during this session. Same window as accepting.
export function undoAcceptedAnswer(
  db: Db,
  sessionId: string,
  acceptedAnswerId: string,
) {
  return serialised(sessionId, async () => {
    const session = await db.session.findUnique({ where: { id: sessionId } });
    if (!session) throw new ORPCError("NOT_FOUND");

    const questions = await db.question.findMany({
      where: { quizId: session.quizId },
      orderBy: { position: "asc" },
      select: { id: true, timeLimit: true, categoryId: true },
    });

    const allowed = transition(
      session.phase,
      "grade",
      contextFor(questions, session.currentQuestionId),
    );
    if (!allowed.ok)
      throw new ORPCError("CONFLICT", { message: allowed.reason });

    const questionId = session.currentQuestionId;
    if (!questionId)
      throw new ORPCError("CONFLICT", { message: "No current question" });

    await db.$transaction(async (tx) => {
      const removed = await tx.acceptedAnswer.deleteMany({
        where: {
          id: acceptedAnswerId,
          questionId,
          addedBySessionId: sessionId,
        },
      });
      if (removed.count === 0) {
        throw new ORPCError("NOT_FOUND", {
          message: "That answer wasn't accepted during this session",
        });
      }
      if (session.phase === "locked") await gradeQuestion(tx, questionId);
    });

    emitChanged(sessionId);
  });
}
