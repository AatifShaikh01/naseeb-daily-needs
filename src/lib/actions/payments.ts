"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { db, payments, saleItems, sales } from "@/db";
import { todayIST } from "@/lib/dates";
import { customerPaymentSchema, firstError, salePaymentSchema } from "@/lib/validation";
import { getSession } from "./auth";
import { isSaleRelatedToStaff, isStaffSession } from "@/lib/authorization";
import { stockAffectingSaleFilter } from "@/lib/sale-status";

export type ActionResult = { error?: string; ok?: boolean };

const normName = (s: string) => s.trim().toLowerCase();
const normPhone = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** paid/total se status decide karo. */
function statusFor(paid: number, total: number): "paid" | "pending" | "partial" {
  if (paid >= total - 0.005) return "paid";
  if (paid <= 0.005) return "pending";
  return "partial";
}

/** Sale-level payment — paid_amount aur status auto-update. */
export async function recordSalePaymentAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/login");

  const parsed = salePaymentSchema.safeParse({
    saleId: formData.get("saleId"),
    amount: formData.get("amount"),
    paidOn: formData.get("paidOn") ?? todayIST(),
    mode: formData.get("mode") ?? "cash",
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  const { saleId, amount, paidOn, mode } = parsed.data;

  const [sale] = await db
    .select({
      totalAmount: sales.totalAmount,
      paidAmount: sales.paidAmount,
      approvalStatus: sales.approvalStatus,
      staffId: sales.staffId,
      deliveredBy: sales.deliveredBy,
      hasItems: sql<boolean>`exists (select 1 from ${saleItems} where ${saleItems.saleId} = ${sales.id} and ${saleItems.agencyId} = ${session.agencyId})`,
    })
    .from(sales)
    .where(and(eq(sales.id, saleId), eq(sales.agencyId, session.agencyId)));
  if (!sale) return { error: "Sale not found." };
  if (sale.approvalStatus === "declined") return { error: "Payments cannot be recorded for a declined sale." };
  if (!isSaleRelatedToStaff(sale, session)) return { error: "You can only collect payments for your related sales." };

  const total = Number(sale.totalAmount);
  const cur = Number(sale.paidAmount);
  if (!sale.hasItems && total - cur <= 0.005) {
    return { error: "This No Order visit has no outstanding balance." };
  }
  const newPaid = Math.round((cur + amount) * 100) / 100;

  await db
    .insert(payments)
    .values({
      saleId,
      agencyId: session.agencyId,
      amount: amount.toFixed(2),
      paidOn,
      mode,
      staffId: isStaffSession(session) ? session.uid : null,
    });
  await db
    .update(sales)
    .set({ paidAmount: newPaid.toFixed(2), paymentStatus: statusFor(newPaid, total) })
    .where(and(eq(sales.id, saleId), eq(sales.agencyId, session.agencyId)));

  revalidatePath("/pending");
  revalidatePath("/sales");
  revalidatePath("/sale");
  return { ok: true };
}

/**
 * Customer-level payment — same customer_name (case-insensitive, trimmed) + phone.
 * Amount oldest sale se pehle adjust hota hai (FIFO). Leftover newest sale pe overpayment.
 */
export async function recordCustomerPaymentAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/login");

  const parsed = customerPaymentSchema.safeParse({
    customerName: formData.get("customerName"),
    customerPhone: String(formData.get("customerPhone") ?? "").trim() || null,
    amount: formData.get("amount"),
    paidOn: formData.get("paidOn") ?? todayIST(),
    mode: formData.get("mode") ?? "cash",
    note: String(formData.get("note") ?? "").trim() || null,
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  const { customerName, customerPhone, amount, paidOn, mode, note } = parsed.data;

  const all = await db
    .select({
      id: sales.id,
      saleDate: sales.saleDate,
      customerName: sales.customerName,
      customerPhone: sales.customerPhone,
      staffId: sales.staffId,
      deliveredBy: sales.deliveredBy,
      totalAmount: sales.totalAmount,
      paidAmount: sales.paidAmount,
      hasItems: sql<boolean>`exists (select 1 from ${saleItems} where ${saleItems.saleId} = ${sales.id} and ${saleItems.agencyId} = ${session.agencyId})`,
    })
    .from(sales)
    .where(and(eq(sales.agencyId, session.agencyId), stockAffectingSaleFilter()));
  const tn = normName(customerName);
  const tp = normPhone(customerPhone);
  const mine = all
    .filter((s) => normName(s.customerName) === tn && normPhone(s.customerPhone) === tp)
    .filter((s) => s.hasItems || Number(s.totalAmount) - Number(s.paidAmount) > 0.005)
    .filter((s) => isSaleRelatedToStaff(s, session))
    .sort((a, b) => (a.saleDate < b.saleDate ? -1 : a.saleDate > b.saleDate ? 1 : a.id - b.id));

  if (mine.length === 0) return { error: "No sales found for this customer." };

  let remaining = Math.round(amount * 100) / 100;

  // FIFO — oldest pending sale pehle
  for (const s of mine) {
    if (remaining <= 0.005) break;
    const total = Number(s.totalAmount);
    const cur = Number(s.paidAmount);
    const due = Math.round((total - cur) * 100) / 100;
    if (due <= 0) continue;
    const applied = Math.min(due, remaining);
    const newPaid = Math.round((cur + applied) * 100) / 100;
    await db
      .insert(payments)
      .values({
        saleId: s.id,
        agencyId: session.agencyId,
        amount: applied.toFixed(2),
        paidOn,
        mode,
        note: note ?? "",
        staffId: isStaffSession(session) ? session.uid : null,
      });
    await db
      .update(sales)
      .set({ paidAmount: newPaid.toFixed(2), paymentStatus: statusFor(newPaid, total) })
      .where(and(eq(sales.id, s.id), eq(sales.agencyId, session.agencyId)));
    remaining = Math.round((remaining - applied) * 100) / 100;
  }

  // Overpayment (agar sab paid ho gaye) — newest sale pe credit ke roop me record
  if (remaining > 0.005) {
    const last = mine[mine.length - 1];
    const cur = Number(last.paidAmount);
    const newPaid = Math.round((cur + remaining) * 100) / 100;
    await db
      .insert(payments)
      .values({
        saleId: last.id,
        agencyId: session.agencyId,
        amount: remaining.toFixed(2),
        paidOn,
        mode,
        note: (note ? note + " " : "") + "(advance)",
        staffId: isStaffSession(session) ? session.uid : null,
      });
    await db
      .update(sales)
      .set({ paidAmount: newPaid.toFixed(2), paymentStatus: statusFor(newPaid, Number(last.totalAmount)) })
      .where(and(eq(sales.id, last.id), eq(sales.agencyId, session.agencyId)));
  }

  revalidatePath("/pending");
  revalidatePath("/sales");
  revalidatePath("/sale");
  return { ok: true };
}
