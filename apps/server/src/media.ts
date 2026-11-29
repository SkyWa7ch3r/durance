import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { Hono } from "hono";
import { mediaDir, MEDIA_TYPES } from "@durance/api";
import { parseRange } from "./range";

// <sha256>.<extension> and nothing else, which also rules out path traversal
const NAME = /^[a-f0-9]{64}\.([a-z0-9]+)$/;

export const mediaRoutes = new Hono();

mediaRoutes.get("/:file", async (c) => {
  const file = c.req.param("file");
  const ext = NAME.exec(file)?.[1];
  const mime = ext ? MEDIA_TYPES[ext as keyof typeof MEDIA_TYPES] : undefined;
  if (!mime) return c.notFound();

  const path = join(mediaDir(), file);
  let size: number;
  try {
    size = (await stat(path)).size;
  } catch {
    return c.notFound();
  }

  const headers = new Headers({
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable", // the name is the content's hash
    "X-Content-Type-Options": "nosniff",
  });

  const range = parseRange(c.req.header("range"), size);

  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }

  const stream = (options?: { start: number; end: number }) =>
    Readable.toWeb(
      createReadStream(path, options),
    ) as unknown as ReadableStream;

  if (range === "full") {
    headers.set("Content-Length", String(size));
    return new Response(stream(), { status: 200, headers });
  }

  headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
  headers.set("Content-Length", String(range.end - range.start + 1));
  return new Response(stream(range), { status: 206, headers });
});
