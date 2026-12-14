-- Migration: 20261214130000_h2_calibration_history (HAND-WRITTEN, NOT EXECUTED)
-- Recruiter calibration (Job), versioned analysis history (AIAnalysis),
-- and structured interview feedback. Additive except dropping the
-- single-row uniqueness on AIAnalysis.applicationId (history preservation).
-- Apply only after review + test on a Neon branch (see docs/H2_3_PLAN.md §6).

-- AlterTable Job
ALTER TABLE "Job" ADD COLUMN     "scoringWeights" JSONB,
ADD COLUMN     "mandatorySkills" TEXT[] NOT NULL DEFAULT '{}',
ADD COLUMN     "calibrationTemplate" TEXT NOT NULL DEFAULT 'default';

-- AlterTable AIAnalysis: from single-row upsert to versioned history
DROP INDEX "AIAnalysis_applicationId_key";
ALTER TABLE "AIAnalysis" ADD COLUMN     "scoringVersion" TEXT NOT NULL DEFAULT '1.0',
ADD COLUMN     "scoringConfig" JSONB;

-- CreateIndex
CREATE INDEX "AIAnalysis_applicationId_createdAt_idx" ON "AIAnalysis"("applicationId", "createdAt");

-- CreateTable InterviewFeedback
CREATE TABLE "InterviewFeedback" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "recruiterId" TEXT NOT NULL,
    "focusArea" TEXT,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InterviewFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InterviewFeedback_applicationId_idx" ON "InterviewFeedback"("applicationId");

-- AddForeignKey
ALTER TABLE "InterviewFeedback" ADD CONSTRAINT "InterviewFeedback_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewFeedback" ADD CONSTRAINT "InterviewFeedback_recruiterId_fkey" FOREIGN KEY ("recruiterId") REFERENCES "RecruiterProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
