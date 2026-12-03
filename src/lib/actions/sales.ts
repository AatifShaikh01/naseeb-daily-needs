"use server";

import { and, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { db, payments, products, saleItems, sales, staff } from "@/db";
import { todayIST } from "@/lib/dates";
import { getSession } from "./auth";
import { firstError, saleSchema } from "@/lib/validation";
import { isAdminSession, isStaffSession, requireAdmin } from "@/lib/authorization";
import { captureAgencyStockBalances, notifyLowStockTransitions, sendAgencyPush } from "@/lib/push";
import { approvedSaleFilter } from "@/lib/sale-status";

export type ActionResult = { error?: string; ok?: boolean; warning?: string };

/** Admin se customer profile ka naam aur number sab matching sales par update hota hai. */
export async function updateCustomerProfileAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireAdmin();

  const saleId = Number(formData.get("saleId") ?? 0);
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  if (!Number.isSafeInteger(saleId) || saleId <= 0) return { error: "Customer not found." };
  if (!name) return { error: "Enter the customer name." };
  if (name.length > 100) return { error: "Customer name is too long." };
  if (phone && !/^[0-9+\-\s]{6,15}$/.test(phone)) {
    return { error: "Enter a valid phone number." };
  }

  const [reference] = await db
    .select({ customerName: sales.customerName, customerPhone: sales.customerPhone })
    .from(sales)
    .where(and(eq(sales.id, saleId), eq(sales.agencyId, session.agencyId)))
    .limit(1);
  if (!reference) return { error: "Customer not found." };

  const oldName = reference.customerName.trim().toLocaleLowerCase();
  const oldPhone = (reference.customerPhone ?? "").replace(/\D/g, "");
  await db
    .update(sales)
    .set({
      customerName: name,
      customerPhone: phone || null,
    })
    .where(
      and(
        eq(sales.agencyId, session.agencyId),
        eq(sql`lower(trim(${sales.customerName}))`, oldName),
        eq(
          sql`regexp_replace(coalesce(${sales.customerPhone}, ''), '[^0-9]', '', 'g')`,
          oldPhone,
        ),
      ),
    );

  revalidatePath("/customers");
  revalidatePath(`/customers/${saleId}`);
  revalidatePath("/sales");
  revalidatePath("/pending");
  revalidatePath("/staff");
  revalidatePath("/staff/daily");
  revalidatePath("/");
  return { ok: true };
}

type ParsedItem = {
  productId: number;
  boxes: number;
  ratePerBox: number;
};

