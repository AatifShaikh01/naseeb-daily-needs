"use server";

import { and, count, eq } from "drizzle-orm";

import { db, pushSubscriptions } from "@/db";
import { getSession } from "@/lib/actions/auth";
import { isAdminSession } from "@/lib/authorization";
import { getPushConfiguration, sendAgencyPush } from "@/lib/push";

export type PushActionResult = {
  ok?: boolean;
  error?: string;
  warning?: string;
  publicKey?: string | null;
  configured?: boolean;
  subscriptionCount?: number;
};

function isAgencyAdmin(session: NonNullable<Awaited<ReturnType<typeof getSession>>>) {
  return session.accountType !== "developer" && isAdminSession(session);
}

export async function getPushStatusAction(): Promise<PushActionResult> {
  const session = await getSession();
  if (!session || !isAgencyAdmin(session)) return { error: "Admin access required." };
  const configuration = getPushConfiguration();
  const [result] = await db
    .select({ value: count() })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.agencyId, session.agencyId));
  return {
    ok: true,
    publicKey: configuration.publicKey,
    configured: configuration.configured,
    subscriptionCount: Number(result?.value ?? 0),
  };
}

export async function savePushSubscriptionAction(
  input: { endpoint?: string; keys?: { p256dh?: string; auth?: string } },
): Promise<PushActionResult> {
  const session = await getSession();
  if (!session || !isAgencyAdmin(session)) return { error: "Admin access required." };
  if (!getPushConfiguration().configured) {
    return { error: "Web Push server keys are not configured. Configure VAPID keys in the hosting environment." };
  }

  const endpoint = input.endpoint?.trim() ?? "";
  const p256dh = input.keys?.p256dh?.trim() ?? "";
  const auth = input.keys?.auth?.trim() ?? "";
  let endpointUrl: URL;
  try {
    endpointUrl = new URL(endpoint);
  } catch {
    return { error: "Invalid browser push subscription." };
  }
  const host = endpointUrl.hostname.toLowerCase();
  const trustedHost =
    host === "fcm.googleapis.com" ||
    host === "updates.push.services.mozilla.com" ||
    host.endsWith(".push.services.mozilla.com") ||
    host === "web.push.apple.com" ||
    host.endsWith(".notify.windows.com");
  if (endpointUrl.protocol !== "https:" || !trustedHost || !p256dh || !auth) {
    return { error: "This browser push subscription is invalid or unsupported." };
  }

  await db
    .insert(pushSubscriptions)
    .values({ agencyId: session.agencyId, endpoint, p256dh, auth })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { agencyId: session.agencyId, p256dh, auth },
    });
  return { ok: true };
}

export async function removePushSubscriptionAction(endpoint: string): Promise<PushActionResult> {
  const session = await getSession();
  if (!session || !isAgencyAdmin(session)) return { error: "Admin access required." };
  if (!endpoint || endpoint.length > 4096) return { error: "Invalid browser push subscription." };
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.agencyId, session.agencyId), eq(pushSubscriptions.endpoint, endpoint)));
  return { ok: true };
}

export async function sendTestPushAction(): Promise<PushActionResult> {
  const session = await getSession();
  if (!session || !isAgencyAdmin(session)) return { error: "Admin access required." };
  const result = await sendAgencyPush(session.agencyId, {
    title: "Notifications are working",
    body: "New orders and low-stock alerts will appear here.",
    url: "/settings",
    tag: `test-${session.agencyId}-${Date.now()}`,
  });
  if (!result.configured) return { error: "Web Push server keys are not configured in the hosting environment." };
  if (!result.sent && !result.failed) return { error: "Enable notifications on this device first." };
  if (result.failed) return { ok: true, warning: "Test sent, but one or more devices could not receive it." };
  return { ok: true };
}
