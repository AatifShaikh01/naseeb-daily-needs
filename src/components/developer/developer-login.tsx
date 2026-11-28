"use client";

import { useActionState } from "react";
import { Loader2, Lock } from "lucide-react";

import { developerLoginAction, type DeveloperActionResult } from "@/lib/actions/developer";
import { Button } from "@/components/ui/button";

export function DeveloperLogin() {
  const [state, formAction, pending] = useActionState<DeveloperActionResult | null, FormData>(
    developerLoginAction,
    null,
  );
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#07111f] px-4">
      <form action={formAction} className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-700/80 bg-slate-900 p-6 text-white shadow-2xl">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-teal-400">Private access</p>
          <h1 className="mt-1 text-xl font-bold">Developer Console</h1>
        </div>
        <div className="space-y-1">
          <label htmlFor="developer-username" className="text-sm">Username</label>
          <input id="developer-username" name="username" required autoComplete="username" className="h-11 w-full rounded-xl border border-slate-600 bg-[#0b1728] px-3 text-sm text-white outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/20" />
        </div>
        <div className="space-y-1">
          <label htmlFor="developer-pin" className="text-sm">PIN</label>
          <input id="developer-pin" name="pin" type="password" inputMode="numeric" required maxLength={8} autoComplete="current-password" className="h-11 w-full rounded-xl border border-slate-600 bg-[#0b1728] px-3 text-sm text-white tracking-widest outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/20" />
        </div>
        {state?.error ? <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{state.error}</p> : null}
        <Button type="submit" disabled={pending} className="w-full bg-teal-600 hover:bg-teal-700">
          {pending ? <Loader2 className="animate-spin" /> : <Lock />} Developer Login
        </Button>
      </form>
    </main>
  );
}