function parseItems(raw: FormDataEntryValue | null): ParsedItem[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Compute total from items and resolve paidAmount by status. */
function resolveAmounts(
  items: ParsedItem[],
  status: "paid" | "pending" | "partial",
  paidInput: number,
) {
  const total = items.reduce((s, it) => s + it.boxes * it.ratePerBox, 0);
  const totalRounded = Math.round(total * 100) / 100;
  if (status === "paid") return { totalRounded, paid: totalRounded };
  if (status === "pending") return { totalRounded, paid: 0 };
  const paid = Math.round(Math.min(Math.max(paidInput, 0), totalRounded) * 100) / 100;
  return { totalRounded, paid };
}

/** New sale create — sale + items (+ a payment row if partial/paid). */
export async function createSaleAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/login");

  const items = parseItems(formData.get("items"));
  const parsed = saleSchema.safeParse({
    outcome: formData.get("outcome"),
    saleDate: formData.get("saleDate") ?? todayIST(),
    customerName: formData.get("customerName"),
    customerPhone: String(formData.get("customerPhone") ?? "").trim() || null,
    deliveredBy: formData.get("deliveredBy"),
    paymentStatus: formData.get("paymentStatus"),
    paidAmount: formData.get("paidAmount") ?? 0,
    paymentMode: formData.get("paymentMode") ?? "cash",
    note: String(formData.get("note") ?? "").trim() || null,
    items,
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  const { outcome, saleDate, customerName, customerPhone, deliveredBy: inputDeliveredBy, paymentStatus, paidAmount, paymentMode, note } =
    parsed.data;
  const deliveredBy = isStaffSession(session) ? session.uid : inputDeliveredBy;
  const [deliveryStaff] = await db
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.id, deliveredBy), eq(staff.agencyId, session.agencyId), eq(staff.isActive, true)))
    .limit(1);
  if (!deliveryStaff) return { error: "Select an active staff member from this agency." };
  if (items.length) {
    const productIds = [...new Set(items.map((item) => item.productId))];
    const agencyProducts = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.agencyId, session.agencyId), inArray(products.id, productIds)));
    if (agencyProducts.length !== productIds.length) return { error: "One or more products do not belong to this agency." };
  }
  const previousBalances = outcome === "order"
    ? await captureAgencyStockBalances(session.agencyId, items.map((item) => item.productId))
    : new Map<number, number>();
  const { totalRounded, paid } = resolveAmounts(items, paymentStatus, Number(paidAmount));
  const effectivePaymentStatus = outcome === "no_order" ? "pending" : paymentStatus;

  const [row] = await db
    .insert(sales)
    .values({
      agencyId: session.agencyId,
      staffId: isStaffSession(session) ? session.uid : null,
      saleDate,
      customerName,
      customerPhone,
      deliveredBy,
      paymentStatus: effectivePaymentStatus,
      approvalStatus: isAdminSession(session) ? "approved" : "pending",
      totalAmount: totalRounded.toFixed(2),
      paidAmount: paid.toFixed(2),
      paymentMode,
      note: note ?? "",
    })
    .returning({ id: sales.id });

  if (items.length) {
    await db.insert(saleItems).values(
      items.map((it) => ({
        saleId: row.id,
        agencyId: session.agencyId,
        productId: it.productId,
        boxes: it.boxes,
        ratePerBox: it.ratePerBox.toFixed(2),
      })),
    );
  }

  if (paid > 0) {
    await db.insert(payments).values({
      saleId: row.id,
      agencyId: session.agencyId,
      amount: paid.toFixed(2),
      paidOn: saleDate,
      mode: paymentMode,
      note: paymentStatus === "paid" ? "Paid in full" : "Part payment",
      staffId: isStaffSession(session) ? session.uid : null,
    });
  }

  const notificationResults = await Promise.all([
    ...(outcome === "order"
      ? [
          sendAgencyPush(session.agencyId, {
            title: "New order received",
            body: `#${row.id} · ${customerName} · ${items.reduce((sum, item) => sum + item.boxes, 0)} boxes · ₹${totalRounded.toLocaleString("en-IN")}\nAdded by ${session.name}`,
            url: `/customers/${row.id}`,
            tag: `new-order-${session.agencyId}-${row.id}`,
            actions: [{ action: "open-sales", title: "New Order", url: "/sales" }],
          }),
        ]
      : []),
    notifyLowStockTransitions(session.agencyId, previousBalances),
  ]);
  const failedNotifications = notificationResults.reduce((total, result) => total + (result?.failed ?? 0), 0);

  revalidatePath("/sale");
  revalidatePath("/sales");
  revalidatePath("/pending");
  revalidatePath("/stock");
  revalidatePath("/staff/daily");
  revalidatePath("/");
  return {
    ok: true,
    ...(failedNotifications ? { warning: "Order saved, but one or more push notifications could not be delivered." } : {}),
  };
}


