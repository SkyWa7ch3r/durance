import type { prisma } from "@durance/db";
import type { LayoutNode } from "@durance/db/customSchemas";
import type { SessionPhase, QuestionKind } from "@durance/db/zod";
import { toLayout } from "../layouts/utils";
import { allowedFor } from "./service";
import type { Command } from "./stateMachine";
import { mediaKind, type MediaKind } from "../media/kind";
import { fileNameOf } from "../media/storage";
import { playbackOf, type Playback } from "./playback";
import { isCorrect as gradeAnswer } from "./grading";

type Db = typeof prisma;

export type Audience = "screen" | "player" | "host";

export type PublicQuestion = {
  id: string;
  position: number;
  kind: QuestionKind;
  prompt: string;
  points: number;
  timeLimit: number;
  options: { id: string; text: string }[]; // no isCorrect, ever
  media: {
    id: string;
    kind: MediaKind;
    youtubeId: string | null;
    file: string | null;
  } | null;
  layout: {
    projector: LayoutNode;
    participant: LayoutNode;
    projectorColumns: number;
    participantColumns: number;
    mobileColumns: number;
  } | null;
  category: string | null;
};

export type AnswerKey = {
  correctOptionIds: string[];
  acceptedAnswers: string[];
  counts: Record<string, number>; // how many players picked each option
  correctCount: number; // how many players got it right
  explanation: string | null;
};
export type LeaderboardRow = { id: string; name: string; score: number };

export type Round = {
  name: string;
  number: number;
  count: number;
  questionCount: number;
  seconds: number | null; // when every question in the round has the same time limit
  media: MediaKind[]; // the kinds of media the round uses
  description?: string | null;
  icon: string | null;
};

export type HostAnswer = {
  participantId: string;
  name: string;
  answered: boolean;
  optionIds: string[];
  text: string | null;
  correct: boolean | null; // null until the question is locked
  score: number; // the participant's total score, including adjustments
};

// Dates travel as ISO strings, because the socket carries plain JSON.
export type SessionState = {
  id: string;
  quizTitle: string;
  phase: SessionPhase;
  showLeaderboard: boolean;
  closesAt: string | null;
  questionIndex: number | null;
  questionCount: number;
  question: PublicQuestion | null;
  reveal: AnswerKey | null;
  playerCount: number;
  leaderboard: LeaderboardRow[] | null;
  allowed: Command[] | null; // host only
  now: string; // ISO string of the current time, for syncing timers
  playback: Playback;
  round: Round | null; // the current question's category, for the title card and header
  answered: number; // how many players have answered the current question
  players: string[]; // names, only in the lobby
  rounds: string[]; // category names in play order
  participants: HostAnswer[] | null; // host only
  acceptedByHost: { id: string; text: string }[] | null; // host only
};

export type Me = {
  id: string;
  name: string;
  answered: boolean;
  optionIds: string[];
  text: string | null;
  correct: boolean | null; // only during the reveal
  score: number | null; // only once results are revealed
};

const isRevealed = (phase: SessionPhase) =>
  phase === "reveal" || phase === "leaderboard" || phase === "finished";

