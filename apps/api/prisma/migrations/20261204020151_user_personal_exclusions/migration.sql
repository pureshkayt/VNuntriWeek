-- CreateTable
CREATE TABLE "user_personal_exclusions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_personal_exclusions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_personal_exclusions_userId_idx" ON "user_personal_exclusions"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "user_personal_exclusions_userId_text_key" ON "user_personal_exclusions"("userId", "text");

-- AddForeignKey
ALTER TABLE "user_personal_exclusions" ADD CONSTRAINT "user_personal_exclusions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
