import { ORPCError } from "@orpc/server";
import * as z from "zod";
import { completeSetup, setupNeeded } from "@durance/db/auth";
import { base } from "../middleware";

const status = base
  .output(z.object({ needed: z.boolean() }))
  .handler(async () => ({ needed: await setupNeeded() }));

const create = base
  .input(
    z.object({
      code: z.string().min(1).max(32),
      username: z.string().trim().min(3).max(32),
      password: z.string().min(8).max(128),
    }),
  )
  .output(z.object({ ok: z.literal(true) }))
  .handler(async ({ input, context }) => {
    let result: Awaited<ReturnType<typeof completeSetup>>;
    try {
      result = await completeSetup(input, context.headers);
    } catch (e) {
      throw new ORPCError("BAD_REQUEST", {
        message: e instanceof Error ? e.message : "Couldn't create the account",
      });
    }
    if (result === "done") {
      throw new ORPCError("CONFLICT", {
        message: "Setup has already been completed",
      });
    }
    if (result === "bad-code") {
      throw new ORPCError("FORBIDDEN", { message: "That setup code is wrong" });
    }
    return { ok: true as const };
  });

export const setupRouter = { status, create };
