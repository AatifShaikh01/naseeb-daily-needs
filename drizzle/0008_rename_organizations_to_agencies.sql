DO $$
BEGIN
  IF to_regclass('public.organizations') IS NOT NULL AND to_regclass('public.agencies') IS NULL THEN
    ALTER TABLE "organizations" RENAME TO "agencies";
  END IF;
END $$;
--> statement-breakpoint

DO $$
DECLARE
  target_table text;
  table_names text[] := ARRAY[
    'users', 'staff', 'settings', 'products', 'stock_in', 'sales',
    'sale_items', 'payments', 'customers', 'customer_payments',
    'activity_logs', 'suppliers', 'purchases', 'purchase_items', 'supplier_payments'
  ];
BEGIN
  FOREACH target_table IN ARRAY table_names LOOP
    IF to_regclass('public.' || target_table) IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND information_schema.columns.table_name = target_table
          AND column_name = 'organization_id'
      )
      AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND information_schema.columns.table_name = target_table
          AND column_name = 'agency_id'
      )
    THEN
      EXECUTE format('ALTER TABLE %I RENAME COLUMN organization_id TO agency_id', target_table);
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint

ALTER INDEX IF EXISTS "organizations_slug_unique" RENAME TO "agencies_slug_unique";
ALTER INDEX IF EXISTS "staff_org_staff_id_unique" RENAME TO "staff_agency_staff_id_unique";
DROP INDEX IF EXISTS "staff_agency_staff_id_unique";
CREATE UNIQUE INDEX IF NOT EXISTS "staff_staff_id_unique" ON "staff" USING btree ("staff_id");
ALTER INDEX IF EXISTS "settings_org_key_unique" RENAME TO "settings_agency_key_unique";
--> statement-breakpoint

UPDATE "agencies"
SET "name" = 'Naseeb', "slug" = 'naseeb'
WHERE "slug" = 'primary';
--> statement-breakpoint

DO $$
BEGIN
  IF to_regclass('public.customers') IS NOT NULL THEN
    ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_phone_unique";
    DROP INDEX IF EXISTS "customers_phone_unique";
    CREATE UNIQUE INDEX IF NOT EXISTS "customers_agency_phone_unique"
      ON "customers" USING btree ("agency_id", "phone");
  END IF;
END $$;
--> statement-breakpoint

DO $$
DECLARE
  target_table text;
  table_names text[] := ARRAY[
    'users', 'staff', 'settings', 'products', 'stock_in', 'sales',
    'sale_items', 'payments', 'customers', 'customer_payments',
    'activity_logs', 'suppliers', 'purchases', 'purchase_items', 'supplier_payments'
  ];
BEGIN
  FOREACH target_table IN ARRAY table_names LOOP
    IF to_regclass('public.' || target_table) IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND information_schema.columns.table_name = target_table
          AND column_name = 'agency_id'
      )
      AND NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = target_table || '_agency_id_agencies_id_fk'
      )
    THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE',
        target_table,
        target_table || '_agency_id_agencies_id_fk'
      );
    END IF;
  END LOOP;
END $$;
