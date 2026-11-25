import { randomUUID } from "node:crypto";
import { ORPCError } from "@orpc/server";
import * as z from "zod";
import { base } from "../base";
import { isNotFound, isUniqueViolation } from "../errors";
import { PublicParticipantSchema, publicParticipantSelect } from "./utils";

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

    const session = await prisma.session.findUnique({ where: { id: sessionId } });
    if (!session) throw new ORPCError("NOT_FOUND");
    if (session.phase === "finished") {
      throw new ORPCError("CONFLICT", { message: "This quiz has finished" });
    }

    if (session.mode === "team") {
      if (!teamId) throw new ORPCError("BAD_REQUEST", { message: "Pick a team" });
      const team = await prisma.team.findFirst({ where: { id: teamId, sessionId } });
      if (!team) throw new ORPCError("BAD_REQUEST", { message: "Unknown team" });
    }

    try {
      return await prisma.participant.create({
        data: {
          sessionId,
          name,
          teamId: session.mode === "team" ? teamId : undefined,
          token: randomUUID(),
        },
        select: { id: true, token: true, name: true },
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ORPCError("CONFLICT", { message: "That name is taken in this session" });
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
const readParticipants = base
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
const deleteParticipant = base
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async (req) => {
    try {
      await req.context.prisma.participant.delete({ where: { id: req.input.id } });
    } catch (e) {
      if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
      throw e;
    }
    return { id: req.input.id };
  });

export const participantRouter = {
  join: joinSession,
  rejoin,
  readMany: readParticipants,
  delete: deleteParticipant,
};