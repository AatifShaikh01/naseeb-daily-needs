import { and, desc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { Boxes, ChartColumn, Clock, IndianRupee, Wallet } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/layout/page-header";
import { db, products, saleItems, sales } from "@/db";
import { requireAdmin } from "@/lib/authorization";
import { formatDate } from "@/lib/dates";
import { approvedSaleFilter } from "@/lib/sale-status";

export const metadata = { title: "Total Business" };

const money = (value: string | number | null | undefined) =>
  `₹${Number(value ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function monthLabel(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function TotalBusinessPage() {
  const session = await requireAdmin();
  const agencyId = session.agencyId;
  const hasOrders = sql`exists (select 1 from ${saleItems} where ${saleItems.saleId} = ${sales.id} and ${saleItems.agencyId} = ${agencyId})`;
  const [totals, boxTotals, monthlyRows, recentSales] = await Promise.all([
    db
      .select({
        turnover: sql<string>`coalesce(sum(${sales.totalAmount}) filter (where ${sales.approvalStatus} = 'approved'), 0)`,
        collected: sql<string>`coalesce(sum(${sales.paidAmount}) filter (where ${sales.approvalStatus} <> 'declined'), 0)`,
        pending: sql<string>`coalesce(sum(greatest(${sales.totalAmount} - ${sales.paidAmount}, 0)) filter (where ${sales.approvalStatus} = 'approved'), 0)`,
        orderCount: sql<string>`count(*) filter (where ${hasOrders} and ${sales.approvalStatus} = 'approved')`,
      })
      .from(sales)
      .where(eq(sales.agencyId, agencyId)),
    db
      .select({ boxes: sql<string>`coalesce(sum(${saleItems.boxes}), 0)` })
      .from(saleItems)
      .innerJoin(sales, eq(saleItems.saleId, sales.id))
      .where(and(eq(saleItems.agencyId, agencyId), eq(sales.agencyId, agencyId), approvedSaleFilter())),
    db
      .select({
        month: sql<string>`to_char(${sales.saleDate}, 'YYYY-MM')`,
        turnover: sql<string>`coalesce(sum(${sales.totalAmount}) filter (where ${sales.approvalStatus} = 'approved'), 0)`,
        collected: sql<string>`coalesce(sum(${sales.paidAmount}) filter (where ${sales.approvalStatus} <> 'declined'), 0)`,
        pending: sql<string>`coalesce(sum(greatest(${sales.totalAmount} - ${sales.paidAmount}, 0)) filter (where ${sales.approvalStatus} = 'approved'), 0)`,
        orderCount: sql<string>`count(*) filter (where ${hasOrders} and ${sales.approvalStatus} = 'approved')`,
      })
      .from(sales)
      .where(eq(sales.agencyId, agencyId))
      .groupBy(sql`to_char(${sales.saleDate}, 'YYYY-MM')`)
      .orderBy(desc(sql`to_char(${sales.saleDate}, 'YYYY-MM')`)),
    db
      .select({
        id: sales.id,
        saleDate: sales.saleDate,
        customerName: sales.customerName,
        itemSummary: sql<string>`string_agg(${saleItems.boxes}::text || ' x ' || ${products.name} || ' ' || ${products.size}, ', ' order by ${products.name})`,
        totalAmount: sales.totalAmount,
        paidAmount: sales.paidAmount,
      })
      .from(sales)
      .innerJoin(saleItems, and(eq(saleItems.saleId, sales.id), eq(saleItems.agencyId, agencyId)))
      .innerJoin(products, and(eq(products.id, saleItems.productId), eq(products.agencyId, agencyId)))
      .where(and(eq(sales.agencyId, agencyId), approvedSaleFilter()))
      .groupBy(sales.id, sales.saleDate, sales.customerName, sales.totalAmount, sales.paidAmount)
      .orderBy(desc(sales.saleDate), desc(sales.id))
      .limit(25),
  ]);
  const total = totals[0];
  const metrics = [
    { label: "Overall turnover", value: money(total?.turnover), icon: IndianRupee, style: "bg-primary/10 text-primary" },
    { label: "Amount collected", value: money(total?.collected), icon: Wallet, style: "bg-emerald-500/10 text-emerald-600" },
    { label: "Outstanding", value: money(total?.pending), icon: Clock, style: "bg-amber-500/10 text-amber-700" },
    { label: "Total orders", value: Number(total?.orderCount ?? 0).toLocaleString("en-IN"), icon: ChartColumn, style: "bg-secondary/10 text-secondary" },
    { label: "Boxes sold", value: Number(boxTotals[0]?.boxes ?? 0).toLocaleString("en-IN"), icon: Boxes, style: "bg-accent/15 text-accent-foreground" },
  ];

  return (
    <>
      <PageHeader
        title="Total Business"
        description="Overall business turnover, payments and sales history for this agency."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {metrics.map((metric) => (
          <Card key={metric.label}>
            <CardContent className="p-4">
              <span className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${metric.style}`}>
                <metric.icon className="h-5 w-5" />
              </span>
              <p className="text-xs text-muted-foreground">{metric.label}</p>
              <p className="mt-1 truncate text-lg font-bold">{metric.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Monthly turnover breakdown</CardTitle>
          <CardDescription>Sales, collections and outstanding amounts by month.</CardDescription>
        </CardHeader>
        <CardContent>
          {monthlyRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sales recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="px-2 py-2 font-medium">Month</th>
                    <th className="px-2 py-2 text-right font-medium">Orders</th>
                    <th className="px-2 py-2 text-right font-medium">Turnover</th>
                    <th className="px-2 py-2 text-right font-medium">Collected</th>
                    <th className="px-2 py-2 text-right font-medium">Outstanding</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyRows.map((row) => (
                    <tr key={row.month} className="border-b border-border/60 last:border-0">
                      <td className="px-2 py-3 font-medium">{monthLabel(row.month)}</td>
                      <td className="px-2 py-3 text-right tabular-nums">{Number(row.orderCount).toLocaleString("en-IN")}</td>
                      <td className="px-2 py-3 text-right font-semibold tabular-nums">{money(row.turnover)}</td>
                      <td className="px-2 py-3 text-right tabular-nums">{money(row.collected)}</td>
                      <td className="px-2 py-3 text-right tabular-nums">{money(row.pending)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Recent sales details</CardTitle>
          <CardDescription>Latest {recentSales.length} orders. Select a customer to open their full history.</CardDescription>
        </CardHeader>
        <CardContent>
          {recentSales.length === 0 ? (
            <p className="text-sm text-muted-foreground">No orders recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border/60">
              {recentSales.map((sale) => {
                const pending = Math.max(0, Number(sale.totalAmount) - Number(sale.paidAmount));
                return (
                  <li key={sale.id}>
                    <Link
                      href={`/customers/${sale.id}`}
                      className="flex flex-col gap-2 rounded-xl py-3 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between sm:px-2"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">
                          {sale.customerName} <span className="font-normal text-muted-foreground">· #{sale.id}</span>
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {formatDate(sale.saleDate)} · {sale.itemSummary}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center justify-between gap-4 text-sm sm:justify-end">
                        <span className="text-xs text-muted-foreground">
                          Paid {money(sale.paidAmount)}
                          {pending > 0 ? ` · Due ${money(pending)}` : ""}
                        </span>
                        <span className="font-bold">{money(sale.totalAmount)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
