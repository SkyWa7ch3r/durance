import { participantRouter } from "./participants/router";
import { questionRouter } from "./questions/router";
import { quizRouter } from "./quizzes/router";
import { sessionRouter } from "./sessions/router";
import { layoutRouter } from "./layouts/router";
import { onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import type { RouterClient } from "@orpc/server";

export const apiRouter = {
  quiz: quizRouter,
  question: questionRouter,
  session: sessionRouter,
  participant: participantRouter,
  layout: layoutRouter,
};

export const serverHandler = new RPCHandler(apiRouter, {
  interceptors: [
    onError((error) => {
      console.error(error);
    }),
  ],
});

export type Client = RouterClient<typeof apiRouter>;
