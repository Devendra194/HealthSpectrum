import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, BadgeCheck, Ban, Hourglass, Stethoscope, UserRound, XCircle, type LucideIcon } from "lucide-react";
import { EmptyState, ErrorState, LiveBadge, Panel, SkeletonRows, formatDate, timeAgo } from "@/components/qhs/DashBits";
import { apiGet } from "@/lib/api";
import { describeAudit, eventLabel } from "@/lib/admin";
import { useMe } from "@/lib/auth";
import type { AdminDashboardData } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function AdminDashboard() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["admin", "dashboard"], queryFn: () => apiGet<AdminDashboardData>("/admin/dashboard") });
  const data = q.isError ? undefined : q.data;

  const kpis: { key: string; label: string; value: number | undefined; Icon: LucideIcon; to: string; tone?: string }[] = [
    { key: "doctors", label: "Registered doctors", value: data?.total_doctors, Icon: Stethoscope, to: "/qhs-control/doctors" },
    { key: "patients", label: "Registered patients", value: data?.total_patients, Icon: UserRound, to: "/qhs-control/patients" },
    { key: "pending", label: "Pending approvals", value: data?.pending_doctors, Icon: Hourglass, to: "/qhs-control/doctor-verification", tone: "warn" },
    { key: "verified", label: "Verified doctors", value: data?.verified_doctors, Icon: BadgeCheck, to: "/qhs-control/doctors?verification=verified" },
    { key: "rejected", label: "Rejected doctors", value: data?.rejected_doctors, Icon: XCircle, to: "/qhs-control/doctors?verification=rejected", tone: "muted" },
    { key: "suspended", label: "Suspended accounts", value: data?.suspended_accounts, Icon: Ban, to: "/qhs-control/patients?status=suspended", tone: "danger" },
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
            <p className="mt-2 max-w-xl text-[#BCCCDC]">Doctor verification, account status and audit for the QHS platform.</p>
          </div>
          <button onClick={() => navigate("/qhs-control/doctor-verification")} data-testid="welcome-review-verifications" className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-hover">
            Review pending doctors {data ? `(${data.pending_doctors})` : ""}
          </button>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6" data-testid="admin-kpi-grid">
        {q.isPending && [0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-32 animate-pulse rounded-2xl border border-soft-border bg-white" />)}
        {q.isError && <div className="sm:col-span-2 xl:col-span-6"><ErrorState onRetry={() => q.refetch()} /></div>}
        {data && kpis.map((k, i) => (
          <motion.div key={k.key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
            <Link to={k.to} data-testid={`admin-kpi-${k.key}`} className="group block h-full rounded-2xl border border-soft-border bg-white p-5 shadow-sm transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-teal/40 hover:shadow-md">
              <span className={cn("grid size-10 place-items-center rounded-xl",
                k.tone === "warn" ? "bg-[#FEF3C7] text-[#B45309]" : k.tone === "danger" ? "bg-[#FEE2E2] text-[#9B1C1C]" : k.tone === "muted" ? "bg-page text-muted-ink" : "bg-light-teal text-teal group-hover:bg-teal group-hover:text-white")}>
                <k.Icon className="size-5" />
              </span>
              <div className="mt-4 text-sm font-medium text-muted-ink">{k.label}</div>
              <div className="mt-1 font-heading text-3xl font-extrabold text-navy" data-testid={`admin-kpi-${k.key}-value`}>{k.value ?? 0}</div>
            </Link>
          </motion.div>
        ))}
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <Panel title="Registrations · last 30 days" className="xl:col-span-2" testId="admin-registrations-panel" action={<LiveBadge />}>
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

        <Panel
          title="Recent admin actions"
          testId="admin-recent-activity-panel"
          action={<Link to="/qhs-control/audit-logs" className="inline-flex items-center gap-1 text-sm font-semibold text-teal hover:underline" data-testid="admin-recent-activity-view-all">Audit log <ArrowRight className="size-4" /></Link>}
        >
          {q.isPending ? <SkeletonRows rows={4} /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : (data?.recent_admin_activity.length ?? 0) === 0 ? (
            <EmptyState message="No admin actions yet. Verification and account decisions will appear here." testId="admin-recent-activity-empty" />
          ) : (
            <ul className="divide-y divide-soft-border">
              {data?.recent_admin_activity.map((a) => (
                <li key={a.id} className="py-3" data-testid={`admin-activity-${a.id}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-navy">{eventLabel(a.event_type)}</span>
                    <span className="text-xs text-muted-ink">{timeAgo(a.timestamp)}</span>
                  </div>
                  <p className="text-xs text-muted-ink">{a.target_email ?? "—"} · by {a.actor_email}</p>
                  <p className="text-xs text-[#829AB1]">{describeAudit(a)}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </section>
    </div>
  );
}
