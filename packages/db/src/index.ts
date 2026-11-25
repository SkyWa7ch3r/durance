import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "./generated/client";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");

const adapter = new PrismaBetterSqlite3({ url });
export const prisma = new PrismaClient({ adapter });
export { Prisma } from "./generated/client";

// WAL lets reads continue while answers are being written.
// PRAGMA journal_mode returns a row, so it needs $queryRawUnsafe rather than $executeRaw.
await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL");
