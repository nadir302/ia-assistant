-- Migration: 20261210000000_add_role_based_onboarding
-- Add passwordIsTemporary to User
ALTER TABLE "User" ADD COLUMN "passwordIsTemporary" BOOLEAN NOT NULL DEFAULT false;

-- Add ice and email to Company (nullable for existing data)
ALTER TABLE "Company" ADD COLUMN "ice" TEXT;
ALTER TABLE "Company" ADD COLUMN "email" TEXT;

-- Create unique indexes (allow multiple NULLs in Postgres by default)
CREATE UNIQUE INDEX "Company_ice_key" ON "Company"("ice") WHERE "ice" IS NOT NULL;
CREATE UNIQUE INDEX "Company_email_key" ON "Company"("email") WHERE "email" IS NOT NULL;

-- Create PasswordResetToken table
CREATE TABLE "PasswordResetToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");

-- Add foreign key
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;
