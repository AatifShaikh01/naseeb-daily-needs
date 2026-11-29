"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { X } from "lucide-react";

type PushPayload = {
  title?: unknown;
  body?: unknown;
  url?: unknown;
  actions?: unknown;
};

type PushActionPayload = { title: string; url: string };

type InAppNotification = {
  title: string;
  body: string;
  url: string;
  action?: { title: string; url: string };
};

export function PushNotificationRuntime() {
  const router = useRouter();
  const audioContextRef = useRef<AudioContext | null>(null);
  const dismissTimerRef = useRef<number | null>(null);
  const [notification, setNotification] = useState<InAppNotification | null>(null);

  useEffect(() => {
    const enableAudio = () => {
      const AudioContextConstructor = window.AudioContext;
      if (!AudioContextConstructor) return;
      audioContextRef.current ??= new AudioContextConstructor();
      void audioContextRef.current.resume();
    };
    const playBell = () => {
      const context = audioContextRef.current;
      if (!context || context.state !== "running") return;
      const now = context.currentTime;
      const master = context.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
      master.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
      master.connect(context.destination);
      for (const [index, frequency] of [880, 1174.66].entries()) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(index === 0 ? 0.7 : 0.45, now + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
        oscillator.connect(gain);
        gain.connect(master);
        oscillator.start(now + index * 0.13);
        oscillator.stop(now + 0.85 + index * 0.13);
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "APP_PUSH_RECEIVED") return;
      playBell();
      const payload = event.data.payload as PushPayload | undefined;
      if (!payload || typeof payload.title !== "string" || typeof payload.body !== "string") return;
      const action = Array.isArray(payload.actions)
        ? payload.actions.find((item: unknown): item is PushActionPayload =>
            typeof item === "object" &&
            item !== null &&
            "title" in item &&
            typeof item.title === "string" &&
            "url" in item &&
            typeof item.url === "string",
          )
        : undefined;
      setNotification({
        title: payload.title,
        body: payload.body,
        url: typeof payload.url === "string" ? payload.url : "/",
        action: action ? { title: action.title, url: action.url } : undefined,
      });
      if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = window.setTimeout(() => setNotification(null), 8000);
    };

    window.addEventListener("app:enable-notification-audio", enableAudio);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("app:enable-notification-audio", enableAudio);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
      void audioContextRef.current?.close();
      audioContextRef.current = null;
    };
  }, []);

  const dismiss = () => {
    if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = null;
    setNotification(null);
  };
  const openNotification = (path: string) => {
    try {
      const url = new URL(path, window.location.origin);
      dismiss();
      router.push(url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : "/");
    } catch {
      dismiss();
      router.push("/");
    }
  };

  if (!notification) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 top-3 z-[100] mx-auto w-auto max-w-xl rounded-2xl border border-white/15 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 p-3 text-white shadow-2xl shadow-black/30 sm:inset-x-auto sm:right-4 sm:top-4 sm:w-[min(36rem,calc(100vw-2rem))]"
    >
      <div className="flex items-center gap-3">
        <Image
          src="/icon-192.png"
          alt=""
          width={56}
          height={56}
          className="h-14 w-14 shrink-0 rounded-xl object-cover"
        />
        <span aria-hidden="true" className="h-14 w-px shrink-0 bg-white/25" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold sm:text-base">{notification.title}</p>
          <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-300 sm:text-sm">
            {notification.body}
          </p>
        </div>
        <span aria-hidden="true" className="h-14 w-px shrink-0 bg-white/25" />
        <div className="flex shrink-0 flex-col items-end gap-2">
          <div className="flex items-center gap-1">
            <span className="text-[11px] text-slate-300">Just now</span>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss notification"
              className="rounded-full p-1 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => openNotification(notification.action?.url ?? notification.url)}
            className="rounded-full bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-400"
          >
            {notification.action?.title ?? "Open"}
          </button>
        </div>
      </div>
    </div>
  );
}
