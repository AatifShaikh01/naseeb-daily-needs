import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";

import { db, agencies } from "@/db";
import { getSession } from "@/lib/actions/auth";
import type { SessionUser } from "@/lib/session";

export type OptionalAgencyModule = "purchases" | "reports";

export async function getAgencyModuleAccess(agencyId: number) {
  const [agency] = await db
    .select({
      purchases: agencies.purchasesEnabled,
      reports: agencies.reportsEnabled,
    })
    .from(agencies)
    .where(eq(agencies.id, agencyId))
    .limit(1);
  return agency ?? { purchases: false, reports: false };
}

export async function isAgencyModuleEnabled(
  agencyId: number,
  module: OptionalAgencyModule,
): Promise<boolean> {
  const access = await getAgencyModuleAccess(agencyId);
  return access[module];
}

export async function requireAgencyModule(module: OptionalAgencyModule): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!(await isAgencyModuleEnabled(session.agencyId, module))) redirect("/");
  return session;
}

export function isStaffSession(session: SessionUser): boolean {
  return session.accountType === "staff";
}

export function isAdminSession(session: SessionUser): boolean {
  return session.accountType === "owner" || session.accountType === "developer" || session.role === "admin";
}

export function isSaleRelatedToStaff(
  sale: { staffId: number | null; deliveredBy: number },
  session: SessionUser,
): boolean {
  return !isStaffSession(session) || sale.staffId === session.uid || sale.deliveredBy === session.uid;
}

export async function requireAdmin(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!isAdminSession(session)) redirect("/");
  return session;
}
