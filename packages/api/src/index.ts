import { os } from "@orpc/server";
import { prisma } from "@quiz/db";

import { questionRouter } from './questions/router';

export interface ApiContext {
  headers: Headers;
  prisma: typeof prisma;
}

export const base = os.$context<ApiContext>().use( async ({context, next}) => {
  return next({
    context: {
      ...context,
      prisma,
    }
  });
});

export const apiRouter = {
  question: questionRouter,
}