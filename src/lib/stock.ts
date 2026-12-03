import { eq, sql } from "drizzle-orm";

import { db, products, saleItems, sales, stockIn } from "@/db";
import { lowStockThreshold } from "@/lib/config";
import { stockAffectingSaleFilter } from "@/lib/sale-status";

export type StockBalance = {
  productId: number;
  inBoxes: number;
  committedBoxes: number;
  balance: number;
};

/**
 * Pending and approved sales reserve stock; declined sales release it.
 * numeric/bigint sums pg se string me aate hain → Number() conversion zaroori.
 */
export async function getStockBalances(): Promise<Map<number, StockBalance>> {
  const [inRows, committedRows] = await Promise.all([
    db
      .select({
        productId: stockIn.productId,
        total: sql<string>`coalesce(sum(${stockIn.boxes}), 0)`,
      })
      .from(stockIn)
      .groupBy(stockIn.productId),
    db
      .select({
        productId: saleItems.productId,
        total: sql<string>`coalesce(sum(${saleItems.boxes}), 0)`,
      })
      .from(saleItems)
      .innerJoin(sales, eq(saleItems.saleId, sales.id))
      .where(stockAffectingSaleFilter())
      .groupBy(saleItems.productId),
  ]);

  const map = new Map<number, StockBalance>();
  for (const r of inRows) {
    const inBoxes = Number(r.total);
    map.set(r.productId, {
      productId: r.productId,
      inBoxes,
      committedBoxes: 0,
      balance: inBoxes,
    });
  }
  for (const r of committedRows) {
    const committedBoxes = Number(r.total);
    const cur =
      map.get(r.productId) ??
      { productId: r.productId, inBoxes: 0, committedBoxes: 0, balance: 0 };
    cur.committedBoxes = committedBoxes;
    cur.balance = cur.inBoxes - committedBoxes;
    map.set(r.productId, cur);
  }
  return map;
}

export async function isLowStock(balance: number): Promise<boolean> {
  return balance <= await lowStockThreshold();
}

export type { products };
