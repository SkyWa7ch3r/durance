import { Hono } from "hono";
import { serverHandler } from "@quiz/api";
import { serve } from "@hono/node-server";
import { attachRealtime } from "@quiz/realtime";
import { mediaRoutes } from "./media";
import { authHandler } from "@quiz/api";

const app = new Hono();

app.all("/api/auth/*", (c) => authHandler(c.req.raw));

app.use("/rpc/*", async (c, next) => {
  const { matched, response } = await serverHandler.handle(c.req.raw, {
    prefix: "/rpc",
    context: {
      headers: c.req.raw.headers,
    },
  });

  if (matched) {
    return c.newResponse(response.body, response);
  }

  await next();
});

app.route("/media", mediaRoutes);

const server = serve({ fetch: app.fetch, port: 3000 });
attachRealtime(server);
