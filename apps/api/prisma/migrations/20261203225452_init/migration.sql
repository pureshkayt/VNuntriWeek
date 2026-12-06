-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DELETED');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "ActivityLevel" AS ENUM ('SEDENTARY', 'LIGHT', 'MODERATE', 'HIGH', 'ATHLETE');

-- CreateEnum
CREATE TYPE "JobActivity" AS ENUM ('SEDENTARY', 'MIXED', 'PHYSICAL');

-- CreateEnum
CREATE TYPE "TrainingIntensity" AS ENUM ('LOW', 'MODERATE', 'HIGH');

-- CreateEnum
CREATE TYPE "MealType" AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK');

-- CreateEnum
CREATE TYPE "RecipeCategory" AS ENUM ('BREAKFAST', 'SOUP', 'SALAD', 'MAIN', 'SIDE', 'SNACK', 'DESSERT', 'SAUCE', 'DRINK');

-- CreateEnum
CREATE TYPE "Difficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');

-- CreateEnum
CREATE TYPE "UnitKind" AS ENUM ('MASS', 'VOLUME', 'PIECE', 'OTHER');

-- CreateEnum
CREATE TYPE "StorageClass" AS ENUM ('FRESH_PRODUCE', 'DAIRY', 'MEAT_FISH', 'DRY_GOODS', 'FROZEN', 'CANNED', 'CONDIMENTS', 'OTHER');

-- CreateEnum
CREATE TYPE "Confidence" AS ENUM ('EXACT', 'ESTIMATED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "SourceType" AS ENUM ('DEMO', 'OFFICIAL_API', 'PARTNER_API', 'USER_IMPORT', 'MANUAL', 'DERIVED');

-- CreateEnum
CREATE TYPE "AvailabilityStatus" AS ENUM ('UNKNOWN', 'IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK');

-- CreateEnum
CREATE TYPE "RestrictionKind" AS ENUM ('ALLERGY', 'INTOLERANCE', 'VEGETARIAN', 'VEGAN', 'RELIGIOUS', 'PERSONAL_EXCLUSION', 'MEDICAL');

-- CreateEnum
CREATE TYPE "AllergenSeverity" AS ENUM ('MILD', 'MODERATE', 'SEVERE');

-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "BasketStatus" AS ENUM ('COMPUTED', 'CONFIRMED', 'STALE', 'INFEASIBLE');

-- CreateEnum
CREATE TYPE "JobKind" AS ENUM ('RETAILER_SYNC', 'PRICE_REFRESH', 'PLAN_GENERATION', 'CATALOG_IMPORT');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('INFO', 'WARNING', 'ERROR', 'SUCCESS');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailNormalized" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "displayName" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Moscow',
    "locale" TEXT NOT NULL DEFAULT 'ru-RU',
    "consentVersion" TEXT,
    "consentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "csrfToken" TEXT NOT NULL,
    "userAgent" TEXT,
    "ipHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_records" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ipHash" TEXT,

    CONSTRAINT "consent_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "telegram_accounts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "telegramUserId" BIGINT NOT NULL,
    "botUsername" TEXT NOT NULL,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3),

    CONSTRAINT "telegram_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "birthDate" TIMESTAMP(3) NOT NULL,
    "sex" "Sex" NOT NULL,
    "heightCm" INTEGER,
    "weightKg" DECIMAL(5,2),
    "weightUpdatedAt" TIMESTAMP(3),
    "activityLevel" "ActivityLevel" NOT NULL DEFAULT 'LIGHT',
    "jobActivity" "JobActivity" NOT NULL DEFAULT 'SEDENTARY',
    "trainingPerWeek" INTEGER NOT NULL DEFAULT 0,
    "trainingIntensity" "TrainingIntensity" NOT NULL DEFAULT 'LOW',
    "isPregnantOrLactating" BOOLEAN NOT NULL DEFAULT false,
    "hasChronicDisease" BOOLEAN NOT NULL DEFAULT false,
    "hasEatingDisorderHistory" BOOLEAN NOT NULL DEFAULT false,
    "medicalNote" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_preferences" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "goals" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "cuisines" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "spiceLevel" INTEGER NOT NULL DEFAULT 1,
    "varietyLevel" INTEGER NOT NULL DEFAULT 4,
    "maxCookMinutesPerMeal" INTEGER NOT NULL DEFAULT 45,
    "maxCookMinutesPerDay" INTEGER NOT NULL DEFAULT 120,
    "complexityAllowance" TEXT[] DEFAULT ARRAY['EASY', 'MEDIUM']::TEXT[],
    "maxRepeatSameRecipePerWeek" INTEGER NOT NULL DEFAULT 2,
    "householdSize" INTEGER NOT NULL DEFAULT 1,
    "mealsPerDay" INTEGER NOT NULL DEFAULT 3,
    "useBreakfast" BOOLEAN NOT NULL DEFAULT true,
    "useLunch" BOOLEAN NOT NULL DEFAULT true,
    "useDinner" BOOLEAN NOT NULL DEFAULT true,
    "useSnacks" BOOLEAN NOT NULL DEFAULT true,
    "batchCooking" BOOLEAN NOT NULL DEFAULT false,
    "weeklyBudgetKopecks" INTEGER NOT NULL DEFAULT 600000,
    "budgetPerPerson" BOOLEAN NOT NULL DEFAULT false,
    "allowMultiStore" BOOLEAN NOT NULL DEFAULT true,
    "includeDeliveryInBudget" BOOLEAN NOT NULL DEFAULT true,
    "preferredRetailers" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "onboardingStep" INTEGER NOT NULL DEFAULT 0,
    "onboardingCompletedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_favourites" (
    "userId" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recipe_favourites_pkey" PRIMARY KEY ("userId","recipeId")
);

