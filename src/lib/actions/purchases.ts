"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { db, products, purchases, purchaseItems, stockIn, supplierPayments, suppliers } from "@/db";
import { todayIST } from "@/lib/dates";
import { firstError, purchaseSchema, supplierPaymentSchema, supplierSchema } from "@/lib/validation";
import { isAgencyModuleEnabled, requireAdmin } from "@/lib/authorization";
import { captureAgencyStockBalances, notifyLowStockTransitions } from "@/lib/push";

export type ActionResult = { error?: string; ok?: boolean; warning?: string };

/** Supplier add — naam + optional phone. */
export async function createSupplierAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireAdmin();
  if (!(await isAgencyModuleEnabled(session.agencyId, "purchases"))) return { error: "Purchases module is disabled for this agency." };

  const parsed = supplierSchema.safeParse({
    name: formData.get("name"),
    phone: String(formData.get("phone") ?? "").trim() || null,
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  await db.insert(suppliers).values({
    agencyId: session.agencyId,
    name: parsed.data.name.trim(),
    phone: parsed.data.phone ?? null,
  });

  revalidatePath("/purchases");
  return { ok: true };
}

type ParsedPItem = { productId: number; boxes: number; ratePerBox: number };

function parseItems(raw: FormDataEntryValue | null): ParsedPItem[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Purchase create — purchase + items + stock-in (+ supplier payment if paid/partial). */
export async function createPurchaseAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireAdmin();
  if (!(await isAgencyModuleEnabled(session.agencyId, "purchases"))) return { error: "Purchases module is disabled for this agency." };

  const items = parseItems(formData.get("items"));
  const parsed = purchaseSchema.safeParse({
    entryDate: formData.get("entryDate") ?? todayIST(),
    supplierId: formData.get("supplierId"),
    direction: formData.get("direction") ?? "in",
    paymentStatus: formData.get("paymentStatus") ?? "pending",
    paidAmount: formData.get("paidAmount") ?? 0,
    note: String(formData.get("note") ?? "").trim() || null,
    items,
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  const { entryDate, supplierId, direction, paymentStatus, paidAmount, note, items: parsedItems } = parsed.data;
  const [supplier] = await db
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(and(eq(suppliers.id, supplierId), eq(suppliers.agencyId, session.agencyId)))
    .limit(1);
  if (!supplier) return { error: "Select a supplier from this agency." };
  const productIds = [...new Set(parsedItems.map((item) => item.productId))];
  const agencyProducts = productIds.length
    ? await db.select({ id: products.id }).from(products).where(and(eq(products.agencyId, session.agencyId), inArray(products.id, productIds)))
    : [];
  if (agencyProducts.length !== productIds.length) return { error: "One or more products do not belong to this agency." };
  const previousBalances = direction === "return"
    ? await captureAgencyStockBalances(session.agencyId, productIds)
    : new Map<number, number>();
  const sign = direction === "return" ? -1 : 1;
  const total = parsedItems.reduce((s, it) => s + it.boxes * it.ratePerBox, 0);
  const totalRounded = sign * (Math.round(total * 100) / 100);
  /* Returns: totalAmount is already negative, so it adjusts the supplier
   * balance directly. Keep paid at 0 — otherwise the return credit gets
   * cancelled out and a phantom "payment" row is created. */
  const paid =
    direction === "return"
      ? 0
      : paymentStatus === "paid"
        ? totalRounded
        : paymentStatus === "pending"
          ? 0
          : Math.round(Math.min(Math.max(Number(paidAmount), 0), Math.abs(totalRounded)) * 100) / 100 * Math.sign(totalRounded || 1);

  const [row] = await db
    .insert(purchases)
    .values({
      agencyId: session.agencyId,
      entryDate,
      supplierId,
      direction,
      totalAmount: totalRounded.toFixed(2),
      paidAmount: paid.toFixed(2),
      note: note ?? "",
    })
    .returning({ id: purchases.id });

  await db.insert(purchaseItems).values(
    parsedItems.map((it) => ({
      purchaseId: row.id,
      agencyId: session.agencyId,
      productId: it.productId,
      boxes: sign * it.boxes,
      ratePerBox: it.ratePerBox.toFixed(2),
    })),
  );

  /* The purchased goods must also land in stock_in — otherwise the Daily
   * Report, Stock page and sale-form stock limits never see them.
   * direction "in" adds boxes, "return" removes them (negative boxes). */
  const [supplierRow] = await db
    .select({ name: suppliers.name })
    .from(suppliers)
    .where(and(eq(suppliers.id, supplierId), eq(suppliers.agencyId, session.agencyId)));
  await db.insert(stockIn).values(
    parsedItems.map((it) => ({
      entryDate,
      agencyId: session.agencyId,
      productId: it.productId,
      boxes: sign * it.boxes,
      note: `Purchase #${row.id} · ${supplierRow?.name ?? "Supplier"}`,
    })),
  );
  const notificationResult = await notifyLowStockTransitions(session.agencyId, previousBalances);

  if (paid !== 0) {
    await db.insert(supplierPayments).values({
      purchaseId: row.id,
      agencyId: session.agencyId,
      supplierId,
      amount: Math.abs(paid).toFixed(2),
      paidOn: entryDate,
      mode: "cash",
      note: paymentStatus === "paid" ? "Paid in full" : "Part payment",
    });
  }

  revalidatePath("/purchases");
  revalidatePath("/stock");
  revalidatePath("/stock-in");
  return {
    ok: true,
    ...(notificationResult?.failed ? { warning: "Purchase saved, but a low-stock notification could not be delivered." } : {}),
  };
}

/** Purchase edit — purchase fields update + items replace + stock-in sync. */
export async function updatePurchaseAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireAdmin();
  if (!(await isAgencyModuleEnabled(session.agencyId, "purchases"))) return { error: "Purchases module is disabled for this agency." };

  const id = Number(formData.get("id") ?? 0);
  if (!id) return { error: "Purchase not found." };

  const items = parseItems(formData.get("items"));
  const parsed = purchaseSchema.safeParse({
    entryDate: formData.get("entryDate") ?? todayIST(),
    supplierId: formData.get("supplierId"),
    direction: formData.get("direction") ?? "in",
    paymentStatus: formData.get("paymentStatus") ?? "pending",
    paidAmount: formData.get("paidAmount") ?? 0,
    note: String(formData.get("note") ?? "").trim() || null,
    items,
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  const { entryDate, supplierId, direction, paymentStatus, paidAmount, note, items: parsedItems } = parsed.data;
  const [existingPurchase] = await db
    .select({ id: purchases.id })
    .from(purchases)
    .where(and(eq(purchases.id, id), eq(purchases.agencyId, session.agencyId)))
    .limit(1);
  if (!existingPurchase) return { error: "Purchase not found." };
  const oldItems = await db
    .select({ productId: purchaseItems.productId })
    .from(purchaseItems)
    .where(and(eq(purchaseItems.purchaseId, id), eq(purchaseItems.agencyId, session.agencyId)));
  const [supplier] = await db
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(and(eq(suppliers.id, supplierId), eq(suppliers.agencyId, session.agencyId)))
    .limit(1);
  if (!supplier) return { error: "Select a supplier from this agency." };
  const productIds = [...new Set(parsedItems.map((item) => item.productId))];
  const agencyProducts = productIds.length
    ? await db.select({ id: products.id }).from(products).where(and(eq(products.agencyId, session.agencyId), inArray(products.id, productIds)))
    : [];
  if (agencyProducts.length !== productIds.length) return { error: "One or more products do not belong to this agency." };
  const previousBalances = await captureAgencyStockBalances(session.agencyId, [
    ...oldItems.map((item) => item.productId),
    ...productIds,
  ]);
  const sign = direction === "return" ? -1 : 1;
  const total = parsedItems.reduce((s, it) => s + it.boxes * it.ratePerBox, 0);
  const totalRounded = sign * (Math.round(total * 100) / 100);
  const paid =
    direction === "return"
      ? 0
      : paymentStatus === "paid"
        ? totalRounded
        : paymentStatus === "pending"
          ? 0
          : Math.round(Math.min(Math.max(Number(paidAmount), 0), Math.abs(totalRounded)) * 100) / 100 * Math.sign(totalRounded || 1);

  await db
    .update(purchases)
    .set({
      entryDate,
      supplierId,
      direction,
      totalAmount: totalRounded.toFixed(2),
      paidAmount: paid.toFixed(2),
      note: note ?? "",
    })
    .where(and(eq(purchases.id, id), eq(purchases.agencyId, session.agencyId)));

  // Replace items
  await db.delete(purchaseItems).where(and(eq(purchaseItems.purchaseId, id), eq(purchaseItems.agencyId, session.agencyId)));
  await db.insert(purchaseItems).values(
    parsedItems.map((it) => ({
      purchaseId: id,
      agencyId: session.agencyId,
      productId: it.productId,
      boxes: sign * it.boxes,
      ratePerBox: it.ratePerBox.toFixed(2),
    })),
  );

  // Sync stock_in — remove old entries for this purchase, re-insert new ones
  const [supplierRow] = await db
    .select({ name: suppliers.name })
    .from(suppliers)
    .where(and(eq(suppliers.id, supplierId), eq(suppliers.agencyId, session.agencyId)));
  await db.delete(stockIn).where(
    and(eq(stockIn.agencyId, session.agencyId), sql`${stockIn.note} LIKE ${`Purchase #${id} · %`}`),
  );
  await db.insert(stockIn).values(
    parsedItems.map((it) => ({
      entryDate,
      agencyId: session.agencyId,
      productId: it.productId,
      boxes: sign * it.boxes,
      note: `Purchase #${id} · ${supplierRow?.name ?? "Supplier"}`,
    })),
  );
  const notificationResult = await notifyLowStockTransitions(session.agencyId, previousBalances);

  // Payments sync — mirror sale edit logic
  const autoNotes = ["Paid in full", "Part payment"];
  const existing = await db
    .select({ amount: supplierPayments.amount, note: supplierPayments.note })
    .from(supplierPayments)
    .where(and(eq(supplierPayments.purchaseId, id), eq(supplierPayments.agencyId, session.agencyId)));
  const manualSum = existing
    .filter((p) => !autoNotes.includes(p.note))
    .reduce((s, p) => s + Number(p.amount), 0);
  await db
    .delete(supplierPayments)
    .where(and(eq(supplierPayments.purchaseId, id), eq(supplierPayments.agencyId, session.agencyId), inArray(supplierPayments.note, autoNotes)));
  const autoAmount = Math.max(0, Math.round((paid - manualSum) * 100) / 100);
  if (autoAmount > 0) {
    await db.insert(supplierPayments).values({
      purchaseId: id,
      agencyId: session.agencyId,
      supplierId,
      amount: autoAmount.toFixed(2),
      paidOn: entryDate,
      mode: "cash",
      note: paymentStatus === "paid" ? "Paid in full" : "Part payment",
    });
  }

  revalidatePath("/purchases");
  revalidatePath("/stock");
  revalidatePath("/stock-in");
  return {
    ok: true,
    ...(notificationResult?.failed ? { warning: "Purchase updated, but a low-stock notification could not be delivered." } : {}),
  };
}

/** Purchase delete — items, stock-in, payments, then the purchase itself. */
export async function deletePurchaseAction(formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();
  if (!(await isAgencyModuleEnabled(session.agencyId, "purchases"))) return { error: "Purchases module is disabled for this agency." };

  const id = Number(formData.get("id") ?? 0);
  if (!id) return { error: "Purchase not found." };

  await db.delete(purchaseItems).where(and(eq(purchaseItems.purchaseId, id), eq(purchaseItems.agencyId, session.agencyId)));
  await db.delete(stockIn).where(and(eq(stockIn.agencyId, session.agencyId), sql`${stockIn.note} LIKE ${`Purchase #${id} · %`}`));
  await db.delete(supplierPayments).where(and(eq(supplierPayments.purchaseId, id), eq(supplierPayments.agencyId, session.agencyId)));
  await db.delete(purchases).where(and(eq(purchases.id, id), eq(purchases.agencyId, session.agencyId)));

  revalidatePath("/purchases");
  revalidatePath("/stock");
  revalidatePath("/stock-in");
  return { ok: true };
}

/** Supplier ko payment — sabse purani pending purchase pehle (FIFO). */
export async function recordSupplierPaymentAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireAdmin();
  if (!(await isAgencyModuleEnabled(session.agencyId, "purchases"))) return { error: "Purchases module is disabled for this agency." };

  const parsed = supplierPaymentSchema.safeParse({
    supplierId: formData.get("supplierId"),
    amount: formData.get("amount"),
    paidOn: formData.get("paidOn") ?? todayIST(),
    mode: formData.get("mode") ?? "cash",
    note: String(formData.get("note") ?? "").trim() || null,
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  const { supplierId, amount, paidOn, mode, note } = parsed.data;
  const [supplier] = await db
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(and(eq(suppliers.id, supplierId), eq(suppliers.agencyId, session.agencyId)))
    .limit(1);
  if (!supplier) return { error: "Supplier not found." };
  let left = Math.round(amount * 100) / 100;

  const pendingRows = await db
    .select({
      id: purchases.id,
      total: purchases.totalAmount,
      paid: purchases.paidAmount,
    })
    .from(purchases)
    .where(
      and(
        eq(purchases.agencyId, session.agencyId),
        sql`${purchases.supplierId} = ${supplierId} AND (${purchases.totalAmount} - ${purchases.paidAmount}) > 0`,
      ),
    )
    .orderBy(sql`${purchases.entryDate} asc, ${purchases.id} asc`);

  /* Reject overpayment up-front — the FIFO loop below would otherwise
   * silently drop the excess money (recorded amount < actually paid). */
  const totalPending =
    Math.round(
      pendingRows.reduce(
        (s, p) => s + Math.max(0, Math.round((Number(p.total) - Number(p.paid)) * 100) / 100),
        0,
      ) * 100,
    ) / 100;
  if (amount > totalPending + 0.004) {
    return { error: `Amount exceeds total pending dues of ₹${totalPending.toLocaleString("en-IN")}` };
  }

  const allocations: { purchaseId: number; amount: number }[] = [];
  for (const p of pendingRows) {
    if (left <= 0) break;
    const due = Math.round((Number(p.total) - Number(p.paid)) * 100) / 100;
    if (due <= 0) continue;
    const use = Math.min(due, left);
    left = Math.round((left - use) * 100) / 100;
    allocations.push({ purchaseId: p.id, amount: use });
    await db
      .update(purchases)
      .set({ paidAmount: (Math.round((Number(p.paid) + use) * 100) / 100).toFixed(2) })
      .where(and(eq(purchases.id, p.id), eq(purchases.agencyId, session.agencyId)));
  }

  if (allocations.length > 0) {
    await db.insert(supplierPayments).values(
      allocations.map((allocation) => ({
        purchaseId: allocation.purchaseId,
        agencyId: session.agencyId,
        supplierId,
        amount: allocation.amount.toFixed(2),
        paidOn,
        mode,
        note: note ?? "",
      })),
    );
  }

  revalidatePath("/purchases");
  return { ok: true };
}