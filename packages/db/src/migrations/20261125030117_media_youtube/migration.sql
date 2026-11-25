-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Media" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hash" TEXT,
    "mime" TEXT,
    "size" INTEGER,
    "youtubeId" TEXT,
    "filename" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_Media" ("createdAt", "filename", "hash", "id", "mime", "size") SELECT "createdAt", "filename", "hash", "id", "mime", "size" FROM "Media";
DROP TABLE "Media";
ALTER TABLE "new_Media" RENAME TO "Media";
CREATE UNIQUE INDEX "Media_hash_key" ON "Media"("hash");
CREATE UNIQUE INDEX "Media_youtubeId_key" ON "Media"("youtubeId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
