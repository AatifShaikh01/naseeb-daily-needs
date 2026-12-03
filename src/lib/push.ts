import { and, eq, inArray, sql } from "drizzle-orm";
import * as webpush from "web-push";

import { db, products, pushSubscriptions, saleItems, sales, stockIn } from "@/db";
import { lowStockThreshold } from "@/lib/config";
import { stockAffectingSaleFilter } from "@/lib/sale-status";

export type PushMessage = {
  title: string;
  body: string;
  url: string;
  tag: string;
  actions?: { action: string; title: string; url: string }[];
};

export type PushDeliveryResult = {
  configured: boolean;
  sent: number;
  failed: number;
};

type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export function getPushConfiguration() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject = process.env.VAPID_SUBJECT?.trim() ?? "";
  return {
    publicKey: publicKey || null,
    configured: Boolean(publicKey && privateKey && subject),
  };
}

export async function sendAgencyPush(
  agencyId: number,
  message: PushMessage,
): Promise<PushDeliveryResult> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) {
    return { configured: false, sent: 0, failed: 0 };
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  let subscriptions: Array<typeof pushSubscriptions.$inferSelect>;
  try {
    subscriptions = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.agencyId, agencyId));
  } catch (error) {
    console.error("Could not load agency push subscriptions.", error);
    return { configured: true, sent: 0, failed: 1 };
  }

  let sent = 0;
  let failed = 0;
  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify(message),
          { TTL: 60 * 60 },
        );
        sent += 1;
      } catch (error) {
        failed += 1;
        const statusCode =
          typeof error === "object" && error !== null && "statusCode" in error
            ? Number(error.statusCode)
            : undefined;
        if (statusCode === 404 || statusCode === 410) {
          try {
            await db
              .delete(pushSubscriptions)
              .where(and(eq(pushSubscriptions.id, subscription.id), eq(pushSubscriptions.agencyId, agencyId)));
          } catch (cleanupError) {
            console.error("Could not remove expired agency push subscription.", cleanupError);
          }
          return;
        }
        console.error("Agency push notification delivery failed.", { agencyId, statusCode });
      }
    }),
  );
  return { configured: true, sent, failed };
}

export type ProductStockLevel = { name: string; size: string; balance: number };

export async function captureAgencyStockBalances(
  agencyId: number,
  productIds: number[],
): Promise<Map<number, number>> {
  const levels = await getAgencyStockLevels(agencyId, productIds);
  return new Map([...levels].map(([id, level]) => [id, level.balance]));
}

export async function getAgencyStockLevels(
  agencyId: number,
  productIds: number[],
): Promise<Map<number, ProductStockLevel>> {
  const ids = [...new Set(productIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
  if (!ids.length) return new Map();
  const [productRows, stockRows, committedRows] = await Promise.all([
    db
      .select({ id: products.id, name: products.name, size: products.size })
      .from(products)
      .where(and(eq(products.agencyId, agencyId), inArray(products.id, ids))),
    db
      .select({ productId: stockIn.productId, boxes: sql<number>`coalesce(sum(${stockIn.boxes}), 0)` })
      .from(stockIn)
      .where(and(eq(stockIn.agencyId, agencyId), inArray(stockIn.productId, ids)))
      .groupBy(stockIn.productId),
    db
      .select({ productId: saleItems.productId, boxes: sql<number>`coalesce(sum(${saleItems.boxes}), 0)` })
      .from(saleItems)
      .innerJoin(sales, eq(saleItems.saleId, sales.id))
      .where(and(eq(saleItems.agencyId, agencyId), eq(sales.agencyId, agencyId), inArray(saleItems.productId, ids), stockAffectingSaleFilter()))
      .groupBy(saleItems.productId),
  ]);
  const stockInByProduct = new Map(stockRows.map((row) => [row.productId, Number(row.boxes)]));
  const committedByProduct = new Map(committedRows.map((row) => [row.productId, Number(row.boxes)]));
  return new Map(
    productRows.map((product) => [
      product.id,
      {
        name: product.name,
        size: product.size,
        balance: (stockInByProduct.get(product.id) ?? 0) - (committedByProduct.get(product.id) ?? 0),
      },
    ]),
  );
}

export async function notifyLowStockTransitions(
  agencyId: number,
  previousBalances: ReadonlyMap<number, number>,
): Promise<PushDeliveryResult | null> {
  if (!previousBalances.size) return null;
  let threshold: number;
  let currentLevels: Map<number, ProductStockLevel>;
  try {
    threshold = await lowStockThreshold(agencyId);
    currentLevels = await getAgencyStockLevels(agencyId, [...previousBalances.keys()]);
  } catch (error) {
    console.error("Could not check agency stock levels for push notifications.", { agencyId, error });
    return { configured: true, sent: 0, failed: 1 };
  }
  const lowProducts = [...currentLevels.entries()]
    .filter(([id, level]) => (previousBalances.get(id) ?? level.balance) > threshold && level.balance <= threshold)
    .map(([, level]) => level);
  if (!lowProducts.length) return null;

  const productDetails = lowProducts
    .slice(0, 4)
    .map((product) => `${product.name} ${product.size}: ${product.balance} box${product.balance === 1 ? "" : "es"} left`)
    .join(" · ");
  const extraCount = lowProducts.length - 4;
  const body = `${productDetails}${extraCount > 0 ? ` · +${extraCount} more` : ""} (limit ${threshold}).`;
  return sendAgencyPush(agencyId, {
    title: lowProducts.some((product) => product.balance <= 0) ? "Out of stock alert" : "Low stock alert",
    body,
    url: "/stock",
    tag: `low-stock-${agencyId}-${Date.now()}`,
  });
}

export type { PushSubscriptionInput };
