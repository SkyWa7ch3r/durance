import { ParticipantSchema } from "@durance/db/zod";
import type { prisma as Db } from "@durance/db";
import { emitChanged } from "../game/events";
import { isNotFound, isUniqueViolation } from "../errors";
import { ORPCError } from "@orpc/server";

// Everything except the token. Selected at the query level, so it can't leak by accident.
export const publicParticipantSelect = {
  id: true,
  sessionId: true,
  teamId: true,
  name: true,
  joinedAt: true,
} as const;

export async function renameParticipant(
  db: typeof Db,
  id: string,
  name: string,
) {
  try {
    const updated = await db.participant.update({
      where: { id },
      data: { name },
      select: { sessionId: true, name: true },
    });
    emitChanged(updated.sessionId);
    return { name: updated.name };
  } catch (e) {
    if (isUniqueViolation(e)) {
      throw new ORPCError("CONFLICT", {
        message: "That name is taken in this session",
      });
    }
    if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
    throw e;
  }
}

export const PublicParticipantSchema = ParticipantSchema.omit({ token: true });
