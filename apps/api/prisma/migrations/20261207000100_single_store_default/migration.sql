-- Preserve preferences explicitly saved by existing users.
ALTER TABLE "user_preferences" ALTER COLUMN "allowMultiStore" SET DEFAULT false;
