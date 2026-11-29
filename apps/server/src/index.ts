import { authHandler, serverHandler } from "@durance/api";
import { attachRealtime } from "@durance/realtime";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { mediaRoutes } from "./media";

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

if (process.env.NODE_ENV === "production") {
  const clientDir = process.env.CLIENT_DIR ?? "../client/dist";

  // Built files carry a hash in their name, so they can be cached for a year
  app.use("/assets/*", async (c, next) => {
    await next();
    if (c.res.ok)
      c.res.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  });
  app.use("/*", serveStatic({ root: clientDir }));
  // Anything else is a page route (/host/quizzes, /play/...), which the app handles itself
  app.get("*", serveStatic({ root: clientDir, path: "index.html" }));
}

const port = Number(process.env.PORT ?? 11111);
const server = serve({ fetch: app.fetch, port });
attachRealtime(server);
