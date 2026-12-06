-- Migration: 20261206000000_add_filestore
-- CreateTable
CREATE TABLE "FileStore" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT,
    "size" INTEGER NOT NULL,
    "sha256" TEXT,
    "bytes" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FileStore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FileStore_key_key" ON "FileStore"("key");

-- CreateIndex
CREATE INDEX "FileStore_sha256_idx" ON "FileStore"("sha256");
