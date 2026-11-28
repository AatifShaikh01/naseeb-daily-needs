"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, stockIn } from "@/db";
import { todayIST } from "@/lib/dates";
import { requireAdmin } from "@/lib/authorization";
import { firstError, stockBatchSchema, stockEntrySchema } from "@/lib/validation";

export type ActionResult = { error?: string; ok?: boolean };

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
  await db.insert(stockIn).values(
    rows.map((r) => ({
      organizationId: session.organizationId,
      entryDate,
      productId: r.productId,
      boxes: r.boxes,
      expiryDate: r.expiryDate || null,
      note: note ?? "",
    })),
  );

  revalidatePath("/stock");
  revalidatePath("/stock-in");
  return { ok: true };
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
  await db
    .update(stockIn)
    .set({ entryDate, productId, boxes, expiryDate: expiryDate || null, note: note ?? "" })
    .where(and(eq(stockIn.id, id), eq(stockIn.organizationId, session.organizationId)));

  revalidatePath("/stock");
  revalidatePath("/stock-in");
  return { ok: true };
}

export async function deleteStockEntryAction(formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();

  const id = Number(formData.get("id") ?? 0);
  if (!id) return { error: "Invalid entry." };

  await db.delete(stockIn).where(and(eq(stockIn.id, id), eq(stockIn.organizationId, session.organizationId)));

  revalidatePath("/stock");
  revalidatePath("/stock-in");
  return { ok: true };
}