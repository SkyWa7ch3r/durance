/*
  Warnings:

  - A unique constraint covering the columns `[username]` on the table `AuthUser` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "AuthUser" ADD COLUMN "displayUsername" TEXT;
ALTER TABLE "AuthUser" ADD COLUMN "username" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "AuthUser_username_key" ON "AuthUser"("username");
