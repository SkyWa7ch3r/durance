import { os } from "@orpc/server";
import { prisma } from "@quiz/db";

export interface ApiContext {
  headers: Headers;
}

export const base = os
  .$context<ApiContext>()
  .use(async ({ next }) => next({ context: { prisma } }));
