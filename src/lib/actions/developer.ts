"use server";

import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { db, agencies, users } from "@/db";
import { hashPin, PIN_PATTERN } from "@/lib/pin";
import { todayIST } from "@/lib/dates";
import {
  createSessionToken,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  type SessionUser,
} from "@/lib/session";
import { getSession } from "@/lib/actions/auth";

export type DeveloperActionResult = { error?: string; ok?: boolean };

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function parseMoney(value: string): number | null {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function agencyIdFrom(formData: FormData): number {
  return Number(formData.get("id") ?? 0);
}

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_MAX_AGE,
};

export async function developerLoginAction(
  _prev: DeveloperActionResult | null,
  formData: FormData,
): Promise<DeveloperActionResult> {
  const username = String(formData.get("username") ?? "").trim();
  const pin = String(formData.get("pin") ?? "").trim();
  const configuredUsername = process.env.DEVELOPER_USERNAME?.trim();
  const configuredPin = process.env.DEVELOPER_PIN?.trim();

  if (!configuredUsername || !configuredPin) {
    return {
      error: "Developer credentials hosting environment me configure nahi hain. DEVELOPER_USERNAME aur DEVELOPER_PIN add karke redeploy karein.",
    };
  }
  if (username !== configuredUsername || pin !== configuredPin) {
    return { error: "Developer username ya PIN galat hai." };
  }

  const account: SessionUser = {
    uid: 0,
    agencyId: 0,
    username: configuredUsername,
    name: "Developer",
    role: "developer",
    accountType: "developer",
    mustChangePin: false,
  };
  const token = await createSessionToken(account);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, cookieOptions);
  redirect("/developer");
}

export async function developerLogoutAction(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/developer");
}

export async function requireDeveloper(): Promise<SessionUser> {
  const session = await getSession();
  if (!session || session.accountType !== "developer") redirect("/developer");
  return session;
}

export async function createAgencyAction(
  _prev: DeveloperActionResult | null,
  formData: FormData,
): Promise<DeveloperActionResult> {
  await requireDeveloper();

  const name = String(formData.get("name") ?? "").trim();
  const agencyId = String(formData.get("agencyId") ?? "").trim().toLowerCase();
  const pin = String(formData.get("pin") ?? "").trim();
  const planExpiresAt = String(formData.get("planExpiresAt") ?? "");
  const salePrice = parseMoney(String(formData.get("salePrice") ?? ""));
  const annualMaintenance = parseMoney(String(formData.get("annualMaintenance") ?? ""));
  if (!name || name.length > 100) return { error: "Agency name enter karein (max 100)." };
  if (!/^[a-z0-9-]{3,30}$/.test(agencyId)) {
    return { error: "Agency ID 3–30 lowercase letters, numbers, ya hyphens hona chahiye." };
  }
  if (!PIN_PATTERN.test(pin)) return { error: "Admin PIN 4–8 digits ka hona chahiye." };
  if (!validDate(planExpiresAt) || planExpiresAt < todayIST()) {
    return { error: "Valid future plan expiry date choose karein." };
  }
  if (salePrice === null || annualMaintenance === null) {
    return { error: "Sale price aur yearly maintenance valid amount hone chahiye." };
  }

  try {
    const [agency] = await db
      .insert(agencies)
      .values({
        name,
        slug: agencyId,
        isActive: true,
        planStartedAt: todayIST(),
        planExpiresAt,
        salePrice: salePrice.toFixed(2),
        annualMaintenance: annualMaintenance.toFixed(2),
      })
      .returning({ id: agencies.id });
    await db.insert(users).values({
      agencyId: agency.id,
      name,
      username: agencyId,
      pinHash: await hashPin(pin),
      mustChangePin: true,
    });
  } catch (error) {
    if (error instanceof Error && (error.message.toLowerCase().includes("unique") || error.message.toLowerCase().includes("duplicate"))) {
      return { error: "Agency ID already in use." };
    }
    throw error;
  }

  revalidatePath("/developer");
  return { ok: true };
}

