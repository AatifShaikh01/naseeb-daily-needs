"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, settings } from "@/db";
import { requireAdmin } from "@/lib/authorization";
import { lowStockThreshold } from "@/lib/config";

export type SettingsActionResult = {
  error?: string;
  ok?: boolean;
  lowStockLimit?: string;
  businessName?: string;
  businessPhone?: string;
};

/**
 * Simle key/value based settings.
 * Supported keys:
 *   - low_stock_limit (number as string)
 *   - business_name
 *   - business_phone
 *   - delivery_load_sheet
 */

async function getSetting(key: string): Promise<string | null> {
  const session = await requireAdmin();
  const [row] = await db.select().from(settings).where(and(eq(settings.agencyId, session.agencyId), eq(settings.key, key)));
  return row?.value ?? null;
}

export async function getSettingsAction(): Promise<SettingsActionResult> {
  const session = await requireAdmin();

  try {
    const lowStockLimit = String(await lowStockThreshold(session.agencyId));
    const businessName = (await getSetting("business_name")) ?? "NASEEB DAILY NEEDS & AGENCIES";
    const businessPhone = (await getSetting("business_phone")) ?? "";

    return {
      ok: true,
      lowStockLimit,
      businessName,
      businessPhone,
    };
  } catch {
    return { error: "Failed to load settings." };
  }
}

export async function updateSettingAction(
  _prev: SettingsActionResult | null,
  formData: FormData,
): Promise<SettingsActionResult> {
  const session = await requireAdmin();

  const key = String(formData.get("key") ?? "").trim();
  const value = String(formData.get("value") ?? "").trim();

  if (!key || !value) {
    return { error: "Key aur value dono zaroor hone chahiye." };
  }

  // Validate allowed keys
  const allowed = ["low_stock_limit", "business_name", "business_phone", "delivery_load_sheet"];
  if (!allowed.includes(key)) {
    return { error: "Invalid setting key." };
  }

  // For low_stock_limit ensure numeric
  if (key === "low_stock_limit") {
    const num = Number(value);
    if (!Number.isInteger(num) || num < 1 || num > 1_000_000) {
      return { error: "Low-stock limit must be a whole number between 1 and 1,000,000." };
    }
  }
  if (key === "delivery_load_sheet" && value !== "on" && value !== "off") {
    return { error: "Load sheet setting must be on or off." };
  }

  try {
    const [existing] = await db.select().from(settings).where(and(eq(settings.agencyId, session.agencyId), eq(settings.key, key)));
    if (existing) {
      await db.update(settings).set({ value }).where(and(eq(settings.id, existing.id), eq(settings.agencyId, session.agencyId)));
    } else {
      await db.insert(settings).values({ agencyId: session.agencyId, key, value });
    }
    revalidatePath("/settings");
    revalidatePath("/sales");
    revalidatePath("/stock");
    revalidatePath("/");
    return { ok: true };
  } catch {
    return { error: "Could not update setting." };
  }
}
