-- CreateEnum
CREATE TYPE "IngredientSentiment" AS ENUM ('FAVOURITE', 'DISLIKED');

-- AlterTable
ALTER TABLE "user_preferences" ADD COLUMN     "city" TEXT,
ADD COLUMN     "dislikedCategories" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "equipmentCodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "selectedStoreIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "user_ingredient_preferences" (
    "userId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "sentiment" "IngredientSentiment" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_ingredient_preferences_pkey" PRIMARY KEY ("userId","ingredientId")
);

-- CreateIndex
CREATE INDEX "user_ingredient_preferences_userId_sentiment_idx" ON "user_ingredient_preferences"("userId", "sentiment");

-- AddForeignKey
ALTER TABLE "user_ingredient_preferences" ADD CONSTRAINT "user_ingredient_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_ingredient_preferences" ADD CONSTRAINT "user_ingredient_preferences_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
