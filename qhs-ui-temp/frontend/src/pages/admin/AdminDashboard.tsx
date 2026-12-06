import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, BadgeCheck, Stethoscope, UserCheck, UserRound, UserX, type LucideIcon } from "lucide-react";
import { EmptyState, ErrorState, LiveBadge, Panel, SkeletonRows, formatDate, timeAgo } from "@/components/qhs/DashBits";
import { apiGet } from "@/lib/api";
import { actionLabel, describeAudit } from "@/lib/admin";
import { useMe } from "@/lib/auth";
import type { AdminStats } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function AdminDashboard() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["admin", "stats"], queryFn: () => apiGet<AdminStats>("/admin/stats") });
  const data = q.isError ? undefined : q.data;

  const kpis: { key: string; label: string; value: number | undefined; Icon: LucideIcon; to: string; tone?: string }[] = [
    { key: "doctors", label: "Registered doctors", value: data?.totals.doctors, Icon: Stethoscope, to: "/admin/users?tab=doctor" },
    { key: "patients", label: "Registered patients", value: data?.totals.patients, Icon: UserRound, to: "/admin/users?tab=patient" },
    { key: "active", label: "Active accounts", value: data?.active_accounts, Icon: UserCheck, to: "/admin/users?status=active" },
    { key: "inactive", label: "Inactive accounts", value: data?.inactive_accounts, Icon: UserX, to: "/admin/users?status=inactive", tone: "muted" },
    { key: "pending", label: "Pending verifications", value: data?.pending_verifications, Icon: BadgeCheck, to: "/admin/verifications", tone: "warn" },
  ];
  const chart = (data?.registrations_30d ?? []).map((p) => ({ ...p, label: formatDate(p.period).slice(0, 6) }));
  const hasRegs = chart.some((p) => p.doctors + p.patients > 0);

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-deep-navy p-7 text-white sm:p-9 animate-rise" data-testid="admin-welcome">
        <div className="pointer-events-none absolute -right-20 -top-24 size-80 rounded-full bg-teal/40 blur-3xl" />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm text-[#9FB3C8]">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
            <h1 className="mt-2 font-heading text-3xl font-extrabold tracking-tight sm:text-4xl" data-testid="admin-welcome-heading">Welcome back, {me?.full_name ?? ""}</h1>
            <p className="mt-2 max-w-xl text-[#BCCCDC]">Accounts, verification and audit for the QHS platform.</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button onClick={() => navigate("/admin/verifications")} data-testid="welcome-review-verifications" className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-hover">
              Review verifications {data ? `(${data.pending_verifications})` : ""}
            </button>
            <button onClick={() => navigate("/admin/users?add=1")} data-testid="welcome-add-user" className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20">
              Add user
            </button>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5" data-testid="admin-kpi-grid">
        {q.isPending && [0, 1, 2, 3, 4].map((i) => <div key={i} className="h-32 animate-pulse rounded-2xl border border-soft-border bg-white" />)}
        {q.isError && <div className="sm:col-span-2 xl:col-span-5"><ErrorState onRetry={() => q.refetch()} /></div>}
        {data && kpis.map((k, i) => (
          <motion.div key={k.key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
            <Link to={k.to} data-testid={`admin-kpi-${k.key}`} className="group block rounded-2xl border border-soft-border bg-white p-5 shadow-sm transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-teal/40 hover:shadow-md">
              <div className="flex items-start justify-between">
                <span className={cn("grid size-10 place-items-center rounded-xl", k.tone === "warn" ? "bg-[#FEF3C7] text-[#B45309]" : k.tone === "muted" ? "bg-page text-muted-ink" : "bg-light-teal text-teal group-hover:bg-teal group-hover:text-white")}>
                  <k.Icon className="size-5" />
                </span>
                <LiveBadge />
              </div>
              <div className="mt-4 text-sm font-medium text-muted-ink">{k.label}</div>
              <div className="mt-1 font-heading text-3xl font-extrabold text-navy" data-testid={`admin-kpi-${k.key}-value`}>{k.value ?? 0}</div>
            </Link>
          </motion.div>
        ))}
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <Panel title="User registrations · last 30 days" className="xl:col-span-2" testId="admin-registrations-panel" action={<LiveBadge />}>
          {q.isPending ? <SkeletonRows rows={5} /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : !hasRegs ? (
            <EmptyState message="No registrations in the last 30 days." testId="admin-registrations-empty" />
          ) : (
            <div className="h-72" data-testid="admin-registrations-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chart} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="#E4EBF2" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#627D98" }} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#627D98" }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #D9E2EC", fontSize: 12 }} />
                  <Area type="monotone" dataKey="patients" name="Patients" stackId="1" stroke="#087E8B" fill="#087E8B" fillOpacity={0.25} strokeWidth={2} />
                  <Area type="monotone" dataKey="doctors" name="Doctors" stackId="1" stroke="#102A43" fill="#102A43" fillOpacity={0.2} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel title="System activity · 7 days" testId="admin-activity-panel" action={<LiveBadge />}>
          {q.isPending ? <SkeletonRows rows={4} /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : (data?.activity_7d.length ?? 0) === 0 ? (
            <EmptyState message="No activity recorded yet." />
          ) : (
            <div className="h-64" data-testid="admin-activity-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.activity_7d ?? []} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <XAxis type="number" hide allowDecimals={false} />
                  <YAxis type="category" dataKey="category" width={130} tick={{ fontSize: 12, fill: "#486581" }} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: "#F4F7FA" }} contentStyle={{ borderRadius: 10, border: "1px solid #D9E2EC", fontSize: 12 }} formatter={(value: number) => [value, "Events"]} />
                  <Bar dataKey="count" fill="#087E8B" radius={[0, 6, 6, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
      </section>

      <Panel
        title="Recent administrative activity"
        testId="admin-recent-activity-panel"
        action={<Link to="/admin/audit-logs" className="inline-flex items-center gap-1 text-sm font-semibold text-teal hover:underline" data-testid="admin-recent-activity-view-all">Full audit log <ArrowRight className="size-4" /></Link>}
      >
        {q.isPending ? <SkeletonRows rows={4} /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : (data?.recent_admin_activity.length ?? 0) === 0 ? (
          <EmptyState message="No admin actions yet. Approvals, account changes and settings updates will appear here." testId="admin-recent-activity-empty" />
        ) : (
          <ul className="divide-y divide-soft-border">
            {data?.recent_admin_activity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3" data-testid={`admin-activity-${a.id}`}>
                <div>
                  <span className="text-sm font-semibold text-navy">{actionLabel(a.action)}</span>
                  <span className="text-sm text-muted-ink"> · {a.target_email ?? "—"}</span>
                  {describeAudit(a) && <p className="text-xs text-[#829AB1]">{describeAudit(a)}</p>}
                </div>
                <span className="text-xs text-muted-ink">{a.actor_email} · {timeAgo(a.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
