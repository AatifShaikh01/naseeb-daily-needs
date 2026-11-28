DROP INDEX IF EXISTS "staff_agency_staff_id_unique";
CREATE UNIQUE INDEX IF NOT EXISTS "staff_staff_id_unique"
  ON "staff" USING btree ("staff_id");
