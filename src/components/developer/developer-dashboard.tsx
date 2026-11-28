"use client";

import { useActionState, useEffect } from "react";
import { Archive, CalendarClock, Download, Loader2, Plus, Power, PowerOff, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import {
  archiveAgencyAction,
  createAgencyAction,
  developerLogoutAction,
  resetAgencyAdminPinAction,
  restoreAgencyAction,
  setAgencyActiveAction,
  updateAgencyPlanAction,
  type DeveloperActionResult,
} from "@/lib/actions/developer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";

type Agency = {
  id: number;
  name: string;
  slug: string;
  isActive: boolean;
  createdAt: Date;
  archivedAt: Date | null;
  planStartedAt: string;
  planExpiresAt: string | null;
  salePrice: string;
  annualMaintenance: string;
  purchasesEnabled: boolean;
  reportsEnabled: boolean;
  adminUsername: string | null;
};

function oneYearAfter(date: string): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCFullYear(result.getUTCFullYear() + 1);
  return result.toISOString().slice(0, 10);
}

function money(value: string | number): string {
  return `₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function Field({
  label,
  id,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; id: string }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium text-slate-700" htmlFor={id}>{label}</label>
      <input
        id={id}
        {...props}
        className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950 placeholder:text-slate-400 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
      />
    </div>
  );
}

export function DeveloperDashboard({ agencies, today }: { agencies: Agency[]; today: string }) {
  const [createState, createAction, creating] = useActionState<DeveloperActionResult | null, FormData>(createAgencyAction, null);
  const [activeState, activeAction, changing] = useActionState<DeveloperActionResult | null, FormData>(
    async (_prev, formData) => setAgencyActiveAction(formData),
    null,
  );
  const [planState, planAction, savingPlan] = useActionState<DeveloperActionResult | null, FormData>(
    async (_prev, formData) => updateAgencyPlanAction(formData),
    null,
  );
  const [archiveState, archiveAction, archiving] = useActionState<DeveloperActionResult | null, FormData>(
    async (_prev, formData) => archiveAgencyAction(formData),
    null,
  );
  const [restoreState, restoreAction, restoring] = useActionState<DeveloperActionResult | null, FormData>(
    async (_prev, formData) => restoreAgencyAction(formData),
    null,
  );
  const [pinState, pinAction, resettingPin] = useActionState<DeveloperActionResult | null, FormData>(
    async (_prev, formData) => resetAgencyAdminPinAction(formData),
    null,
  );

  useEffect(() => {
    if (createState?.ok) toast.success("Agency and plan created");
    else if (createState?.error) toast.error(createState.error);
  }, [createState]);
  useEffect(() => {
    if (activeState?.ok) toast.success("Agency access updated");
    else if (activeState?.error) toast.error(activeState.error);
  }, [activeState]);
  useEffect(() => {
    if (planState?.ok) toast.success("Plan and module controls saved");
    else if (planState?.error) toast.error(planState.error);
  }, [planState]);
  useEffect(() => {
    if (archiveState?.ok) toast.success("Agency archived; its data is preserved");
    else if (archiveState?.error) toast.error(archiveState.error);
  }, [archiveState]);
  useEffect(() => {
    if (restoreState?.ok) toast.success("Agency restored; plan expiry still applies");
    else if (restoreState?.error) toast.error(restoreState.error);
  }, [restoreState]);
  useEffect(() => {
    if (pinState?.ok) toast.success("Admin PIN reset; they must change it at next login");
    else if (pinState?.error) toast.error(pinState.error);
  }, [pinState]);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-700">Private SaaS control</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Developer Dashboard</h1>
            <p className="mt-1 text-sm text-slate-600">Manage agency access, plans, renewals and optional modules.</p>
          </div>
          <form action={developerLogoutAction}>
            <Button type="submit" variant="outline" className="border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-950">
              Logout
            </Button>
          </form>
        </header>

        <Card className="mb-6 border-slate-200 bg-white text-slate-900 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg text-slate-950">Create New Agency</CardTitle>
            <p className="text-sm text-slate-600">A new workspace starts empty. Sale price is one-time; maintenance is yearly.</p>
          </CardHeader>
          <CardContent>
            <form action={createAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field id="agency-name" name="name" label="Agency name" required maxLength={100} placeholder="e.g. Amar Agencies" />
              <Field id="agency-id" name="agencyId" label="Agency ID / login" required pattern="[a-z0-9-]{3,30}" placeholder="amar-agencies" />
              <Field id="agency-pin" name="pin" label="Initial admin PIN" type="password" inputMode="numeric" required pattern="[0-9]{4,8}" minLength={4} maxLength={8} placeholder="4–8 digits" />
              <Field id="agency-expiry" name="planExpiresAt" label="Plan expiry" type="date" required min={today} defaultValue={oneYearAfter(today)} />
              <Field id="agency-sale-price" name="salePrice" label="One-time sale price (₹)" type="number" min="0" max="9999999999.99" step="0.01" required defaultValue="0.00" />
              <Field id="agency-maintenance" name="annualMaintenance" label="Yearly maintenance (₹)" type="number" min="0" max="9999999999.99" step="0.01" required defaultValue="0.00" />
              <div className="flex items-end sm:col-span-2 lg:col-span-2">
                <Button type="submit" disabled={creating} className="h-10 w-full bg-teal-700 font-semibold text-white hover:bg-teal-800 sm:w-auto">
                  {creating ? <Loader2 className="animate-spin" /> : <Plus />} Create Agency
                </Button>
              </div>
            </form>
            <p className="mt-3 text-xs text-slate-500">The admin must change this PIN on first login. Expired plans block login but keep agency data intact.</p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white text-slate-900 shadow-sm">
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle className="text-lg text-slate-950">Agencies & Plans</CardTitle>
              <p className="mt-1 text-sm text-slate-600">Review sale date, expiry, maintenance and access.</p>
            </div>
            <span className="rounded-full bg-teal-50 px-3 py-1 text-sm font-semibold text-teal-800">{agencies.length} total</span>
          </CardHeader>
          <CardContent className="space-y-4 pt-1">
            {agencies.map((agency) => {
              const expired = Boolean(agency.planExpiresAt && agency.planExpiresAt < today);
              const state = agency.archivedAt ? "Archived" : !agency.isActive ? "Inactive" : expired ? "Expired" : "Active";
              const stateClass = agency.archivedAt || expired
                ? "bg-amber-100 text-amber-800"
                : agency.isActive
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-slate-200 text-slate-700";
              return (
                <article key={agency.id} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold text-slate-950">{agency.name}</h2>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${stateClass}`}>{state}</span>
                      </div>
                      <p className="mt-1 break-all text-sm text-slate-600">
                        Agency ID: <span className="font-medium text-slate-800">{agency.slug}</span>
                        <span className="mx-2 text-slate-300">·</span>
                        Admin login: <span className="font-medium text-slate-800">{agency.adminUsername ?? "—"}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {agency.archivedAt ? (
                        <form action={restoreAction}>
                          <input type="hidden" name="id" value={agency.id} />
                          <Button type="submit" disabled={restoring} variant="outline" size="sm" className="border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50">
                            {restoring ? <Loader2 className="animate-spin" /> : <Power />} Restore
                          </Button>
                        </form>
                      ) : (
                        <>
                          <form action={activeAction}>
                            <input type="hidden" name="id" value={agency.id} />
                            <input type="hidden" name="isActive" value={agency.isActive ? "false" : "true"} />
                            <Button type="submit" disabled={changing} variant="outline" size="sm" className="border-slate-300 bg-white text-slate-700">
                              {agency.isActive ? <PowerOff /> : <Power />}{agency.isActive ? "Deactivate" : "Activate"}
                            </Button>
                          </form>
                          <form action={archiveAction} onSubmit={(event) => {
                            if (!window.confirm(`Archive ${agency.name}? Login will stop, but all agency data will be preserved.`)) event.preventDefault();
                          }}>
                            <input type="hidden" name="id" value={agency.id} />
                            <Button type="submit" disabled={archiving} variant="outline" size="sm" className="border-amber-300 bg-white text-amber-800 hover:bg-amber-50">
                              {archiving ? <Loader2 className="animate-spin" /> : <Archive />} Archive
                            </Button>
                          </form>
                        </>
                      )}
                      <a href={`/developer/agencies/${agency.id}/export`} className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-100">
                        <Download className="h-4 w-4" /> Export data
                      </a>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700 sm:grid-cols-2 lg:grid-cols-4">
                    <p>Added: <span className="font-medium">{formatDate(agency.createdAt.toISOString().slice(0, 10))}</span></p>
                    <p>Plan started: <span className="font-medium">{formatDate(agency.planStartedAt)}</span></p>
                    <p>Expires: <span className="font-medium">{agency.planExpiresAt ? formatDate(agency.planExpiresAt) : "Not set"}</span></p>
                    <p>Sale price: <span className="font-medium">{money(agency.salePrice)}</span></p>
                    <p>Yearly maintenance: <span className="font-medium">{money(agency.annualMaintenance)}</span></p>
                    <p>Modules: <span className="font-medium">{[
                      agency.purchasesEnabled ? "Purchases" : null,
                      agency.reportsEnabled ? "Reports" : null,
                    ].filter(Boolean).join(", ") || "Core only"}</span></p>
                  </div>

                  <details className="mt-4 rounded-xl border border-slate-200">
                    <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-slate-800">
                      <CalendarClock className="h-4 w-4 text-teal-700" /> Edit plan, renewal & modules
                    </summary>
                    <form action={planAction} className="grid gap-4 border-t border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-4">
                      <input type="hidden" name="id" value={agency.id} />
                      <Field id={`plan-start-${agency.id}`} name="planStartedAt" label="Plan start date" type="date" required defaultValue={agency.planStartedAt} />
                      <Field id={`plan-expiry-${agency.id}`} name="planExpiresAt" label="Expiry / renewal date" type="date" required defaultValue={agency.planExpiresAt ?? ""} />
                      <Field id={`sale-price-${agency.id}`} name="salePrice" label="One-time sale price (₹)" type="number" min="0" max="9999999999.99" step="0.01" required defaultValue={agency.salePrice} />
                      <Field id={`maintenance-${agency.id}`} name="annualMaintenance" label="Yearly maintenance (₹)" type="number" min="0" max="9999999999.99" step="0.01" required defaultValue={agency.annualMaintenance} />
                      <label className="flex items-center gap-2 text-sm text-slate-700">
                        <input type="checkbox" name="purchasesEnabled" defaultChecked={agency.purchasesEnabled} className="h-4 w-4 accent-teal-700" />
                        Purchases module
                      </label>
                      <label className="flex items-center gap-2 text-sm text-slate-700">
                        <input type="checkbox" name="reportsEnabled" defaultChecked={agency.reportsEnabled} className="h-4 w-4 accent-teal-700" />
                        Reports module
                      </label>
                      <div className="sm:col-span-2 lg:col-span-2">
                        <Button type="submit" disabled={savingPlan} size="sm" className="bg-teal-700 text-white hover:bg-teal-800">
                          {savingPlan ? <Loader2 className="animate-spin" /> : <RefreshCw />} Save plan & modules
                        </Button>
                      </div>
                    </form>
                  </details>

                  <details className="mt-3 rounded-xl border border-slate-200">
                    <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-800">Reset agency admin PIN</summary>
                    <form action={pinAction} className="flex flex-wrap items-end gap-3 border-t border-slate-200 p-4">
                      <input type="hidden" name="id" value={agency.id} />
                      <Field id={`reset-pin-${agency.id}`} name="pin" label="New PIN (4–8 digits)" type="password" inputMode="numeric" required pattern="[0-9]{4,8}" minLength={4} maxLength={8} />
                      <Button type="submit" disabled={resettingPin} size="sm" variant="outline" className="border-slate-300 bg-white text-slate-700">
                        {resettingPin ? <Loader2 className="animate-spin" /> : <RefreshCw />} Reset PIN
                      </Button>
                    </form>
                  </details>
                </article>
              );
            })}
            {agencies.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">No agencies yet. Create the first agency above.</p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