export async function setAgencyActiveAction(formData: FormData): Promise<DeveloperActionResult> {
  await requireDeveloper();
  const id = agencyIdFrom(formData);
  const isActive = formData.get("isActive") === "true";
  if (!Number.isSafeInteger(id) || id <= 0) return { error: "Agency not found." };

  const [agency] = await db
    .select({ archivedAt: agencies.archivedAt })
    .from(agencies)
    .where(eq(agencies.id, id))
    .limit(1);
  if (!agency) return { error: "Agency not found." };
  if (agency.archivedAt && isActive) return { error: "Archived agencies cannot be reactivated." };
  await db.update(agencies).set({ isActive }).where(and(eq(agencies.id, id), isNull(agencies.archivedAt)));
  revalidatePath("/developer");
  return { ok: true };
}

export async function updateAgencyPlanAction(formData: FormData): Promise<DeveloperActionResult> {
  await requireDeveloper();
  const id = agencyIdFrom(formData);
  const planStartedAt = String(formData.get("planStartedAt") ?? "");
  const planExpiresAt = String(formData.get("planExpiresAt") ?? "");
  const salePrice = parseMoney(String(formData.get("salePrice") ?? ""));
  const annualMaintenance = parseMoney(String(formData.get("annualMaintenance") ?? ""));
  if (!Number.isSafeInteger(id) || id <= 0) return { error: "Agency not found." };
  if (!validDate(planStartedAt) || !validDate(planExpiresAt) || planExpiresAt < planStartedAt) {
    return { error: "Plan dates invalid hain. Expiry date start date ke baad honi chahiye." };
  }
  if (salePrice === null || annualMaintenance === null) {
    return { error: "Sale price aur yearly maintenance valid amount hone chahiye." };
  }

  const [agency] = await db
    .update(agencies)
    .set({
      planStartedAt,
      planExpiresAt,
      salePrice: salePrice.toFixed(2),
      annualMaintenance: annualMaintenance.toFixed(2),
      purchasesEnabled: formData.get("purchasesEnabled") === "on",
      reportsEnabled: formData.get("reportsEnabled") === "on",
    })
    .where(eq(agencies.id, id))
    .returning({ id: agencies.id });
  if (!agency) return { error: "Agency not found." };
  revalidatePath("/developer");
  return { ok: true };
}

export async function archiveAgencyAction(formData: FormData): Promise<DeveloperActionResult> {
  await requireDeveloper();
  const id = agencyIdFrom(formData);
  if (!Number.isSafeInteger(id) || id <= 0) return { error: "Agency not found." };

  const [agency] = await db
    .update(agencies)
    .set({ isActive: false, archivedAt: new Date() })
    .where(and(eq(agencies.id, id), isNull(agencies.archivedAt)))
    .returning({ id: agencies.id });
  if (!agency) return { error: "Agency not found or already archived." };
  revalidatePath("/developer");
  return { ok: true };
}

export async function restoreAgencyAction(formData: FormData): Promise<DeveloperActionResult> {
  await requireDeveloper();
  const id = agencyIdFrom(formData);
  if (!Number.isSafeInteger(id) || id <= 0) return { error: "Agency not found." };

  const [agency] = await db
    .update(agencies)
    .set({ isActive: true, archivedAt: null })
    .where(and(eq(agencies.id, id), isNotNull(agencies.archivedAt)))
    .returning({ id: agencies.id });
  if (!agency) return { error: "Archived agency not found." };
  revalidatePath("/developer");
  return { ok: true };
}

export async function resetAgencyAdminPinAction(formData: FormData): Promise<DeveloperActionResult> {
  await requireDeveloper();
  const id = agencyIdFrom(formData);
  const pin = String(formData.get("pin") ?? "").trim();
  if (!Number.isSafeInteger(id) || id <= 0) return { error: "Agency not found." };
  if (!PIN_PATTERN.test(pin)) return { error: "Admin PIN 4–8 digits ka hona chahiye." };

  const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.agencyId, id)).limit(1);
  if (!owner) return { error: "Agency admin account not found." };
  await db
    .update(users)
    .set({ pinHash: await hashPin(pin), mustChangePin: true })
    .where(and(eq(users.id, owner.id), eq(users.agencyId, id)));
  revalidatePath("/developer");
  return { ok: true };
}
