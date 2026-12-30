-- Add brand-level onboarding progress fields to Brand.
-- Each brand maintains independent onboarding progress.
-- Existing brands are backfilled as onboarded.
-- New brands start with incomplete onboarding (all fields NULL).

-- AlterTable
ALTER TABLE "Brand" ADD COLUMN "onboardingCompletedAt" TIMESTAMP(3);
ALTER TABLE "Brand" ADD COLUMN "novaPoshtaSkippedAt" TIMESTAMP(3);
ALTER TABLE "Brand" ADD COLUMN "instagramSkippedAt" TIMESTAMP(3);

-- Backfill existing brands so they remain onboarded.
UPDATE "Brand"
SET "onboardingCompletedAt" = "createdAt"
WHERE "onboardingCompletedAt" IS NULL;