/** Sale edit — sale fields update + items replace. */
export async function updateSaleAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireAdmin();

  const id = Number(formData.get("id") ?? 0);
  if (!id) return { error: "Sale not found." };

  const items = parseItems(formData.get("items"));
  const parsed = saleSchema.safeParse({
    outcome: formData.get("outcome"),
    saleDate: formData.get("saleDate") ?? todayIST(),
    customerName: formData.get("customerName"),
    customerPhone: String(formData.get("customerPhone") ?? "").trim() || null,
    deliveredBy: formData.get("deliveredBy"),
    paymentStatus: formData.get("paymentStatus"),
    paidAmount: formData.get("paidAmount") ?? 0,
    paymentMode: formData.get("paymentMode") ?? "cash",
    note: String(formData.get("note") ?? "").trim() || null,
    items,
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  const { outcome, saleDate, customerName, customerPhone, deliveredBy, paymentStatus, paidAmount, paymentMode, note } =
    parsed.data;
  const [existingSale] = await db
    .select({ id: sales.id })
    .from(sales)
    .where(and(eq(sales.id, id), eq(sales.agencyId, session.agencyId)))
    .limit(1);
  if (!existingSale) return { error: "Sale not found." };
  const [deliveryStaff] = await db
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.id, deliveredBy), eq(staff.agencyId, session.agencyId)))
    .limit(1);
  if (!deliveryStaff) return { error: "Select a staff member from this agency." };
  if (items.length) {
    const productIds = [...new Set(items.map((item) => item.productId))];
    const agencyProducts = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.agencyId, session.agencyId), inArray(products.id, productIds)));
    if (agencyProducts.length !== productIds.length) return { error: "One or more products do not belong to this agency." };
  }
  const { totalRounded, paid } = resolveAmounts(items, paymentStatus, Number(paidAmount));
  if (outcome === "no_order") {
    const [existingPayment] = await db
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.agencyId, session.agencyId), eq(payments.saleId, id)))
      .limit(1);
    if (existingPayment) {
      return { error: "This order has payment history and cannot be changed to No order." };
    }
  }

  await db
    .update(sales)
    .set({
      saleDate,
      customerName,
      customerPhone,
      deliveredBy,
      paymentStatus: outcome === "no_order" ? "pending" : paymentStatus,
      totalAmount: totalRounded.toFixed(2),
      paidAmount: paid.toFixed(2),
      paymentMode,
      note: note ?? "",
    })
    .where(and(eq(sales.id, id), eq(sales.agencyId, session.agencyId)));

  await db.delete(saleItems).where(and(eq(saleItems.agencyId, session.agencyId), eq(saleItems.saleId, id)));
  if (items.length) {
    await db.insert(saleItems).values(
      items.map((it) => ({
        saleId: id,
        agencyId: session.agencyId,
        productId: it.productId,
        boxes: it.boxes,
        ratePerBox: it.ratePerBox.toFixed(2),
      })),
    );
  }

  // Payments sync — sirf auto-created rows (sale-time) update; pending page ki
  // manual collections untouched rehti hain.
  const autoNotes = ["Paid in full", "Part payment"];
  const existing = await db
    .select({ amount: payments.amount, note: payments.note })
    .from(payments)
    .where(and(eq(payments.agencyId, session.agencyId), eq(payments.saleId, id)));
  const manualSum = existing
    .filter((p) => !autoNotes.includes(p.note))
    .reduce((s, p) => s + Number(p.amount), 0);
  await db
    .delete(payments)
    .where(and(eq(payments.agencyId, session.agencyId), eq(payments.saleId, id), inArray(payments.note, autoNotes)));
  const autoAmount = Math.max(0, Math.round((paid - manualSum) * 100) / 100);
  if (autoAmount > 0) {
    await db.insert(payments).values({
      saleId: id,
      agencyId: session.agencyId,
      amount: autoAmount.toFixed(2),
      paidOn: saleDate,
      mode: paymentMode,
      note: paymentStatus === "paid" ? "Paid in full" : "Part payment",
    });
  }

  revalidatePath("/sale");
  revalidatePath("/sales");
  revalidatePath("/pending");
  revalidatePath("/stock");
  revalidatePath("/staff/daily");
  revalidatePath("/");
  return { ok: true };
}

