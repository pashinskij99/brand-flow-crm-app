-- CreateTable
CREATE TABLE "oauth_sessions" (
    "sid" VARCHAR NOT NULL,
    "sess" JSON NOT NULL,
    "expire" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "oauth_sessions_pkey" PRIMARY KEY ("sid")
);

-- CreateIndex
CREATE INDEX "oauth_sessions_expire_idx" ON "oauth_sessions"("expire");
