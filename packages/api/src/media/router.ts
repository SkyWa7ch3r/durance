import { createHash, randomUUID } from "node:crypto";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { ORPCError } from "@orpc/server";
import * as z from "zod";
import { protectedBase } from "../middleware";
import { isNotFound } from "../errors";
import { mediaKind, youtubeIdFrom } from "./kind";
import { fileNameOf, mediaDir, pathFor } from "./storage";
import { extensionOf, isMediaExtension, MEDIA_TYPES } from "./types";

// oRPC buffers uploads in memory, and its docs suggest a dedicated solution above 100 MB
const MAX_BYTES = 100 * 1024 * 1024;

const MediaOutput = z.object({
  id: z.string(),
  kind: z.enum(["audio", "video", "image", "youtube"]),
  filename: z.string(),
  file: z.string().nullable(), // what the browser requests: /media/<file>
  size: z.number().nullable(),
  youtubeId: z.string().nullable(),
  usedBy: z.number(),
  createdAt: z.date(),
});

type Row = {
  id: string;
  hash: string | null;
  mime: string | null;
  size: number | null;
  youtubeId: string | null;
  filename: string;
  createdAt: Date;
  _count: { questions: number };
};

const toOutput = (m: Row) => ({
  id: m.id,
  kind: mediaKind(m),
  filename: m.filename,
  file: fileNameOf(m),
  size: m.size,
  youtubeId: m.youtubeId,
  usedBy: m._count.questions,
  createdAt: m.createdAt,
});

const withUsage = { _count: { select: { questions: true } } } as const;

const readMedia = protectedBase
  .output(z.array(MediaOutput))
  .handler(async ({ context: { prisma } }) =>
    (
      await prisma.media.findMany({
        orderBy: { createdAt: "desc" },
        include: withUsage,
      })
    ).map(toOutput),
  );

const upload = protectedBase
  .input(z.object({ file: z.file().max(MAX_BYTES) }))
  .output(MediaOutput)
  .handler(async ({ input: { file }, context: { prisma } }) => {
    const ext = extensionOf(file.name);
    if (!ext || !isMediaExtension(ext)) {
      throw new ORPCError("BAD_REQUEST", {
        message: `Unsupported file type: ${file.name}`,
      });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const hash = createHash("sha256").update(bytes).digest("hex");

    const existing = await prisma.media.findUnique({
      where: { hash },
      include: withUsage,
    });
    if (existing) return toOutput(existing);

    const name = `${hash}.${ext}`;
    await mkdir(mediaDir(), { recursive: true });
    const temp = pathFor(`${name}.${randomUUID()}.tmp`);
    await writeFile(temp, bytes);
    await rename(temp, pathFor(name)); // written whole, then moved into place

    return toOutput(
      await prisma.media.create({
        data: {
          hash,
          mime: MEDIA_TYPES[ext],
          size: bytes.length,
          filename: file.name,
        },
        include: withUsage,
      }),
    );
  });

const addYoutube = protectedBase
  .input(z.object({ url: z.string().trim().min(1).max(300) }))
  .output(MediaOutput)
  .handler(async ({ input, context: { prisma } }) => {
    const youtubeId = youtubeIdFrom(input.url);
    if (!youtubeId) {
      throw new ORPCError("BAD_REQUEST", {
        message: "That doesn't look like a YouTube link",
      });
    }
    return toOutput(
      await prisma.media.upsert({
        where: { youtubeId },
        create: { youtubeId, filename: input.url },
        update: {},
        include: withUsage,
      }),
    );
  });

const deleteMedia = protectedBase
  .input(z.object({ id: z.uuidv7() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { prisma } }) => {
    const removed = await prisma.$transaction(async (tx) => {
      const used = await tx.question.count({ where: { mediaId: input.id } });
      if (used > 0) {
        throw new ORPCError("CONFLICT", {
          message: `${used} question${used === 1 ? " uses" : "s use"} this media`,
        });
      }
      try {
        return await tx.media.delete({ where: { id: input.id } });
      } catch (e) {
        if (isNotFound(e)) throw new ORPCError("NOT_FOUND");
        throw e;
      }
    });

    // The row is gone, so a missing file is nothing to worry about
    const file = fileNameOf(removed);
    if (file) await unlink(pathFor(file)).catch(() => undefined);
    return { id: input.id };
  });

export const mediaRouter = {
  readMany: readMedia,
  upload,
  addYoutube,
  delete: deleteMedia,
};
