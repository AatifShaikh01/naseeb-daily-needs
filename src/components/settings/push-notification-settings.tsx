"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, Loader2, Volume2 } from "lucide-react";
import { toast } from "sonner";

import {
  getPushStatusAction,
  removePushSubscriptionAction,
  savePushSubscriptionAction,
  sendTestPushAction,
} from "@/lib/actions/push";
import { Button } from "@/components/ui/button";

type PushStatus = {
  publicKey: string | null;
  configured: boolean;
  subscriptionCount: number;
};

function decodeApplicationServerKey(encoded: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (encoded.length % 4)) % 4);
  const base64 = (encoded + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

export function PushNotificationSettings() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [pending, startTransition] = useTransition();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const result = await getPushStatusAction();
        if (!result.ok || !result.configured || !result.publicKey) {
          if (active) {
            setStatus({
              publicKey: result.publicKey ?? null,
              configured: result.configured ?? false,
              subscriptionCount: result.subscriptionCount ?? 0,
            });
          }
          return;
        }
        const registration = await navigator.serviceWorker.getRegistration();
        if (!registration) {
          if (active) {
            setStatus({
              publicKey: result.publicKey,
              configured: true,
              subscriptionCount: result.subscriptionCount ?? 0,
            });
          }
          return;
        }
        const existing = await registration.pushManager.getSubscription();
        if (existing) {
          const saved = await savePushSubscriptionAction(existing.toJSON());
          if (!saved.ok) throw new Error(saved.error ?? "Could not sync this device subscription.");
        }
        if (active) {
          setStatus({
            publicKey: result.publicKey,
            configured: true,
            subscriptionCount: result.subscriptionCount ?? 0,
          });
          setSubscription(existing);
        }
      } catch (error) {
        console.error("Could not load push notification settings.", error);
        if (active) toast.error("Could not check notification settings on this device.");
      } finally {
        if (active) setChecking(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const enable = () => {
    window.dispatchEvent(new Event("app:enable-notification-audio"));
    startTransition(async () => {
      try {
        if (!status?.publicKey || !status.configured) {
          toast.error("Web Push keys are not configured on the server.");
          return;
        }
        if (process.env.NODE_ENV !== "production") {
          toast.error("Install and test push notifications from the production app.");
          return;
        }
        if (!("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) {
          toast.error("This browser does not support web push notifications.");
          return;
        }
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          toast.error(permission === "denied" ? "Allow notifications in this browser's site settings." : "Notification permission was not granted.");
          return;
        }
        const registration = await navigator.serviceWorker.ready;
        const existing = await registration.pushManager.getSubscription();
        const nextSubscription = existing ?? await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeApplicationServerKey(status.publicKey),
        });
        const saved = await savePushSubscriptionAction(nextSubscription.toJSON());
        if (!saved.ok) {
          if (!existing) await nextSubscription.unsubscribe();
          toast.error(saved.error ?? "Could not enable notifications.");
          return;
        }
        setSubscription(nextSubscription);
        toast.success("Notifications enabled on this device.");
      } catch (error) {
        console.error("Could not enable push notifications.", error);
        toast.error("Could not enable notifications. Check this device's browser permissions and try again.");
      }
    });
  };

  const disable = () => {
    startTransition(async () => {
      if (!subscription) return;
      try {
        const removed = await removePushSubscriptionAction(subscription.endpoint);
        if (!removed.ok) {
          toast.error(removed.error ?? "Could not remove notification subscription.");
          return;
        }
        await subscription.unsubscribe();
        setSubscription(null);
        toast.success("Notifications disabled on this device.");
      } catch (error) {
        console.error("Could not disable push notifications.", error);
        toast.error("Could not fully disable notifications on this device.");
      }
    });
  };

  const sendTest = () => {
    window.dispatchEvent(new Event("app:enable-notification-audio"));
    startTransition(async () => {
      const result = await sendTestPushAction();
      if (result.ok) {
        toast.success("Test notification sent.");
        if (result.warning) toast.warning(result.warning);
      } else if (result.error) toast.error(result.error);
    });
  };

  const unsupported =
    typeof window !== "undefined" &&
    (!("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-xl bg-primary/10 p-2 text-primary"><Bell className="h-5 w-5" /></div>
          <div>
            <p className="font-medium">Order and low-stock notifications</p>
            <p className="mt-1 text-sm text-muted-foreground">
              New orders show the customer and staff name. Stock alerts appear when a sale takes a product below your saved stock limit.
            </p>
          </div>
        </div>
        {subscription ? (
          <Button type="button" variant="outline" disabled={pending || checking} onClick={disable}>
            {pending ? <Loader2 className="animate-spin" /> : <BellOff />} Disable on this device
          </Button>
        ) : (
          <Button type="button" disabled={pending || checking || !status?.configured || unsupported} onClick={enable}>
            {pending || checking ? <Loader2 className="animate-spin" /> : <Bell />} Enable notifications
          </Button>
        )}
      </div>

      {unsupported ? (
        <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          This browser does not support push notifications. Try an up-to-date browser and install the app to your Home Screen.
        </p>
      ) : null}
      {!checking && !status?.configured ? (
        <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Push service keys are not configured yet. Add the VAPID environment variables on the server and rebuild the app.
        </p>
      ) : null}
      {subscription ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          <span>Notifications are enabled on this device.</span>
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={sendTest}>
            {pending ? <Loader2 className="animate-spin" /> : <Volume2 />} Send test
          </Button>
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">
        When the app is open, an in-app alert appears with a soft two-tone bell. When closed, Android controls pop-up, sound and vibration from your device notification settings.
        Each admin device must enable notifications separately.
      </p>
    </div>
  );
}
