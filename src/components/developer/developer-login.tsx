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
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form action={formAction} className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl shadow-slate-200/70">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-700">Private access</p>
          <h1 className="mt-1 text-xl font-bold text-slate-950">Developer Console</h1>
        </div>
        <div className="space-y-1">
          <label htmlFor="developer-username" className="text-sm font-medium text-slate-700">Username</label>
          <input id="developer-username" name="username" required autoComplete="username" className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15" />
        </div>
        <div className="space-y-1">
          <label htmlFor="developer-pin" className="text-sm font-medium text-slate-700">PIN</label>
          <input id="developer-pin" name="pin" type="password" inputMode="numeric" required maxLength={8} autoComplete="current-password" className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm tracking-widest text-slate-950 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15" />
        </div>
        {state?.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p> : null}
        <Button type="submit" disabled={pending} className="w-full bg-teal-700 text-white hover:bg-teal-800">
          {pending ? <Loader2 className="animate-spin" /> : <Lock />} Developer Login
        </Button>
      </form>
    </main>
  );
}