export async function deleteSaleAction(formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();

  const id = Number(formData.get("id") ?? 0);
  if (!id) return { error: "Sale not found." };

  await db.delete(sales).where(and(eq(sales.id, id), eq(sales.agencyId, session.agencyId)));

  revalidatePath("/sales");
  revalidatePath("/sale");
  revalidatePath("/pending");
  revalidatePath("/stock");
  revalidatePath("/staff/daily");
  revalidatePath("/");
  return { ok: true };
}

export async function setSaleApprovalAction(formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();

  const id = Number(formData.get("id") ?? 0);
  const status = formData.get("status");
  if (!Number.isInteger(id) || id < 1) return { error: "Sale not found." };
  if (status !== "approved" && status !== "declined")
    return { error: "Choose approve or decline." };

  if (status === "declined") {
    const [saleWithPayments] = await db
      .select({ paidAmount: sales.paidAmount })
      .from(sales)
      .where(and(eq(sales.id, id), eq(sales.agencyId, session.agencyId), eq(sales.approvalStatus, "pending")))
      .limit(1);
    if (!saleWithPayments) return { error: "This sale is no longer awaiting review." };

    const [payment] = await db
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.agencyId, session.agencyId), eq(payments.saleId, id)))
      .limit(1);
    if (payment || Number(saleWithPayments.paidAmount) > 0.005) {
      return { error: "This sale has recorded payments. Reverse or refund them before declining the sale." };
    }
  }

  const approvalConditions = [
    eq(sales.id, id),
    eq(sales.agencyId, session.agencyId),
    eq(sales.approvalStatus, "pending"),
  ];
  if (status === "declined") {
    approvalConditions.push(
      sql`${sales.paidAmount} <= 0.005`,
      sql`not exists (select 1 from ${payments} where ${payments.agencyId} = ${session.agencyId} and ${payments.saleId} = ${sales.id})`,
    );
  }
  const [sale] = await db
    .update(sales)
    .set({ approvalStatus: status })
    .where(and(...approvalConditions))
    .returning({ id: sales.id });
  if (!sale) return { error: "This sale is no longer awaiting review." };

  revalidatePath("/sales");
  revalidatePath("/sale");
  revalidatePath("/pending");
  revalidatePath("/stock");
  revalidatePath("/");
  revalidatePath("/reports");
  revalidatePath("/staff");
  return { ok: true };
}

/** Customer autosuggest — DISTINCT customer_name + phone, partial match. */
export async function getCustomerSuggestions(
  query: string,
): Promise<{ name: string; phone: string | null }[]> {
  const session = await getSession();
  if (!session) return [];

  const q = query.trim();
  if (!q) return [];

  const rows = await db
    .selectDistinct({ name: sales.customerName, phone: sales.customerPhone })
    .from(sales)
    .where(
      and(
        eq(sales.agencyId, session.agencyId),
        ilike(sales.customerName, `%${q}%`),
      ),
    )
    .limit(8);

  return rows.map((r) => ({ name: r.name, phone: r.phone }));
}

/** Rate history — us customer ko us product ka last rate kya diya tha. */
export async function getLastRate(
  customerName: string,
  productId: number,
): Promise<{ rate: number; date: string } | null> {
  const session = await getSession();
  if (!session) return null;

  const name = customerName.trim();
  if (!name || !productId) return null;

  const rows = await db
    .select({ rate: saleItems.ratePerBox, date: sales.saleDate })
    .from(saleItems)
    .innerJoin(sales, eq(saleItems.saleId, sales.id))
    .where(
      and(
        eq(sales.agencyId, session.agencyId),
        approvedSaleFilter(),
        sql`lower(trim(${sales.customerName})) = lower(trim(${name}))`,
        eq(saleItems.productId, productId),
        eq(saleItems.agencyId, session.agencyId),
        isStaffSession(session)
          ? or(eq(sales.staffId, session.uid), eq(sales.deliveredBy, session.uid))
          : undefined,
      ),
    )
    .orderBy(sql`${sales.saleDate} desc, ${sales.id} desc`)
    .limit(1);

  if (!rows[0]) return null;
  return { rate: Number(rows[0].rate), date: rows[0].date };
}
