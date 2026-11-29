import * as z from "zod";
import {
  DEFAULT_PARTICIPANT_TREE,
  LayoutTreeSchema,
  ParticipantTreeSchema,
} from "@durance/db/customSchemas";

export const LayoutOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  projector: LayoutTreeSchema,
  participant: ParticipantTreeSchema,
  projectorColumns: z.number().int().min(1).max(4),
  participantColumns: z.number().int().min(1).max(4),
  mobileColumns: z.number().int().min(1).max(4),
  createdAt: z.date(),
  updatedAt: z.date(),
});

type LayoutRow = {
  id: string;
  name: string;
  projector: unknown;
  participant: unknown;
  projectorColumns: number;
  participantColumns: number;
  mobileColumns: number;
  createdAt: Date;
  updatedAt: Date;
};

export function toLayout(row: LayoutRow) {
  // A layout saved before participant layouts existed has none, and one that no longer
  // validates gets the default too, so a bad row never breaks the pages that read it.
  const participant = ParticipantTreeSchema.safeParse(row.participant);
  return {
    ...row,
    projector: LayoutTreeSchema.parse(row.projector),
    participant: participant.success
      ? participant.data
      : DEFAULT_PARTICIPANT_TREE,
  };
}
