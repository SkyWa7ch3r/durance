import { ORPCError } from "@orpc/server";
import * as z from "zod";
import {
  SessionModeSchema,
  SessionPhaseSchema,
  SessionSchema,
} from "@durance/db/zod";
import { base, protectedBase } from "../middleware";
import { isNotFound } from "../errors";
import {
  SessionSummarySchema,
  toSummary,
  sessionSummaryInclude,
} from "./utils";

// host/admin
const createSession = protectedBase
  .input(
    z.object({
      quizId: z.string(),
      mode: SessionModeSchema.default("individual"),
    }),
  )
  .output(SessionSummarySchema)
  .handler(async (req) => {
    const questions = await req.context.prisma.question.count({
      where: { quizId: req.input.quizId },
    });
    if (questions === 0) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Quiz not found or has no questions",
      });
    }
    return toSummary(
      await req.context.prisma.session.create({
        data: req.input,
        include: sessionSummaryInclude,
      }),
    );
  });

// host/admin (players get live state over the socket instead)
const readSession = protectedBase
  .input(z.object({ id: z.string() }))
  .output(SessionSummarySchema)
  .handler(async (req) => {
    const session = await req.context.prisma.session.findUnique({
      where: { id: req.input.id },
      include: sessionSummaryInclude,
    });
    if (!session) throw new ORPCError("NOT_FOUND");
    return toSummary(session);
  });

// host/admin
const readSessions = protectedBase
  .input(z.object({ quizId: z.string().optional() }))
  .output(z.array(SessionSummarySchema))
  .handler(async (req) =>
    (
      await req.context.prisma.session.findMany({
        where: { quizId: req.input.quizId },
        orderBy: { createdAt: "desc" },
        include: sessionSummaryInclude,
      })
    ).map(toSummary),
  );

// player: just enough to render the join page
const lookupSession = base
  .input(z.object({ id: z.string() }))
  .output(
    z.object({
      id: z.string(),
      quizTitle: z.string(),
      mode: SessionModeSchema,
      phase: SessionPhaseSchema,
    }),
  )
  .handler(async ({ input, context: { prisma } }) => {
    const session = await prisma.session.findUnique({
      where: { id: input.id },
      select: {
        id: true,
        mode: true,
        phase: true,
        quiz: { select: { title: true } },
      },
    });
    if (!session) throw new ORPCError("NOT_FOUND");
    return {
      id: session.id,
      mode: session.mode,
      phase: session.phase,
      quizTitle: session.quiz.title,
    };
  });

// host: mode can only change while the session is still in the lobby
const updateSession = protectedBase
  .input(z.object({ id: z.string(), mode: SessionModeSchema }))
  .output(SessionSchema)
  .handler(async (req) => {
    const { count } = await req.context.prisma.session.updateMany({
      where: { id: req.input.id, phase: "lobby" },
      data: { mode: req.input.mode },
    });
    if (count === 0) {
      throw new ORPCError("CONFLICT", {
        message: "Session not found or already started",
      });
    }
    return req.context.prisma.session.findUniqueOrThrow({
      where: { id: req.input.id },
    });
  });

// host/admin
const deleteSession = protectedBase
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async (req) => {
    try {
      await req.context.prisma.session.delete({ where: { id: req.input.id } });
    } catch (e) {
      if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
      throw e;
    }
    return { id: req.input.id };
  });

export const sessionRouter = {
  create: createSession,
  read: readSession,
  readMany: readSessions,
  lookup: lookupSession,
  update: updateSession,
  delete: deleteSession,
};
