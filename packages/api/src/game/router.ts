import * as z from "zod";
import { SessionSchema } from "@quiz/db/zod";
import { base } from "../base";
import { runCommand } from "./service";
import { COMMANDS } from "./stateMachine";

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

const command = base
  .input(z.object({ sessionId: z.string(), command: HostCommand }))
  .output(
    z.object({ session: SessionSchema, allowed: z.array(z.enum(COMMANDS)) }),
  )
  .handler(({ input, context: { prisma } }) =>
    runCommand(prisma, input.sessionId, input.command),
  );

export const hostRouter = { command };
