-- Add onboardingCompletedAt to User and backfill existing active users.
-- Existing ACTIVE users remain onboarded (backfilled to their createdAt).
-- New users start with incomplete onboarding (NULL).

-- AlterTable
ALTER TABLE "User" ADD COLUMN "onboardingCompletedAt" TIMESTAMP(3);

-- Backfill existing ACTIVE users so they remain onboarded.
UPDATE "User"
SET "onboardingCompletedAt" = "createdAt"
WHERE "status" = 'ACTIVE' AND "onboardingCompletedAt" IS NULL;
