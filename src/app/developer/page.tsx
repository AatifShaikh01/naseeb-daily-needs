import { desc, eq } from "drizzle-orm";

import { db, agencies, users } from "@/db";
import { getSession } from "@/lib/actions/auth";
import { DeveloperDashboard } from "@/components/developer/developer-dashboard";
import { DeveloperLogin } from "@/components/developer/developer-login";
import { todayIST } from "@/lib/dates";

export const metadata = { title: "Developer Console" };

export default async function DeveloperPage() {
  const session = await getSession();
  if (!session || session.accountType !== "developer") {
    return <DeveloperLogin />;
  }

  const agencyRows = await db
    .select({
      id: agencies.id,
      name: agencies.name,
      slug: agencies.slug,
      isActive: agencies.isActive,
      createdAt: agencies.createdAt,
      archivedAt: agencies.archivedAt,
      planStartedAt: agencies.planStartedAt,
      planExpiresAt: agencies.planExpiresAt,
      salePrice: agencies.salePrice,
      annualMaintenance: agencies.annualMaintenance,
      purchasesEnabled: agencies.purchasesEnabled,
      reportsEnabled: agencies.reportsEnabled,
      adminUsername: users.username,
    })
    .from(agencies)
    .leftJoin(users, eq(users.agencyId, agencies.id))
    .orderBy(desc(agencies.id));

  return <DeveloperDashboard agencies={agencyRows} today={todayIST()} />;
}
