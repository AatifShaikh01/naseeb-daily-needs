import { and, eq } from "drizzle-orm";

import { db, settings } from "@/db";

/** Configurable low-stock threshold (boxes); database setting overrides the environment default. */
export async function lowStockThreshold(organizationId = 1): Promise<number> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.organizationId, organizationId), eq(settings.key, "low_stock_limit")))
    .limit(1);
  const savedValue = Number(row?.value);
  if (Number.isInteger(savedValue) && savedValue >= 1 && savedValue <= 1_000_000) {
    return savedValue;
  }

  const n = Number(process.env.LOW_STOCK_BOXES);
  return Number.isInteger(n) && n >= 1 && n <= 1_000_000 ? n : 5;
}

/** Delivery packet load sheet default on; setting database me false ho to page skip hota hai. */
export async function isLoadSheetEnabled(organizationId = 1): Promise<boolean> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.organizationId, organizationId), eq(settings.key, "delivery_load_sheet")))
    .limit(1);
  return row?.value !== "off";
}
