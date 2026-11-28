import { config } from "dotenv";
import pg from "pg";

config({ path: ".env.local" });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const { rows } = await pool.query(
    "select id, name, slug, is_active from organizations where lower(name) = 'amar' or lower(slug) = 'amar'",
  );
  const tableNames = [
    "users", "staff", "settings", "products", "stock_in", "sales",
    "sale_items", "payments", "suppliers", "purchases", "purchase_items", "supplier_payments",
  ];
  const { rows: existingTables } = await pool.query(
    "select table_name from information_schema.columns where table_schema='public' and column_name='organization_id'",
  );
  const availableTables = new Set(existingTables.map((row) => row.table_name));
  const results = [];
  for (const agency of rows) {
    const counts = {};
    for (const table of tableNames) {
      if (!availableTables.has(table)) continue;
      const { rows: countRows } = await pool.query(
        `select count(*)::int as count from ${table} where organization_id = $1`,
        [agency.id],
      );
      counts[table] = countRows[0].count;
    }
    results.push({ agency, counts });
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await pool.end();
}
