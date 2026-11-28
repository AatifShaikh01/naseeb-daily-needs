"use server";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { db, organizations, users } from "@/db";
import { hashPin, PIN_PATTERN } from "@/lib/pin";
import {
  createSessionToken,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  type SessionUser,
} from "@/lib/session";
import { getSession } from "@/lib/actions/auth";

export type DeveloperActionResult = { error?: string; ok?: boolean };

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
    organizationId: 0,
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
  if (!name || name.length > 100) return { error: "Agency name enter karein (max 100)." };
  if (!/^[a-z0-9-]{3,30}$/.test(agencyId)) {
    return { error: "Agency ID 3–30 lowercase letters, numbers, ya hyphens hona chahiye." };
  }
  if (!PIN_PATTERN.test(pin)) return { error: "Admin PIN 4–8 digits ka hona chahiye." };

  try {
    const [organization] = await db
      .insert(organizations)
      .values({ name, slug: agencyId, isActive: true })
      .returning({ id: organizations.id });
    await db.insert(users).values({
      organizationId: organization.id,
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
  const id = Number(formData.get("id") ?? 0);
  const isActive = formData.get("isActive") === "true";
  if (!Number.isSafeInteger(id) || id <= 0) return { error: "Agency not found." };

  await db.update(organizations).set({ isActive }).where(eq(organizations.id, id));
  revalidatePath("/developer");
  return { ok: true };
}
