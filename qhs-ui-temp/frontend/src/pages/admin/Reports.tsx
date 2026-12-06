import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ErrorState, LiveBadge, Panel, SkeletonRows, formatDate } from "@/components/qhs/DashBits";
import { apiGet } from "@/lib/api";
import type { ReportsResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

const tip = { borderRadius: 10, border: "1px solid #D9E2EC", fontSize: 12 };

export default function Reports() {
  const [months, setMonths] = useState<3 | 6 | 12>(6);
  const q = useQuery({ queryKey: ["admin", "reports", months], queryFn: () => apiGet<ReportsResponse>(`/admin/reports?months=${months}`) });
  const data = q.isError ? undefined : q.data;
  const monthly = (data?.monthly_registrations ?? []).map((p) => ({ ...p, label: new Date(`${p.period}-01T00:00:00`).toLocaleDateString(undefined, { month: "short", year: "2-digit" }) }));
  const totalInRange = monthly.reduce((s, p) => s + p.doctors + p.patients, 0);
  const trend = (data?.activity_trend ?? []).map((d) => ({ ...d, label: formatDate(d.date).slice(0, 6) }));
  const split = (data?.status_by_role ?? []).filter((s) => s.active + s.inactive > 0).map((s) => ({ ...s, role: s.role[0].toUpperCase() + s.role.slice(1) + "s" }));

  return (
    <div className="space-y-6 animate-rise">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="reports-page-title">Reports & Analytics</h1>
            <LiveBadge />
          </div>
          <p className="mt-1 text-muted-ink">Computed from PostgreSQL account and audit records (UTC).</p>
        </div>
        <div role="tablist" className="flex rounded-lg bg-white p-1 shadow-sm ring-1 ring-soft-border" data-testid="reports-range">
          {([3, 6, 12] as const).map((m) => (
            <button key={m} role="tab" aria-selected={months === m} onClick={() => setMonths(m)} data-testid={`reports-range-${m}`}
              className={cn("rounded-md px-3 py-1.5 text-xs font-semibold transition-colors", months === m ? "bg-navy text-white" : "text-muted-ink hover:text-navy")}>
              {m} months
            </button>
          ))}
        </div>
      </div>

      {q.isError && <ErrorState onRetry={() => q.refetch()} />}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="reports-summary">
        {[
          ["Doctors", data?.totals.doctors],
          ["Patients", data?.totals.patients],
          ["Admins", data?.totals.admins],
          [`New in ${months} months`, totalInRange],
        ].map(([label, v]) => (
          <div key={String(label)} className="rounded-2xl border border-soft-border bg-white p-5 shadow-sm">
            <div className="text-sm text-muted-ink">{label}</div>
            <div className="mt-1 font-heading text-3xl font-extrabold text-navy" data-testid={`reports-summary-${String(label).toLowerCase().replace(/\s+/g, "-")}`}>{q.isPending ? "—" : (v ?? 0)}</div>
          </div>
        ))}
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <Panel title="Monthly registrations" className="xl:col-span-2" testId="reports-monthly-panel">
          {q.isPending ? <SkeletonRows rows={5} /> : (
            <div className="h-72" data-testid="reports-monthly-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="#E4EBF2" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#627D98" }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#627D98" }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tip} cursor={{ fill: "#F4F7FA" }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="doctors" name="Doctors" fill="#102A43" radius={[6, 6, 0, 0]} barSize={18} />
                  <Bar dataKey="patients" name="Patients" fill="#087E8B" radius={[6, 6, 0, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel title="Active vs inactive" testId="reports-status-panel">
          {q.isPending ? <SkeletonRows rows={4} /> : (
            <div className="h-72" data-testid="reports-status-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={split} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#627D98" }} />
                  <YAxis type="category" dataKey="role" width={70} tick={{ fontSize: 12, fill: "#486581" }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tip} cursor={{ fill: "#F4F7FA" }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="active" name="Active" stackId="s" fill="#087E8B" barSize={20} />
                  <Bar dataKey="inactive" name="Inactive" stackId="s" fill="#BCCCDC" radius={[0, 6, 6, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
      </section>

      <Panel title="System activity · last 30 days" testId="reports-activity-panel">
        {q.isPending ? <SkeletonRows rows={5} /> : (
          <div className="h-72" data-testid="reports-activity-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="#E4EBF2" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#627D98" }} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#627D98" }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tip} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="logins" name="Sign-in events" stroke="#087E8B" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="account_changes" name="Account changes" stroke="#102A43" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="verifications" name="Verifications" stroke="#D97706" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Panel>
    </div>
  );
}
