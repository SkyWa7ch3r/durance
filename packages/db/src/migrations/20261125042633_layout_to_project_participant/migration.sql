/*
  Warnings:

  - You are about to drop the column `mobile` on the `Layout` table. All the data in the column will be lost.
  - You are about to drop the column `mobileColumns` on the `Layout` table. All the data in the column will be lost.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Layout" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "desktop" JSONB NOT NULL,
    "participant" JSONB,
    "desktopColumns" INTEGER NOT NULL DEFAULT 1,
    "participantColumns" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Layout" ("createdAt", "desktop", "desktopColumns", "id", "name", "updatedAt") SELECT "createdAt", "desktop", "desktopColumns", "id", "name", "updatedAt" FROM "Layout";
DROP TABLE "Layout";
ALTER TABLE "new_Layout" RENAME TO "Layout";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
