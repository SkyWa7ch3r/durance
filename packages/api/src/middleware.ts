import { ORPCError, os } from "@orpc/server";
import { prisma } from "@durance/db";
import { auth } from "@durance/db/auth";

export interface ApiContext {
  headers: Headers;
}

export const base = os
  .$context<ApiContext>()
  .use(async ({ next }) => next({ context: { prisma } }));

export const protectedBase = base.use(async ({ context, next }) => {
  const session = await auth.api.getSession({ headers: context.headers });
  if (!session) throw new ORPCError("UNAUTHORIZED");
  return next({ context: { host: session.user } });
});
