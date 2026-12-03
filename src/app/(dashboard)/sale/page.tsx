import { and, asc, eq, sql } from "drizzle-orm";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { SaleForm, type SaleProduct, type SaleStaff } from "@/components/sale/sale-form";
import { db, products, saleItems, sales, staff, stockIn } from "@/db";
import { todayIST } from "@/lib/dates";
import { getSession } from "@/lib/actions/auth";
import { isStaffSession } from "@/lib/authorization";
import { stockAffectingSaleFilter } from "@/lib/sale-status";

export const metadata = { title: "New Sale" };

export default async function SalePage() {
  // Request-time render — today's date ko prerender me theek se compute karne ke liye
  await connection();
  const today = todayIST();
  const session = await getSession();
  if (!session) redirect("/login");

  const [productRows, staffRows, inRows, committedByProduct] = await Promise.all([
    db.select().from(products).where(and(eq(products.agencyId, session.agencyId), sql`${products.isActive}`)).orderBy(asc(products.id)),
    db
      .select({ id: staff.id, name: staff.name })
      .from(staff)
      .where(and(eq(staff.agencyId, session.agencyId), sql`${staff.isActive}`))
      .orderBy(asc(staff.id)),
    db
      .select({ productId: stockIn.productId, total: sql<string>`coalesce(sum(${stockIn.boxes}),0)` })
      .from(stockIn)
      .where(eq(stockIn.agencyId, session.agencyId))
      .groupBy(stockIn.productId),
    db
      .select({ productId: saleItems.productId, total: sql<string>`coalesce(sum(${saleItems.boxes}),0)` })
      .from(saleItems)
      .innerJoin(sales, eq(saleItems.saleId, sales.id))
      .where(and(eq(saleItems.agencyId, session.agencyId), eq(sales.agencyId, session.agencyId), stockAffectingSaleFilter()))
      .groupBy(saleItems.productId),
  ]);

  const inMap = new Map(inRows.map((r) => [r.productId, Number(r.total)]));
  const committedMap = new Map(committedByProduct.map((r) => [r.productId, Number(r.total)]));

  const saleProducts: SaleProduct[] = productRows.map((p) => ({
    id: p.id,
    name: p.name,
    size: p.size,
    defaultRatePerBox: p.defaultRatePerBox,
    stockBalance: (inMap.get(p.id) ?? 0) - (committedMap.get(p.id) ?? 0),
  }));

  const saleStaff: SaleStaff[] = staffRows
    .filter((member) => !isStaffSession(session) || member.id === session.uid)
    .map((s) => ({ id: s.id, name: s.name }));

  return (
    <>
      <PageHeader
        title="New Sale"
        description="Record a shop visit as an order or no order."
      />
      {staffRows.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          Add staff in Settings first.
        </p>
      ) : (
        <div className="w-full">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6">
            <SaleForm products={saleProducts} staff={saleStaff} today={today} />
          </div>
        </div>
      )}
    </>
  );
}
