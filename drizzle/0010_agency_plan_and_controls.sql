ALTER TABLE "agencies"
  ADD COLUMN IF NOT EXISTS "plan_started_at" date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS "plan_expires_at" date,
  ADD COLUMN IF NOT EXISTS "sale_price" numeric(12, 2) NOT NULL DEFAULT '0',
  ADD COLUMN IF NOT EXISTS "annual_maintenance" numeric(12, 2) NOT NULL DEFAULT '0',
  ADD COLUMN IF NOT EXISTS "purchases_enabled" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "reports_enabled" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;

UPDATE "agencies"
SET "plan_started_at" = "created_at"::date
WHERE "created_at" IS NOT NULL;
