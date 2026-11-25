import { ParticipantSchema } from "@quiz/db/zod";

// Everything except the token. Selected at the query level, so it can't leak by accident.
export const publicParticipantSelect = {
  id: true,
  sessionId: true,
  teamId: true,
  name: true,
  joinedAt: true,
} as const;

export const PublicParticipantSchema = ParticipantSchema.omit({ token: true });