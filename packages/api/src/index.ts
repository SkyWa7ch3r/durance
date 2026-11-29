import { participantRouter } from "./participants/router";
import { questionRouter } from "./questions/router";
import { quizRouter } from "./quizzes/router";
import { sessionRouter } from "./sessions/router";
import { layoutRouter } from "./layouts/router";
import { onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import type { RouterClient } from "@orpc/server";
import { hostRouter } from "./game/router";
import { prisma } from "@durance/db";
import { resumeTimers } from "./game/service";
import * as state from "./game/state";
import { categoryRouter } from "./categories/router";
import { setupRouter } from "./setup/router";
import { mediaRouter } from "./media/router";
export { mediaDir } from "./media/storage";
export { MEDIA_TYPES } from "./media/types";
import { auth } from "@durance/db/auth";
import { prepareSetup } from "@durance/db/auth";

// Gets the one time code from the
await prepareSetup();

// Re-arms the timer of every question that was open when the server last stopped.
await resumeTimers(prisma);

export const apiRouter = {
  quiz: quizRouter,
  question: questionRouter,
  session: sessionRouter,
  participant: participantRouter,
  layout: layoutRouter,
  host: hostRouter,
  media: mediaRouter,
  category: categoryRouter,
  setup: setupRouter,
};

export const serverHandler = new RPCHandler(apiRouter, {
  interceptors: [
    onError((error) => {
      console.error(error);
    }),
  ],
});

export const authHandler = (request: Request) => auth.handler(request);

// True when the request carries a signed-in host's session cookie.
export async function isHost(headers: Headers) {
  return (await auth.api.getSession({ headers })) !== null;
}

export type Client = RouterClient<typeof apiRouter>;

export { onChanged } from "./game/events";
export { projectState } from "./game/state";
export type {
  Audience,
  Me,
  PublicQuestion,
  SessionContext,
  SessionState,
} from "./game/state";

// Bound to the database, so the realtime package never needs to import it.
export const loadSession = (sessionId: string) =>
  state.loadSession(prisma, sessionId);
export const loadMe = (ctx: state.SessionContext, participantId: string) =>
  state.loadMe(prisma, ctx, participantId);
export const participantForToken = (token: string) =>
  state.participantForToken(prisma, token);