-- CreateTable
CREATE TABLE "recipe_exclusions" (
    "userId" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "reason" TEXT,

    CONSTRAINT "recipe_exclusions_pkey" PRIMARY KEY ("userId","recipeId")
);

-- CreateTable
CREATE TABLE "dietary_restrictions" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "kind" "RestrictionKind" NOT NULL,
    "isHard" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,

    CONSTRAINT "dietary_restrictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_dietary_restrictions" (
    "userId" TEXT NOT NULL,
    "restrictionId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_dietary_restrictions_pkey" PRIMARY KEY ("userId","restrictionId")
);

-- CreateTable
CREATE TABLE "allergens" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,

    CONSTRAINT "allergens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_allergens" (
    "userId" TEXT NOT NULL,
    "allergenId" TEXT NOT NULL,
    "severity" "AllergenSeverity" NOT NULL DEFAULT 'SEVERE',
    "note" TEXT,

    CONSTRAINT "user_allergens_pkey" PRIMARY KEY ("userId","allergenId")
);

-- CreateTable
CREATE TABLE "user_pantry_items" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "quantityGrams" INTEGER NOT NULL,
    "expiryDate" TIMESTAMP(3),
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_pantry_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "kind" "UnitKind" NOT NULL,
    "gramsEquivalent" DECIMAL(12,4),
    "mlEquivalent" DECIMAL(12,4),

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingredients" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "storageClass" "StorageClass" NOT NULL DEFAULT 'OTHER',
    "defaultUnitId" TEXT NOT NULL,
    "isCompleteProtein" BOOLEAN NOT NULL DEFAULT false,
    "nutritionKnown" BOOLEAN NOT NULL DEFAULT false,
    "compositionKnown" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingredient_nutrition" (
    "ingredientId" TEXT NOT NULL,
    "perBase" INTEGER NOT NULL DEFAULT 100,
    "kcal" INTEGER NOT NULL,
    "proteinG" DECIMAL(6,2) NOT NULL,
    "fatG" DECIMAL(6,2) NOT NULL,
    "carbsG" DECIMAL(6,2) NOT NULL,
    "fiberG" DECIMAL(6,2),
    "sugarG" DECIMAL(6,2),
    "saturatedFatG" DECIMAL(6,2),
    "saltG" DECIMAL(6,2),
    "confidence" "Confidence" NOT NULL DEFAULT 'ESTIMATED',
    "sourceName" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ingredient_nutrition_pkey" PRIMARY KEY ("ingredientId")
);

-- CreateTable
CREATE TABLE "ingredient_allergens" (
    "ingredientId" TEXT NOT NULL,
    "allergenId" TEXT NOT NULL,
    "isPossibleTrace" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ingredient_allergens_pkey" PRIMARY KEY ("ingredientId","allergenId")
);

