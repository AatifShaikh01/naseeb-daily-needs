import { desc, eq } from "drizzle-orm";

import { db, organizations, users } from "@/db";
import { getSession } from "@/lib/actions/auth";
import { DeveloperDashboard } from "@/components/developer/developer-dashboard";
import { DeveloperLogin } from "@/components/developer/developer-login";

export const metadata = { title: "Developer Console" };

export default async function DeveloperPage() {
  const session = await getSession();
  if (!session || session.accountType !== "developer") {
    return <DeveloperLogin />;
  }

  const agencies = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      isActive: organizations.isActive,
      createdAt: organizations.createdAt,
      adminUsername: users.username,
    })
    .from(organizations)
    .leftJoin(users, eq(users.organizationId, organizations.id))
    .orderBy(desc(organizations.id));

  return <DeveloperDashboard agencies={agencies} />;
}
