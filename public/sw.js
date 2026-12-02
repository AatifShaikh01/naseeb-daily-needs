/*
 * Minimal service worker — PWA install + best-effort offline.
 * Strategy: network-first for same-origin GET, runtime cache me save.
 */
const CACHE_NAME = "naseeb-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.resolve());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone());
        }
        return response;
      } catch {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          const fallback = await caches.match("/");
          if (fallback) return fallback;
        }
        return new Response("You are offline.", {
          status: 503,
          headers: { "Content-Type": "text/plain" },
        });
      }
    })(),
  );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  const payload = event.data.json();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const visibleClient =
        windows.find((client) => client.visibilityState === "visible" && client.focused) ??
        windows.find((client) => client.visibilityState === "visible");
      if (visibleClient) {
        visibleClient.postMessage({ type: "APP_PUSH_RECEIVED", payload });
        return;
      }
      const actions = Array.isArray(payload.actions)
        ? payload.actions
            .filter((action) => action && typeof action.action === "string" && typeof action.title === "string")
            .slice(0, 2)
        : [];
      const actionUrls = Object.fromEntries(
        actions
          .filter((action) => typeof action.url === "string" && action.url.startsWith("/") && !action.url.startsWith("//"))
          .map((action) => [action.action, action.url]),
      );
      await self.registration.showNotification(payload.title || "Agency update", {
        body: payload.body || "You have a new update.",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: payload.tag || "agency-update",
        timestamp: Date.now(),
        requireInteraction: true,
        renotify: true,
        actions: actions.map(({ action, title }) => ({ action, title })),
        data: { url: payload.url || "/", actionUrls },
        vibrate: [120, 80, 120],
        silent: Boolean(visibleClient),
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const actionUrl = event.notification.data?.actionUrls?.[event.action];
  const targetUrl = new URL(actionUrl || event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(targetUrl);
          return;
        }
      }
      await self.clients.openWindow(targetUrl);
    })(),
  );
});
