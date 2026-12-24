-- CreateTable
CREATE TABLE "AccountLinkingIntent" (
    "id" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'GOOGLE',
    "providerAccountId" TEXT NOT NULL,
    "sessionFingerprint" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountLinkingIntent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccountLinkingIntent_secretHash_key" ON "AccountLinkingIntent"("secretHash");

-- CreateIndex
CREATE INDEX "AccountLinkingIntent_provider_providerAccountId_userId_idx" ON "AccountLinkingIntent"("provider", "providerAccountId", "userId");

-- CreateIndex
CREATE INDEX "AccountLinkingIntent_userId_idx" ON "AccountLinkingIntent"("userId");

-- CreateIndex
CREATE INDEX "AccountLinkingIntent_expiresAt_idx" ON "AccountLinkingIntent"("expiresAt");

-- AddForeignKey
ALTER TABLE "AccountLinkingIntent" ADD CONSTRAINT "AccountLinkingIntent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
