import { randomUUID } from "node:crypto";
import { ORPCError } from "@orpc/server";
import * as z from "zod";
import { base, protectedBase } from "../middleware";
import { isNotFound, isUniqueViolation } from "../errors";
import {
  PublicParticipantSchema,
  publicParticipantSelect,
  renameParticipant,
} from "./utils";
import { serialised } from "../game/queue";
import { emitChanged } from "../game/events";

// player
const joinSession = base
  .input(
    z.object({
      sessionId: z.string(),
      name: z.string().trim().min(1).max(40),
      teamId: z.string().optional(),
    }),
  )
  .output(z.object({ id: z.string(), token: z.string(), name: z.string() }))
  .handler(async (req) => {
    const { prisma } = req.context;
    const { sessionId, name, teamId } = req.input;

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
    });
    if (!session) throw new ORPCError("NOT_FOUND");
    if (session.phase === "finished") {
      throw new ORPCError("CONFLICT", { message: "This quiz has finished" });
    }

    if (session.mode === "team") {
      if (!teamId)
        throw new ORPCError("BAD_REQUEST", { message: "Pick a team" });
      const team = await prisma.team.findFirst({
        where: { id: teamId, sessionId },
      });
      if (!team)
        throw new ORPCError("BAD_REQUEST", { message: "Unknown team" });
    }

    try {
      const created = await prisma.participant.create({
        data: {
          sessionId,
          name,
          teamId: session.mode === "team" ? teamId : undefined,
          token: randomUUID(),
        },
        select: { id: true, token: true, name: true },
      });
      emitChanged(sessionId);
      return created;
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ORPCError("CONFLICT", {
          message: "That name is taken in this session",
        });
      }
      throw e;
    }
  });

// player: restores a participant after a refresh or reconnect
const rejoin = base
  .input(z.object({ token: z.string() }))
  .output(PublicParticipantSchema)
  .handler(async (req) => {
    const participant = await req.context.prisma.participant.findUnique({
      where: { token: req.input.token },
      select: publicParticipantSelect,
    });
    if (!participant) throw new ORPCError("NOT_FOUND");
    return participant;
  });

// host
const readParticipants = protectedBase
  .input(z.object({ sessionId: z.string() }))
  .output(z.array(PublicParticipantSchema))
  .handler(async (req) =>
    req.context.prisma.participant.findMany({
      where: { sessionId: req.input.sessionId },
      select: publicParticipantSelect,
      orderBy: { joinedAt: "asc" },
    }),
  );

// host: kick
const deleteParticipant = protectedBase
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async (req) => {
    try {
      const removed = await req.context.prisma.participant.delete({
        where: { id: req.input.id },
        select: { sessionId: true },
      });
      emitChanged(removed.sessionId);
    } catch (e) {
      if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
      throw e;
    }
    return { id: req.input.id };
  });

// player
const submitAnswer = base
  .input(
    z.object({
      token: z.string(),
      optionIds: z.array(z.string()).max(10).default([]),
      text: z.string().max(200).optional(),
    }),
  )
  .output(z.object({ questionId: z.string() }))
  .handler(async ({ input, context: { prisma } }) => {
    const participant = await prisma.participant.findUnique({
      where: { token: input.token },
      select: { id: true, sessionId: true },
    });
    if (!participant)
      throw new ORPCError("NOT_FOUND", { message: "Unknown player" });

    // Same queue as host commands, so an answer can't slip in while a lock is being applied
    return serialised(participant.sessionId, async () => {
      const session = await prisma.session.findUnique({
        where: { id: participant.sessionId },
        select: { phase: true, closesAt: true, currentQuestionId: true },
      });
      if (
        !session ||
        session.phase !== "question" ||
        !session.currentQuestionId ||
        !session.closesAt ||
        session.closesAt.getTime() <= Date.now()
      ) {
        throw new ORPCError("CONFLICT", { message: "Answers are closed" });
      }

      const question = await prisma.question.findUnique({
        where: { id: session.currentQuestionId },
        select: { id: true, kind: true, options: { select: { id: true } } },
      });
      if (!question) throw new ORPCError("NOT_FOUND");

      const bad = (message: string) =>
        new ORPCError("BAD_REQUEST", { message });
      const text = input.text?.trim() ?? "";
      const optionIds = [...new Set(input.optionIds)];

      if (question.kind === "text") {
        if (!text) throw bad("Type an answer");
        if (optionIds.length > 0)
          throw bad("This question takes a typed answer");
      } else {
        const valid = new Set(question.options.map((o) => o.id));
        if (text) throw bad("This question takes a choice");
        if (optionIds.length === 0) throw bad("Pick an answer");
        if (question.kind === "single" && optionIds.length !== 1)
          throw bad("Pick one answer");
        if (optionIds.some((id) => !valid.has(id))) throw bad("Unknown option");
      }

      await prisma.$transaction(async (tx) => {
        const answer = await tx.answer.upsert({
          where: {
            participantId_questionId: {
              participantId: participant.id,
              questionId: question.id,
            },
          },
          create: {
            participantId: participant.id,
            questionId: question.id,
            text: question.kind === "text" ? text : null,
          },
          update: {
            text: question.kind === "text" ? text : null,
            isCorrect: null, // back to ungraded until the next lock
            pointsAwarded: 0,
          },
        });
        await tx.answerOption.deleteMany({ where: { answerId: answer.id } });
        if (optionIds.length > 0) {
          await tx.answerOption.createMany({
            data: optionIds.map((optionId) => ({
              answerId: answer.id,
              optionId,
            })),
          });
        }
      });
      emitChanged(participant.sessionId);
      return { questionId: question.id };
    });
  });

const NewName = z.string().trim().min(1).max(40);

// player: only before the quiz starts
const renameSelf = base
  .input(z.object({ token: z.string(), name: NewName }))
  .output(z.object({ name: z.string() }))
  .handler(async ({ input, context: { prisma } }) => {
    const me = await prisma.participant.findUnique({
      where: { token: input.token },
      select: { id: true, session: { select: { phase: true } } },
    });
    if (!me) throw new ORPCError("NOT_FOUND", { message: "Unknown player" });
    if (me.session.phase !== "lobby") {
      throw new ORPCError("CONFLICT", {
        message: "Names can only be changed before the quiz starts",
      });
    }
    return renameParticipant(prisma, me.id, input.name);
  });

// host: any time
const renameAsHost = protectedBase
  .input(z.object({ id: z.string(), name: NewName }))
  .output(z.object({ name: z.string() }))
  .handler(({ input, context: { prisma } }) =>
    renameParticipant(prisma, input.id, input.name),
  );

export const participantRouter = {
  join: joinSession,
  rejoin,
  readMany: readParticipants,
  delete: deleteParticipant,
  submitAnswer,
  rename: renameSelf,
  renameAsHost,
};
