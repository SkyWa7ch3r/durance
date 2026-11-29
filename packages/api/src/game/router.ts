import * as z from "zod";
import { SessionSchema } from "@durance/db/zod";
import { protectedBase } from "../middleware";
import { runCommand, acceptTypedAnswer, undoAcceptedAnswer } from "./service";
import { COMMANDS } from "./stateMachine";
import { emitChanged } from "./events";
import { ORPCError } from "@orpc/server";

// Commands with no payload. grade and adjustScore need data, so they get their own procedures later.
const HostCommand = z.enum([
  "start",
  "startTimer",
  "lock",
  "reveal",
  "next",
  "skip",
  "finish",
  "toggleLeaderboard",
  "mediaPlay",
  "mediaPause",
  "mediaRestart",
  "startCategory",
]);

const command = protectedBase
  .input(z.object({ sessionId: z.string(), command: HostCommand }))
  .output(
    z.object({ session: SessionSchema, allowed: z.array(z.enum(COMMANDS)) }),
  )
  .handler(({ input, context: { prisma } }) =>
    runCommand(prisma, input.sessionId, input.command),
  );

const acceptAnswer = protectedBase
  .input(
    z.object({
      sessionId: z.string(),
      text: z.string().trim().min(1).max(200),
    }),
  )
  .output(z.object({ ok: z.literal(true) }))
  .handler(async ({ input, context: { prisma } }) => {
    await acceptTypedAnswer(prisma, input.sessionId, input.text);
    return { ok: true as const };
  });

const undoAccept = protectedBase
  .input(z.object({ sessionId: z.string(), id: z.string() }))
  .output(z.object({ ok: z.literal(true) }))
  .handler(async ({ input, context: { prisma } }) => {
    await undoAcceptedAnswer(prisma, input.sessionId, input.id);
    return { ok: true as const };
  });

// The score log is the ScoreAdjustment table: every + or − is a row, never an edit to a total
const adjustScore = protectedBase
  .input(
    z.object({
      sessionId: z.string(),
      participantId: z.string(),
      delta: z
        .number()
        .int()
        .min(-100)
        .max(100)
        .refine((n) => n !== 0),
    }),
  )
  .output(z.object({ ok: z.literal(true) }))
  .handler(async ({ input, context: { prisma } }) => {
    const player = await prisma.participant.findFirst({
      where: { id: input.participantId, sessionId: input.sessionId },
      select: { id: true },
    });
    if (!player)
      throw new ORPCError("NOT_FOUND", {
        message: "Player not found in this session",
      });

    await prisma.scoreAdjustment.create({
      data: {
        participantId: player.id,
        delta: input.delta,
        reason: "Host adjustment",
      },
    });
    emitChanged(input.sessionId);
    return { ok: true as const };
  });

export const hostRouter = { command, acceptAnswer, undoAccept, adjustScore };
