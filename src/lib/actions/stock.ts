"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, products, stockIn } from "@/db";
import { todayIST } from "@/lib/dates";
import { requireAdmin } from "@/lib/authorization";
import { firstError, stockBatchSchema, stockEntrySchema } from "@/lib/validation";
import { captureAgencyStockBalances, notifyLowStockTransitions } from "@/lib/push";

export type ActionResult = { error?: string; ok?: boolean; warning?: string };

/** Multi-row Stock In: ek baar me multiple products. Success par toast (no redirect). */
export async function createStockEntriesAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireAdmin();

  const raw = formData.get("entries");
  let entries: unknown = [];
  if (typeof raw === "string" && raw.trim()) {
    try {
      entries = JSON.parse(raw);
    } catch {
      return { error: "Invalid entry data." };
    }
  }

  const parsed = stockBatchSchema.safeParse({
    entryDate: formData.get("entryDate") ?? todayIST(),
    note: String(formData.get("note") ?? "").trim() || null,
    entries,
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  const { entryDate, note, entries: rows } = parsed.data;
  const productIds = [...new Set(rows.map((row) => row.productId))];
  const agencyProducts = productIds.length
    ? await db.select({ id: products.id }).from(products).where(and(eq(products.agencyId, session.agencyId), inArray(products.id, productIds)))
    : [];
  if (agencyProducts.length !== productIds.length) return { error: "One or more products do not belong to this agency." };
  const previousBalances = await captureAgencyStockBalances(session.agencyId, productIds);
  await db.insert(stockIn).values(
    rows.map((r) => ({
      agencyId: session.agencyId,
      entryDate,
      productId: r.productId,
      boxes: r.boxes,
      expiryDate: r.expiryDate || null,
      note: note ?? "",
    })),
  );
  const notificationResult = await notifyLowStockTransitions(session.agencyId, previousBalances);

  revalidatePath("/stock");
  revalidatePath("/stock-in");
  return {
    ok: true,
    ...(notificationResult?.failed ? { warning: "Stock saved, but a low-stock notification could not be delivered." } : {}),
  };
}

/** Single entry edit (dialog se). */
export async function updateStockEntryAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireAdmin();

  const id = Number(formData.get("id") ?? 0);
  if (!id) return { error: "Entry not found." };

  const parsed = stockEntrySchema.safeParse({
    entryDate: formData.get("entryDate"),
    productId: formData.get("productId"),
    boxes: formData.get("boxes"),
    note: String(formData.get("note") ?? "").trim() || null,
    expiryDate: formData.get("expiryDate") ?? "",
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  const { entryDate, productId, boxes, note, expiryDate } = parsed.data;
  const [existingEntry] = await db
    .select({ productId: stockIn.productId })
    .from(stockIn)
    .where(and(eq(stockIn.id, id), eq(stockIn.agencyId, session.agencyId)))
    .limit(1);
  if (!existingEntry) return { error: "Entry not found." };
  const [product] = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.id, productId), eq(products.agencyId, session.agencyId)))
    .limit(1);
  if (!product) return { error: "Product not found in this agency." };
  const previousBalances = await captureAgencyStockBalances(session.agencyId, [existingEntry.productId, productId]);
  await db
    .update(stockIn)
    .set({ entryDate, productId, boxes, expiryDate: expiryDate || null, note: note ?? "" })
    .where(and(eq(stockIn.id, id), eq(stockIn.agencyId, session.agencyId)));
  const notificationResult = await notifyLowStockTransitions(session.agencyId, previousBalances);

  revalidatePath("/stock");
  revalidatePath("/stock-in");
  return {
    ok: true,
    ...(notificationResult?.failed ? { warning: "Stock entry saved, but a low-stock notification could not be delivered." } : {}),
  };
}

export async function deleteStockEntryAction(formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();

  const id = Number(formData.get("id") ?? 0);
  if (!id) return { error: "Invalid entry." };

  const [entry] = await db
    .select({ productId: stockIn.productId })
    .from(stockIn)
    .where(and(eq(stockIn.id, id), eq(stockIn.agencyId, session.agencyId)))
    .limit(1);
  if (!entry) return { error: "Entry not found." };
  const previousBalances = await captureAgencyStockBalances(session.agencyId, [entry.productId]);
  await db.delete(stockIn).where(and(eq(stockIn.id, id), eq(stockIn.agencyId, session.agencyId)));
  const notificationResult = await notifyLowStockTransitions(session.agencyId, previousBalances);

  revalidatePath("/stock");
  revalidatePath("/stock-in");
  if (notificationResult?.failed) return { ok: true, warning: "Stock entry deleted, but a low-stock notification could not be delivered." };
  return { ok: true };
}