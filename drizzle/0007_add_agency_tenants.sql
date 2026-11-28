CREATE TABLE IF NOT EXISTS "organizations" (
  "id" serial PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "organizations_slug_unique" ON "organizations" USING btree ("slug");

INSERT INTO "organizations" ("name", "slug")
VALUES ('Primary Agency', 'primary')
ON CONFLICT ("slug") DO NOTHING;

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "users" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "users" ALTER COLUMN "organization_id" SET NOT NULL;
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_username_unique";
DROP INDEX IF EXISTS "users_username_unique";
CREATE UNIQUE INDEX IF NOT EXISTS "users_username_unique" ON "users" USING btree ("username");

ALTER TABLE "staff" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "staff" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "staff" ALTER COLUMN "organization_id" SET NOT NULL;
DROP INDEX IF EXISTS "staff_staff_id_unique";
CREATE UNIQUE INDEX IF NOT EXISTS "staff_org_staff_id_unique" ON "staff" USING btree ("organization_id", "staff_id");

ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "settings" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "settings" ALTER COLUMN "organization_id" SET NOT NULL;
ALTER TABLE "settings" DROP CONSTRAINT IF EXISTS "settings_key_unique";
DROP INDEX IF EXISTS "settings_key_unique";
CREATE UNIQUE INDEX IF NOT EXISTS "settings_org_key_unique" ON "settings" USING btree ("organization_id", "key");

ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "products" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "products" ALTER COLUMN "organization_id" SET NOT NULL;

ALTER TABLE "stock_in" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "stock_in" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "stock_in" ALTER COLUMN "organization_id" SET NOT NULL;

ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "sales" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "sales" ALTER COLUMN "organization_id" SET NOT NULL;

ALTER TABLE "sale_items" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "sale_items" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "sale_items" ALTER COLUMN "organization_id" SET NOT NULL;

ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "payments" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "payments" ALTER COLUMN "organization_id" SET NOT NULL;

ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "customers" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "customers" ALTER COLUMN "organization_id" SET NOT NULL;

ALTER TABLE "customer_payments" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "customer_payments" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "customer_payments" ALTER COLUMN "organization_id" SET NOT NULL;

ALTER TABLE "activity_logs" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "activity_logs" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "activity_logs" ALTER COLUMN "organization_id" SET NOT NULL;

ALTER TABLE "suppliers" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "suppliers" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "suppliers" ALTER COLUMN "organization_id" SET NOT NULL;

ALTER TABLE "purchases" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "purchases" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "purchases" ALTER COLUMN "organization_id" SET NOT NULL;

ALTER TABLE "purchase_items" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "purchase_items" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "purchase_items" ALTER COLUMN "organization_id" SET NOT NULL;

ALTER TABLE "supplier_payments" ADD COLUMN IF NOT EXISTS "organization_id" integer;
UPDATE "supplier_payments" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "slug" = 'primary') WHERE "organization_id" IS NULL;
ALTER TABLE "supplier_payments" ALTER COLUMN "organization_id" SET NOT NULL;
