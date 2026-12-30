-- CreateTable
CREATE TABLE "OAuthContinuation" (
    "id" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "invitationTokenHash" TEXT NOT NULL,
    "sessionFingerprint" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OAuthContinuation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OAuthContinuation_secretHash_key" ON "OAuthContinuation"("secretHash");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthContinuation_invitationTokenHash_key" ON "OAuthContinuation"("invitationTokenHash");

-- CreateIndex
CREATE INDEX "OAuthContinuation_sessionFingerprint_idx" ON "OAuthContinuation"("sessionFingerprint");

-- CreateIndex
CREATE INDEX "OAuthContinuation_expiresAt_idx" ON "OAuthContinuation"("expiresAt");
