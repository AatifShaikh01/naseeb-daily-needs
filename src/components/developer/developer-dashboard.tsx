"use client";

import { useActionState, useEffect } from "react";
import { Loader2, Plus, Power, PowerOff } from "lucide-react";
import { toast } from "sonner";

import {
  createAgencyAction,
  developerLogoutAction,
  setAgencyActiveAction,
  type DeveloperActionResult,
} from "@/lib/actions/developer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Agency = {
  id: number;
  name: string;
  slug: string;
  isActive: boolean;
  createdAt: Date;
  adminUsername: string | null;
};

export function DeveloperDashboard({ agencies }: { agencies: Agency[] }) {
  const [createState, createAction, creating] = useActionState<DeveloperActionResult | null, FormData>(createAgencyAction, null);
  const [activeState, activeAction, changing] = useActionState<DeveloperActionResult | null, FormData>(
    async (_prev, formData) => setAgencyActiveAction(formData),
    null,
  );

  useEffect(() => {
    if (createState?.ok) {
      toast.success("Agency workspace created");
    } else if (createState?.error) toast.error(createState.error);
  }, [createState]);

  useEffect(() => {
    if (activeState?.ok) toast.success("Agency status updated");
    else if (activeState?.error) toast.error(activeState.error);
  }, [activeState]);

  return (
    <main className="min-h-screen bg-[#07111f] px-4 py-6 text-slate-50 sm:py-8">
      <div className="mx-auto max-w-5xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-teal-400">Private SaaS control</p>
            <h1 className="mt-1 text-2xl font-bold text-white">Developer Dashboard</h1>
          </div>
          <form action={developerLogoutAction}>
            <Button type="submit" variant="outline" size="sm" className="border-slate-600 bg-slate-900 text-white hover:bg-slate-800 hover:text-white">
              Logout
            </Button>
          </form>
        </header>

        <Card className="mb-6 border-slate-700/80 bg-slate-900 text-slate-50 shadow-2xl">
          <CardHeader><CardTitle className="text-lg text-white">Create New Agency</CardTitle></CardHeader>
          <CardContent>
            <form action={createAction} className="grid gap-4 sm:grid-cols-2 md:grid-cols-[1fr_1fr_200px_auto] md:items-end">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-200" htmlFor="agency-name">Agency name</label>
                <input id="agency-name" name="name" required maxLength={100} className="h-11 w-full rounded-xl border border-slate-600 bg-[#0b1728] px-3 text-sm text-white placeholder:text-slate-500 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/20" />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-200" htmlFor="agency-id">Agency ID</label>
                <input id="agency-id" name="agencyId" required pattern="[a-z0-9-]{3,30}" placeholder="ayesha-agencies" className="h-11 w-full rounded-xl border border-slate-600 bg-[#0b1728] px-3 text-sm text-white placeholder:text-slate-500 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/20" />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-200" htmlFor="agency-pin">Initial Admin PIN</label>
                <input id="agency-pin" name="pin" type="password" inputMode="numeric" required pattern="[0-9]{4,8}" minLength={4} maxLength={8} className="h-11 w-full rounded-xl border border-slate-600 bg-[#0b1728] px-3 text-sm text-white tracking-widest outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/20" />
              </div>
              <Button type="submit" disabled={creating} className="h-11 bg-teal-500 font-semibold text-slate-950 hover:bg-teal-400 sm:col-span-2 md:col-span-1">
                {creating ? <Loader2 className="animate-spin" /> : <Plus />} Create
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="border-slate-700/80 bg-slate-900 text-slate-50 shadow-2xl">
          <CardHeader><CardTitle className="text-lg text-white">Agencies ({agencies.length})</CardTitle></CardHeader>
          <CardContent className="space-y-0 p-0">
            {agencies.map((agency) => (
              <div key={agency.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-700/80 px-5 py-4 first:border-t-0">
                <div className="min-w-0">
                  <p className="font-semibold text-white">{agency.name}</p>
                  <p className="mt-1 break-all text-xs text-slate-300">{agency.slug} · Admin: {agency.adminUsername ?? "—"}</p>
                </div>
                <form action={activeAction}>
                  <input type="hidden" name="id" value={agency.id} />
                  <input type="hidden" name="isActive" value={agency.isActive ? "false" : "true"} />
                  <Button
                    type="submit"
                    disabled={changing}
                    variant="outline"
                    size="sm"
                    className={
                      agency.isActive
                        ? "border-red-400/40 bg-red-500/10 text-red-200 hover:bg-red-500/20 hover:text-white"
                        : "border-teal-400/40 bg-teal-500/10 text-teal-200 hover:bg-teal-500/20 hover:text-white"
                    }
                  >
                    {agency.isActive ? <PowerOff /> : <Power />}
                    {agency.isActive ? "Deactivate" : "Activate"}
                  </Button>
                </form>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