-- CreateTable
CREATE TABLE "tags" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipes" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "titleRu" TEXT NOT NULL,
    "descriptionRu" TEXT NOT NULL,
    "category" "RecipeCategory" NOT NULL,
    "cuisine" TEXT NOT NULL,
    "servingsDefault" INTEGER NOT NULL,
    "cookMinutes" INTEGER NOT NULL,
    "prepMinutes" INTEGER NOT NULL,
    "difficulty" "Difficulty" NOT NULL DEFAULT 'EASY',
    "isVegetarian" BOOLEAN NOT NULL DEFAULT false,
    "isVegan" BOOLEAN NOT NULL DEFAULT false,
    "nutritionKnown" BOOLEAN NOT NULL DEFAULT false,
    "imageKey" TEXT,
    "sourceNote" TEXT NOT NULL DEFAULT 'MANUAL',
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recipes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_ingredients" (
    "id" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "quantity" DECIMAL(10,3) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isOptional" BOOLEAN NOT NULL DEFAULT false,
    "isMain" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "substituteGroup" TEXT,

    CONSTRAINT "recipe_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_substitutions" (
    "id" TEXT NOT NULL,
    "recipeIngredientId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "ratioToGrams" DECIMAL(10,3),
    "note" TEXT,

    CONSTRAINT "recipe_substitutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_tags" (
    "recipeId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,

    CONSTRAINT "recipe_tags_pkey" PRIMARY KEY ("recipeId","tagId")
);

-- CreateTable
CREATE TABLE "recipe_equipment" (
    "recipeId" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,

    CONSTRAINT "recipe_equipment_pkey" PRIMARY KEY ("recipeId","equipmentId")
);

-- CreateTable
CREATE TABLE "recipe_steps" (
    "id" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "textRu" TEXT NOT NULL,
    "minutes" INTEGER,

    CONSTRAINT "recipe_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retailers" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "adapterKey" TEXT NOT NULL,
    "providerKind" "SourceType" NOT NULL DEFAULT 'DEMO',
    "baseUrl" TEXT,
    "requiresApiKey" BOOLEAN NOT NULL DEFAULT false,
    "deliveryFeeKopecks" INTEGER,
    "minOrderKopecks" INTEGER,
    "deliveryAvailable" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncAt" TIMESTAMP(3),
    "syncStatus" "JobStatus",
    "configJson" JSONB,

    CONSTRAINT "retailers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retailer_stores" (
    "id" TEXT NOT NULL,
    "retailerId" TEXT NOT NULL,
    "externalStoreId" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "region" TEXT,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "retailer_stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retailer_products" (
    "id" TEXT NOT NULL,
    "retailerId" TEXT NOT NULL,
    "storeId" TEXT,
    "externalProductId" TEXT NOT NULL,
    "titleRu" TEXT NOT NULL,
    "brand" TEXT,
    "category" TEXT NOT NULL,
    "barcode" TEXT,
    "unitId" TEXT NOT NULL,
    "packageQuantity" DECIMAL(10,3) NOT NULL,
    "packageGrams" INTEGER,
    "packageMl" INTEGER,
    "compositionRu" TEXT,
    "compositionKnown" BOOLEAN NOT NULL DEFAULT false,
    "nutritionKnown" BOOLEAN NOT NULL DEFAULT false,
    "allergensKnown" BOOLEAN NOT NULL DEFAULT false,
    "sourceType" "SourceType" NOT NULL DEFAULT 'DEMO',
    "sourceName" TEXT NOT NULL,
    "imageUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "retailer_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_prices" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "storeId" TEXT,
    "priceKopecks" INTEGER NOT NULL,
    "oldPriceKopecks" INTEGER,
    "discountPercent" INTEGER,
    "promoNote" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'RUB',
    "regionCode" TEXT,
    "sourceType" "SourceType" NOT NULL DEFAULT 'DEMO',
    "sourceName" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "staleAfterHours" INTEGER NOT NULL DEFAULT 48,
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "product_prices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_availability" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "storeId" TEXT,
    "status" "AvailabilityStatus" NOT NULL DEFAULT 'UNKNOWN',
    "quantityHint" INTEGER,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "sourceType" "SourceType" NOT NULL DEFAULT 'DEMO',
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_availability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_nutrition" (
    "productId" TEXT NOT NULL,
    "perBase" INTEGER NOT NULL DEFAULT 100,
    "kcal" INTEGER NOT NULL,
    "proteinG" DECIMAL(6,2) NOT NULL,
    "fatG" DECIMAL(6,2) NOT NULL,
    "carbsG" DECIMAL(6,2) NOT NULL,
    "confidence" "Confidence" NOT NULL DEFAULT 'ESTIMATED',
    "sourceName" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_nutrition_pkey" PRIMARY KEY ("productId")
);

-- CreateTable
CREATE TABLE "product_allergens" (
    "productId" TEXT NOT NULL,
    "allergenId" TEXT NOT NULL,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "product_allergens_pkey" PRIMARY KEY ("productId","allergenId")
);

-- CreateTable
CREATE TABLE "ingredient_product_links" (
    "id" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "matchScore" DECIMAL(4,3) NOT NULL DEFAULT 1,
    "note" TEXT,

    CONSTRAINT "ingredient_product_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog_sync_runs" (
    "id" TEXT NOT NULL,
    "retailerId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "sourceType" "SourceType" NOT NULL DEFAULT 'DEMO',
    "productsSeen" INTEGER NOT NULL DEFAULT 0,
    "pricesSeen" INTEGER NOT NULL DEFAULT 0,
    "errorText" TEXT,

    CONSTRAINT "catalog_sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_plans" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "PlanStatus" NOT NULL DEFAULT 'DRAFT',
    "startDate" DATE NOT NULL,
    "daysCount" INTEGER NOT NULL DEFAULT 7,
    "householdSize" INTEGER NOT NULL DEFAULT 1,
    "budgetKopecks" INTEGER NOT NULL,
    "usesDemoCatalog" BOOLEAN NOT NULL DEFAULT false,
    "inputChecksum" TEXT NOT NULL,
    "nutritionTarget" JSONB,
    "safetyNotices" JSONB NOT NULL DEFAULT '[]',
    "optimizationMeta" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "meal_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_plan_days" (
    "id" TEXT NOT NULL,
    "mealPlanId" TEXT NOT NULL,
    "dayIndex" INTEGER NOT NULL,
    "date" DATE NOT NULL,

    CONSTRAINT "meal_plan_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planned_meals" (
    "id" TEXT NOT NULL,
    "mealPlanId" TEXT NOT NULL,
    "dayId" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "mealType" "MealType" NOT NULL,
    "servings" INTEGER NOT NULL,
    "isManual" BOOLEAN NOT NULL DEFAULT false,
    "manualAt" TIMESTAMP(3),
    "excludeReason" TEXT,

    CONSTRAINT "planned_meals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_substitutions" (
    "id" TEXT NOT NULL,
    "plannedMealId" TEXT NOT NULL,
    "recipeIngredientId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meal_substitutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shopping_baskets" (
    "id" TEXT NOT NULL,
    "mealPlanId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "BasketStatus" NOT NULL DEFAULT 'COMPUTED',
    "totalKopecks" INTEGER NOT NULL,
    "productsKopecks" INTEGER NOT NULL,
    "deliveryKopecks" INTEGER NOT NULL,
    "budgetKopecks" INTEGER NOT NULL,
    "isFeasible" BOOLEAN NOT NULL,
    "usesDemoCatalog" BOOLEAN NOT NULL DEFAULT false,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "meta" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "shopping_baskets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "basket_items" (
    "id" TEXT NOT NULL,
    "basketId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "retailerId" TEXT NOT NULL,
    "storeId" TEXT,
    "packages" INTEGER NOT NULL,
    "unitPriceKopecks" INTEGER NOT NULL,
    "lineTotalKopecks" INTEGER NOT NULL,
    "requiredGrams" INTEGER NOT NULL,
    "purchasedGrams" INTEGER NOT NULL,
    "leftoverGrams" INTEGER NOT NULL,
    "fromPantry" BOOLEAN NOT NULL DEFAULT false,
    "reason" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "basket_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "basket_store_summaries" (
    "id" TEXT NOT NULL,
    "basketId" TEXT NOT NULL,
    "retailerId" TEXT NOT NULL,
    "subtotalKopecks" INTEGER NOT NULL,
    "deliveryKopecks" INTEGER NOT NULL,
    "minOrderKopecks" INTEGER NOT NULL,
    "minOrderMet" BOOLEAN NOT NULL,
    "itemCount" INTEGER NOT NULL,

    CONSTRAINT "basket_store_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shopping_lists" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mealPlanId" TEXT,
    "basketId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "shopping_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shopping_list_items" (
    "id" TEXT NOT NULL,
    "listId" TEXT NOT NULL,
    "basketItemId" TEXT,
    "productId" TEXT,
    "nameRu" TEXT NOT NULL,
    "quantityText" TEXT NOT NULL,
    "neededForRecipes" JSONB NOT NULL DEFAULT '[]',
    "isChecked" BOOLEAN NOT NULL DEFAULT false,
    "checkedAt" TIMESTAMP(3),
    "isExcluded" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "shopping_list_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "background_jobs" (
    "id" TEXT NOT NULL,
    "kind" "JobKind" NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "payload" JSONB NOT NULL DEFAULT '{}',
    "result" JSONB,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "errorText" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "background_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "ipHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "NotificationKind" NOT NULL DEFAULT 'INFO',
    "titleRu" TEXT NOT NULL,
    "bodyRu" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_emailNormalized_key" ON "users"("emailNormalized");

-- CreateIndex
CREATE INDEX "users_status_idx" ON "users"("status");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");

-- CreateIndex
CREATE INDEX "sessions_expiresAt_idx" ON "sessions"("expiresAt");

-- CreateIndex
CREATE INDEX "consent_records_userId_idx" ON "consent_records"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "telegram_accounts_userId_key" ON "telegram_accounts"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "telegram_accounts_telegramUserId_key" ON "telegram_accounts"("telegramUserId");

-- CreateIndex
CREATE UNIQUE INDEX "user_profiles_userId_key" ON "user_profiles"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "user_preferences_userId_key" ON "user_preferences"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "dietary_restrictions_code_key" ON "dietary_restrictions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "allergens_code_key" ON "allergens"("code");

-- CreateIndex
CREATE INDEX "user_pantry_items_userId_ingredientId_idx" ON "user_pantry_items"("userId", "ingredientId");

-- CreateIndex
CREATE UNIQUE INDEX "units_code_key" ON "units"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ingredients_code_key" ON "ingredients"("code");

-- CreateIndex
CREATE INDEX "ingredients_category_idx" ON "ingredients"("category");

-- CreateIndex
CREATE UNIQUE INDEX "tags_code_key" ON "tags"("code");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_code_key" ON "equipment"("code");

-- CreateIndex
CREATE UNIQUE INDEX "recipes_slug_key" ON "recipes"("slug");

-- CreateIndex
CREATE INDEX "recipes_category_isPublished_idx" ON "recipes"("category", "isPublished");

-- CreateIndex
CREATE INDEX "recipes_cuisine_idx" ON "recipes"("cuisine");

-- CreateIndex
CREATE INDEX "recipe_ingredients_recipeId_idx" ON "recipe_ingredients"("recipeId");

-- CreateIndex
CREATE INDEX "recipe_ingredients_ingredientId_idx" ON "recipe_ingredients"("ingredientId");

-- CreateIndex
CREATE INDEX "recipe_substitutions_recipeIngredientId_idx" ON "recipe_substitutions"("recipeIngredientId");

-- CreateIndex
CREATE INDEX "recipe_steps_recipeId_position_idx" ON "recipe_steps"("recipeId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "retailers_code_key" ON "retailers"("code");

-- CreateIndex
CREATE INDEX "retailer_stores_city_idx" ON "retailer_stores"("city");

-- CreateIndex
CREATE UNIQUE INDEX "retailer_stores_retailerId_externalStoreId_key" ON "retailer_stores"("retailerId", "externalStoreId");

-- CreateIndex
CREATE INDEX "retailer_products_retailerId_category_idx" ON "retailer_products"("retailerId", "category");

-- CreateIndex
CREATE INDEX "retailer_products_barcode_idx" ON "retailer_products"("barcode");

-- CreateIndex
CREATE UNIQUE INDEX "retailer_products_retailerId_externalProductId_key" ON "retailer_products"("retailerId", "externalProductId");

-- CreateIndex
CREATE INDEX "product_prices_productId_isCurrent_idx" ON "product_prices"("productId", "isCurrent");

-- CreateIndex
CREATE INDEX "product_prices_productId_fetchedAt_idx" ON "product_prices"("productId", "fetchedAt");

-- CreateIndex
CREATE INDEX "product_availability_productId_checkedAt_idx" ON "product_availability"("productId", "checkedAt");

-- CreateIndex
CREATE INDEX "ingredient_product_links_ingredientId_idx" ON "ingredient_product_links"("ingredientId");

-- CreateIndex
CREATE UNIQUE INDEX "ingredient_product_links_ingredientId_productId_key" ON "ingredient_product_links"("ingredientId", "productId");

-- CreateIndex
CREATE INDEX "catalog_sync_runs_retailerId_startedAt_idx" ON "catalog_sync_runs"("retailerId", "startedAt");

-- CreateIndex
CREATE INDEX "meal_plans_userId_status_createdAt_idx" ON "meal_plans"("userId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "meal_plan_days_mealPlanId_dayIndex_key" ON "meal_plan_days"("mealPlanId", "dayIndex");

-- CreateIndex
CREATE INDEX "planned_meals_mealPlanId_dayId_idx" ON "planned_meals"("mealPlanId", "dayId");

-- CreateIndex
CREATE INDEX "planned_meals_recipeId_idx" ON "planned_meals"("recipeId");

-- CreateIndex
CREATE INDEX "meal_substitutions_plannedMealId_idx" ON "meal_substitutions"("plannedMealId");

-- CreateIndex
CREATE INDEX "shopping_baskets_mealPlanId_idx" ON "shopping_baskets"("mealPlanId");

-- CreateIndex
CREATE INDEX "shopping_baskets_userId_computedAt_idx" ON "shopping_baskets"("userId", "computedAt");

-- CreateIndex
CREATE INDEX "basket_items_basketId_idx" ON "basket_items"("basketId");

-- CreateIndex
CREATE INDEX "basket_items_productId_idx" ON "basket_items"("productId");

-- CreateIndex
CREATE INDEX "basket_store_summaries_basketId_idx" ON "basket_store_summaries"("basketId");

-- CreateIndex
CREATE INDEX "shopping_lists_userId_createdAt_idx" ON "shopping_lists"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "shopping_list_items_listId_idx" ON "shopping_list_items"("listId");

-- CreateIndex
CREATE UNIQUE INDEX "background_jobs_idempotencyKey_key" ON "background_jobs"("idempotencyKey");

-- CreateIndex
CREATE INDEX "background_jobs_status_runAt_idx" ON "background_jobs"("status", "runAt");

-- CreateIndex
CREATE INDEX "audit_logs_entity_entityId_idx" ON "audit_logs"("entity", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "notifications_userId_readAt_idx" ON "notifications"("userId", "readAt");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "telegram_accounts" ADD CONSTRAINT "telegram_accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_favourites" ADD CONSTRAINT "recipe_favourites_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_favourites" ADD CONSTRAINT "recipe_favourites_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_exclusions" ADD CONSTRAINT "recipe_exclusions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_exclusions" ADD CONSTRAINT "recipe_exclusions_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_dietary_restrictions" ADD CONSTRAINT "user_dietary_restrictions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_dietary_restrictions" ADD CONSTRAINT "user_dietary_restrictions_restrictionId_fkey" FOREIGN KEY ("restrictionId") REFERENCES "dietary_restrictions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_allergens" ADD CONSTRAINT "user_allergens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_allergens" ADD CONSTRAINT "user_allergens_allergenId_fkey" FOREIGN KEY ("allergenId") REFERENCES "allergens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_pantry_items" ADD CONSTRAINT "user_pantry_items_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_pantry_items" ADD CONSTRAINT "user_pantry_items_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_defaultUnitId_fkey" FOREIGN KEY ("defaultUnitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredient_nutrition" ADD CONSTRAINT "ingredient_nutrition_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredient_allergens" ADD CONSTRAINT "ingredient_allergens_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredient_allergens" ADD CONSTRAINT "ingredient_allergens_allergenId_fkey" FOREIGN KEY ("allergenId") REFERENCES "allergens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_substitutions" ADD CONSTRAINT "recipe_substitutions_recipeIngredientId_fkey" FOREIGN KEY ("recipeIngredientId") REFERENCES "recipe_ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_substitutions" ADD CONSTRAINT "recipe_substitutions_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_tags" ADD CONSTRAINT "recipe_tags_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_tags" ADD CONSTRAINT "recipe_tags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_equipment" ADD CONSTRAINT "recipe_equipment_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_equipment" ADD CONSTRAINT "recipe_equipment_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_steps" ADD CONSTRAINT "recipe_steps_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retailer_stores" ADD CONSTRAINT "retailer_stores_retailerId_fkey" FOREIGN KEY ("retailerId") REFERENCES "retailers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retailer_products" ADD CONSTRAINT "retailer_products_retailerId_fkey" FOREIGN KEY ("retailerId") REFERENCES "retailers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retailer_products" ADD CONSTRAINT "retailer_products_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "retailer_stores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retailer_products" ADD CONSTRAINT "retailer_products_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_productId_fkey" FOREIGN KEY ("productId") REFERENCES "retailer_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "retailer_stores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_availability" ADD CONSTRAINT "product_availability_productId_fkey" FOREIGN KEY ("productId") REFERENCES "retailer_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_availability" ADD CONSTRAINT "product_availability_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "retailer_stores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_nutrition" ADD CONSTRAINT "product_nutrition_productId_fkey" FOREIGN KEY ("productId") REFERENCES "retailer_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_allergens" ADD CONSTRAINT "product_allergens_productId_fkey" FOREIGN KEY ("productId") REFERENCES "retailer_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_allergens" ADD CONSTRAINT "product_allergens_allergenId_fkey" FOREIGN KEY ("allergenId") REFERENCES "allergens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredient_product_links" ADD CONSTRAINT "ingredient_product_links_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredient_product_links" ADD CONSTRAINT "ingredient_product_links_productId_fkey" FOREIGN KEY ("productId") REFERENCES "retailer_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog_sync_runs" ADD CONSTRAINT "catalog_sync_runs_retailerId_fkey" FOREIGN KEY ("retailerId") REFERENCES "retailers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_plans" ADD CONSTRAINT "meal_plans_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_plan_days" ADD CONSTRAINT "meal_plan_days_mealPlanId_fkey" FOREIGN KEY ("mealPlanId") REFERENCES "meal_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_meals" ADD CONSTRAINT "planned_meals_mealPlanId_fkey" FOREIGN KEY ("mealPlanId") REFERENCES "meal_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_meals" ADD CONSTRAINT "planned_meals_dayId_fkey" FOREIGN KEY ("dayId") REFERENCES "meal_plan_days"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_meals" ADD CONSTRAINT "planned_meals_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "recipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_substitutions" ADD CONSTRAINT "meal_substitutions_plannedMealId_fkey" FOREIGN KEY ("plannedMealId") REFERENCES "planned_meals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_substitutions" ADD CONSTRAINT "meal_substitutions_recipeIngredientId_fkey" FOREIGN KEY ("recipeIngredientId") REFERENCES "recipe_ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_substitutions" ADD CONSTRAINT "meal_substitutions_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_baskets" ADD CONSTRAINT "shopping_baskets_mealPlanId_fkey" FOREIGN KEY ("mealPlanId") REFERENCES "meal_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_baskets" ADD CONSTRAINT "shopping_baskets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "basket_items" ADD CONSTRAINT "basket_items_basketId_fkey" FOREIGN KEY ("basketId") REFERENCES "shopping_baskets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "basket_items" ADD CONSTRAINT "basket_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "retailer_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "basket_store_summaries" ADD CONSTRAINT "basket_store_summaries_basketId_fkey" FOREIGN KEY ("basketId") REFERENCES "shopping_baskets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_mealPlanId_fkey" FOREIGN KEY ("mealPlanId") REFERENCES "meal_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_basketId_fkey" FOREIGN KEY ("basketId") REFERENCES "shopping_baskets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_listId_fkey" FOREIGN KEY ("listId") REFERENCES "shopping_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_basketItemId_fkey" FOREIGN KEY ("basketItemId") REFERENCES "basket_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "retailer_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
