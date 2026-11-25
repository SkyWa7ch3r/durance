import { ORPCError } from "@orpc/server";
import * as z from "zod";
import { SessionModeSchema, SessionSchema } from "@quiz/db/zod";
import { base } from "../base";
import { isNotFound } from "../errors";

// host/admin
const createSession = base
  .input(z.object({ quizId: z.string(), mode: SessionModeSchema.default("individual") }))
  .output(SessionSchema)
  .handler(async (req) => {
    const questions = await req.context.prisma.question.count({
      where: { quizId: req.input.quizId },
    });
    if (questions === 0) {
      throw new ORPCError("BAD_REQUEST", { message: "Quiz not found or has no questions" });
    }
    return req.context.prisma.session.create({ data: req.input });
  });

// host/admin (players get live state over the socket instead)
const readSession = base
  .input(z.object({ id: z.string() }))
  .output(SessionSchema)
  .handler(async (req) => {
    const session = await req.context.prisma.session.findUnique({ where: { id: req.input.id } });
    if (!session) throw new ORPCError("NOT_FOUND");
    return session;
  });

// host/admin
const readSessions = base
  .input(z.object({ quizId: z.string().optional() }))
  .output(z.array(SessionSchema))
  .handler(async (req) =>
    req.context.prisma.session.findMany({
      where: { quizId: req.input.quizId },
      orderBy: { createdAt: "desc" },
    }),
  );

// host: mode can only change while the session is still in the lobby
const updateSession = base
  .input(z.object({ id: z.string(), mode: SessionModeSchema }))
  .output(SessionSchema)
  .handler(async (req) => {
    const { count } = await req.context.prisma.session.updateMany({
      where: { id: req.input.id, phase: "lobby" },
      data: { mode: req.input.mode },
    });
    if (count === 0) {
      throw new ORPCError("CONFLICT", { message: "Session not found or already started" });
    }
    return req.context.prisma.session.findUniqueOrThrow({ where: { id: req.input.id } });
  });

// host/admin
const deleteSession = base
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
  update: updateSession,
  delete: deleteSession,
};