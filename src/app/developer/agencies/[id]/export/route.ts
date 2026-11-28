import { eq } from "drizzle-orm";

import { db, agencies, payments, products, purchaseItems, purchases, saleItems, sales, settings, staff, stockIn, supplierPayments, suppliers, users } from "@/db";
import { getSession } from "@/lib/actions/auth";
import { todayIST } from "@/lib/dates";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session || session.accountType !== "developer") {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id: rawId } = await params;
  const agencyId = Number(rawId);
  if (!Number.isSafeInteger(agencyId) || agencyId <= 0) {
    return Response.json({ error: "Agency not found." }, { status: 404 });
  }

  const [agency] = await db.select().from(agencies).where(eq(agencies.id, agencyId)).limit(1);
  if (!agency) return Response.json({ error: "Agency not found." }, { status: 404 });

  const [
    ownerRows,
    staffRows,
    settingRows,
    productRows,
    stockRows,
    saleRows,
    itemRows,
    paymentRows,
    supplierRows,
    purchaseRows,
    purchaseItemRows,
    supplierPaymentRows,
  ] = await Promise.all([
    db.select({
      id: users.id,
      agencyId: users.agencyId,
      name: users.name,
      username: users.username,
      mustChangePin: users.mustChangePin,
      createdAt: users.createdAt,
    }).from(users).where(eq(users.agencyId, agencyId)),
    db.select({
      id: staff.id,
      agencyId: staff.agencyId,
      name: staff.name,
      staffId: staff.staffId,
      phone: staff.phone,
      role: staff.role,
      mustChangePin: staff.mustChangePin,
      isActive: staff.isActive,
      createdAt: staff.createdAt,
    }).from(staff).where(eq(staff.agencyId, agencyId)),
    db.select().from(settings).where(eq(settings.agencyId, agencyId)),
    db.select().from(products).where(eq(products.agencyId, agencyId)),
    db.select().from(stockIn).where(eq(stockIn.agencyId, agencyId)),
    db.select().from(sales).where(eq(sales.agencyId, agencyId)),
    db.select().from(saleItems).where(eq(saleItems.agencyId, agencyId)),
    db.select().from(payments).where(eq(payments.agencyId, agencyId)),
    db.select().from(suppliers).where(eq(suppliers.agencyId, agencyId)),
    db.select().from(purchases).where(eq(purchases.agencyId, agencyId)),
    db.select().from(purchaseItems).where(eq(purchaseItems.agencyId, agencyId)),
    db.select().from(supplierPayments).where(eq(supplierPayments.agencyId, agencyId)),
  ]);

  const backup = {
    exportedAt: new Date().toISOString(),
    agency,
    data: {
      users: ownerRows,
      staff: staffRows,
      settings: settingRows,
      products: productRows,
      stockIn: stockRows,
      sales: saleRows,
      saleItems: itemRows,
      payments: paymentRows,
      suppliers: supplierRows,
      purchases: purchaseRows,
      purchaseItems: purchaseItemRows,
      supplierPayments: supplierPaymentRows,
    },
  };
  const filename = `agency-${agency.slug}-${todayIST()}.json`;
  return new Response(JSON.stringify(backup, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
