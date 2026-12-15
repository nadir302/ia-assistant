-- Migration: 20261215120000_job_criteria (HAND-WRITTEN, ADDITIVE)
-- Structured job criteria: certifications and languages the recruiter
-- requires. Display/matching rows only — these fields never enter the
-- scoring formula (see docs/CV_AI_IMPLEMENTATION_GAP_PLAN.md G-08).
-- Defaults keep every existing row valid; rollback = drop the columns
-- (no data dependency), or simply leave them inert under older code.

-- AlterTable Job
ALTER TABLE "Job" ADD COLUMN     "certifications" TEXT[] NOT NULL DEFAULT '{}',
ADD COLUMN     "languages" TEXT[] NOT NULL DEFAULT '{}';
