"use client";

import { useEffect, useRef } from "react";

export function PushNotificationRuntime() {
  const audioContextRef = useRef<AudioContext | null>(null);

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
      if (event.data?.type === "APP_PUSH_RECEIVED") playBell();
    };

    window.addEventListener("app:enable-notification-audio", enableAudio);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("app:enable-notification-audio", enableAudio);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      void audioContextRef.current?.close();
      audioContextRef.current = null;
    };
  }, []);

  return null;
}