async function loadLeaderboard(
  db: Db,
  sessionId: string,
): Promise<LeaderboardRow[]> {
  const [participants, answerSums, adjustSums] = await Promise.all([
    db.participant.findMany({
      where: { sessionId },
      select: { id: true, name: true },
    }),
    db.answer.groupBy({
      by: ["participantId"],
      where: { participant: { sessionId } },
      _sum: { pointsAwarded: true },
    }),
    db.scoreAdjustment.groupBy({
      by: ["participantId"],
      where: { participant: { sessionId } },
      _sum: { delta: true },
    }),
  ]);

  const fromAnswers = new Map(
    answerSums.map((r) => [r.participantId, r._sum.pointsAwarded ?? 0]),
  );
  const fromAdjustments = new Map(
    adjustSums.map((r) => [r.participantId, r._sum.delta ?? 0]),
  );

  return participants
    .map((p) => ({
      id: p.id,
      name: p.name,
      score: (fromAnswers.get(p.id) ?? 0) + (fromAdjustments.get(p.id) ?? 0),
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

// Everything needed to build any audience's view, loaded once per change.
export async function loadSession(db: Db, sessionId: string) {
  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: {
      quiz: { select: { title: true } },
      _count: { select: { participants: true } },
    },
  });
  if (!session) return null;

  const questions = await db.question.findMany({
    where: { quizId: session.quizId },
    orderBy: { position: "asc" },
    include: {
      options: { orderBy: { position: "asc" } },
      acceptedAnswers: true,
      media: true,
      layout: true,
      category: { select: { name: true, description: true, icon: true } },
    },
  });

  const roster = await db.participant.findMany({
    where: { sessionId },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const answers = session.currentQuestionId
    ? await db.answer.findMany({
        where: {
          questionId: session.currentQuestionId,
          participant: { sessionId },
        },
        select: {
          participantId: true,
          text: true,
          isCorrect: true,
          selections: { select: { optionId: true } },
        },
      })
    : [];

  const showBoard =
    session.showLeaderboard ||
    session.phase === "standings" ||
    session.phase === "leaderboard" ||
    session.phase === "finished";
  const scores = await loadLeaderboard(db, sessionId);
  return {
    session,
    questions,
    roster,
    answers,
    leaderboard: showBoard ? scores : null,
    scores,
    playback: playbackOf(session.id, session.currentQuestionId, session.phase),
  };
}

export type SessionContext = NonNullable<
  Awaited<ReturnType<typeof loadSession>>
>;
type Q = SessionContext["questions"][number];

function publicQuestion(q: Q): PublicQuestion {
  const layout = q.layout ? toLayout(q.layout) : null;
  return {
    id: q.id,
    position: q.position,
    kind: q.kind,
    prompt: q.prompt,
    points: q.points,
    timeLimit: q.timeLimit,
    options: q.options.map((o) => ({ id: o.id, text: o.text })),
    media: q.media
      ? {
          id: q.media.id,
          kind: mediaKind(q.media),
          youtubeId: q.media.youtubeId,
          file: fileNameOf(q.media),
        }
      : null,
    layout: layout && {
      projector: layout.projector,
      participant: layout.participant,
      projectorColumns: layout.projectorColumns,
      participantColumns: layout.participantColumns,
      mobileColumns: layout.mobileColumns,
    },
    category: q.category?.name ?? null,
  };
}

const answerKey = (q: Q, answers: SessionContext["answers"]): AnswerKey => {
  const counts: Record<string, number> = {};
  for (const a of answers) {
    for (const s of a.selections)
      counts[s.optionId] = (counts[s.optionId] ?? 0) + 1;
  }
  return {
    correctOptionIds: q.options.filter((o) => o.isCorrect).map((o) => o.id),
    acceptedAnswers: q.acceptedAnswers.map((a) => a.text),
    explanation: q.explanation,
    counts,
    correctCount: answers.filter((a) => a.isCorrect === true).length,
  };
};

const QUESTION_PHASES: SessionPhase[] = [
  "preview",
  "question",
  "locked",
  "reveal",
];

function categoryOrder(questions: Q[]) {
  const order: {
    id: string;
    name: string;
    description: string | null;
    icon: string | null;
  }[] = [];
  for (const q of questions) {
    if (
      q.categoryId &&
      q.category &&
      !order.some((c) => c.id === q.categoryId)
    ) {
      order.push({
        id: q.categoryId,
        name: q.category.name,
        description: q.category.description,
        icon: q.category.icon,
      });
    }
  }
  return order;
}

// Which category the current question is in, and where it falls among the quiz's categories.
function roundOf(questions: Q[], current: Q | null): Round | null {
  if (!current?.categoryId) return null;

  const order = categoryOrder(questions);
  const position = order.findIndex((c) => c.id === current.categoryId);
  if (position === -1) return null;

  const inRound = questions.filter((q) => q.categoryId === current.categoryId);
  const times = new Set(inRound.map((q) => q.timeLimit));

  return {
    name: order[position].name,
    description: order[position].description,
    icon: order[position].icon,
    number: position + 1,
    count: order.length,
    questionCount: inRound.length,
    seconds: times.size === 1 ? [...times][0] : null,
    media: [
      ...new Set(inRound.flatMap((q) => (q.media ? [mediaKind(q.media)] : []))),
    ],
  };
}

function hostRows(ctx: SessionContext): HostAnswer[] {
  const current = ctx.questions.find(
    (q) => q.id === ctx.session.currentQuestionId,
  );
  const byParticipant = new Map(ctx.answers.map((a) => [a.participantId, a]));
  const scoreOf = new Map(ctx.scores.map((r) => [r.id, r.score]));
  return ctx.roster.map((p) => {
    const a = byParticipant.get(p.id);
    const optionIds = a?.selections.map((s) => s.optionId) ?? [];
    return {
      participantId: p.id,
      name: p.name,
      answered: !!a,
      optionIds,
      text: a?.text ?? null,
      // Stored once the question is locked. Until then it's what the answer would score right now.
      correct: !a
        ? null
        : (a.isCorrect ??
          (current ? gradeAnswer(current, { text: a.text, optionIds }) : null)),
      score: scoreOf.get(p.id) ?? 0,
    };
  });
}

export function projectState(
  ctx: SessionContext,
  audience: Audience,
): SessionState {
  const { session, questions, leaderboard } = ctx;
  const index = questions.findIndex((q) => q.id === session.currentQuestionId);
  const current = index === -1 ? null : questions[index];

  const showsQuestion = QUESTION_PHASES.includes(session.phase);

  const keyVisible =
    audience === "host"
      ? session.phase !== "lobby"
      : session.phase === "reveal";

  return {
    id: session.id,
    quizTitle: session.quiz.title,
    phase: session.phase,
    showLeaderboard: session.showLeaderboard,
    closesAt: session.closesAt?.toISOString() ?? null,
    questionIndex: index === -1 ? null : index,
    questionCount: questions.length,
    question: current && showsQuestion ? publicQuestion(current) : null,
    reveal: current && keyVisible ? answerKey(current, ctx.answers) : null,
    answered: (["question", "locked", "reveal"] as SessionPhase[]).includes(
      session.phase,
    )
      ? ctx.answers.length
      : 0,
    players: session.phase === "lobby" ? ctx.roster.map((p) => p.name) : [],
    rounds: categoryOrder(questions).map((c) => c.name),
    playerCount: session._count.participants,
    leaderboard,
    allowed: audience === "host" ? allowedFor(session, questions) : null,
    now: new Date().toISOString(),
    playback: ctx.playback,
    round: roundOf(questions, current),
    participants: audience === "host" ? hostRows(ctx) : null,
    acceptedByHost:
      audience === "host" && current
        ? current.acceptedAnswers
            .filter((a) => a.addedBySessionId === session.id)
            .map((a) => ({ id: a.id, text: a.text }))
        : null,
  };
}

export async function loadMe(
  db: Db,
  ctx: SessionContext,
  participantId: string,
): Promise<Me | null> {
  const participant = await db.participant.findUnique({
    where: { id: participantId },
    select: { id: true, name: true },
  });
  if (!participant) return null;

  const { phase, currentQuestionId } = ctx.session;
  const answer =
    currentQuestionId && phase !== "lobby"
      ? await db.answer.findUnique({
          where: {
            participantId_questionId: {
              participantId,
              questionId: currentQuestionId,
            },
          },
          include: { selections: true },
        })
      : null;

  let score: number | null = null;
  if (isRevealed(phase)) {
    const [fromAnswers, fromAdjustments] = await Promise.all([
      db.answer.aggregate({
        where: { participantId },
        _sum: { pointsAwarded: true },
      }),
      db.scoreAdjustment.aggregate({
        where: { participantId },
        _sum: { delta: true },
      }),
    ]);
    score =
      (fromAnswers._sum.pointsAwarded ?? 0) + (fromAdjustments._sum.delta ?? 0);
  }

  return {
    id: participant.id,
    name: participant.name,
    answered: answer !== null,
    optionIds: answer?.selections.map((s) => s.optionId) ?? [],
    text: answer?.text ?? null,
    correct: phase === "reveal" ? (answer?.isCorrect ?? null) : null,
    score,
  };
}

export const participantForToken = (db: Db, token: string) =>
  db.participant.findUnique({
    where: { token },
    select: { id: true, sessionId: true },
  });
