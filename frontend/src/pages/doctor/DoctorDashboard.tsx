import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  ClipboardList,
  ClipboardPlus,
  Dna,
  Info,
  Minus,
  OctagonAlert,
  TriangleAlert,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DemoBadge, ErrorState, Panel, SkeletonRows, StatusBadge, EmptyState, formatDate, timeAgo } from "@/components/qhs/DashBits";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/auth";
import type { AlertSeverity, DateRange, DoctorOverview, PatientRow, Trend } from "@/lib/types";
import { cn } from "@/lib/utils";

const KPI_ICONS: Record<string, LucideIcon> = {
  total_patients: Users,
  active_prescriptions: ClipboardList,
  pending_genetic_reviews: Dna,
  high_priority_alerts: TriangleAlert,
};
const KPI_LINKS: Record<string, string> = {
  total_patients: "/doctor/patients",
  active_prescriptions: "/doctor/prescriptions",
  pending_genetic_reviews: "/doctor/genetic-analysis",
  high_priority_alerts: "/doctor/clinical-alerts",
};
const TREND_ICON: Record<Trend, LucideIcon> = { up: ArrowUpRight, down: ArrowDownRight, flat: Minus };
const SEVERITY: Record<AlertSeverity, { label: string; Icon: LucideIcon; cls: string; dot: string }> = {
  critical: { label: "Critical", Icon: OctagonAlert, cls: "text-[#E12D39] bg-[#FEE2E2]", dot: "bg-[#E12D39]" },
  warning: { label: "Warning", Icon: TriangleAlert, cls: "text-[#B45309] bg-[#FEF3C7]", dot: "bg-[#D97706]" },
  info: { label: "Informational", Icon: Info, cls: "text-[#2D3A8C] bg-[#E0E8F9]", dot: "bg-[#4C63B6]" },
};
const ACTIVITY_ICON: Record<string, LucideIcon> = { patient_added: UserPlus, prescription: ClipboardPlus, genetic_update: Dna };
const RANGES: { value: DateRange; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

export function PatientProfileSheet({ patient, onClose }: { patient: PatientRow | null; onClose: () => void }) {
  return (
    <Sheet open={!!patient} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-md" data-testid="patient-profile-sheet">
        {patient && (
          <>
            <SheetHeader>
              <div className="flex items-center gap-2"><DemoBadge /></div>
              <SheetTitle className="font-heading text-xl text-navy">{patient.name}</SheetTitle>
              <SheetDescription>{patient.patient_id} · synthetic demo profile</SheetDescription>
            </SheetHeader>
            <dl className="grid grid-cols-2 gap-4 px-4 text-sm">
              {[
                ["Age", String(patient.age)],
                ["Sex", patient.sex === "F" ? "Female" : "Male"],
                ["Last visit", formatDate(patient.last_visit)],
                ["Conditions", patient.conditions.join(", ")],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-page p-3">
                  <dt className="text-xs text-muted-ink">{k}</dt>
                  <dd className="mt-0.5 font-medium text-navy">{v}</dd>
                </div>
              ))}
              <div className="rounded-xl bg-page p-3">
                <dt className="text-xs text-muted-ink">Genetic profile</dt>
                <dd className="mt-1"><StatusBadge value={patient.genetic_status} /></dd>
              </div>
              <div className="rounded-xl bg-page p-3">
                <dt className="text-xs text-muted-ink">Risk status</dt>
                <dd className="mt-1"><StatusBadge value={patient.risk_status} /></dd>
              </div>
            </dl>
            <p className="mx-4 mt-2 rounded-lg border border-soft-border p-3 text-xs text-muted-ink">
              Full patient records arrive with the Patient Management module. This profile is synthetic and not clinical guidance.
            </p>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function PatientsTable({ rows, onView, testPrefix = "recent-patients" }: { rows: PatientRow[]; onView?: (p: PatientRow) => void; testPrefix?: string }) {
  const navigate = useNavigate();
  if (rows.length === 0) return <EmptyState message="No patients match." testId={`${testPrefix}-empty`} />;
  return (
    <Table data-testid={`${testPrefix}-table`}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {["Patient ID", "Patient Name", "Age", "Last Visit", "Genetic Profile", "Risk", ""].map((h) => (
            <TableHead key={h} className="text-xs font-semibold uppercase tracking-wider text-muted-ink">{h}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((p) => (
          <TableRow key={p.patient_id} data-testid={`${testPrefix}-row-${p.patient_id}`} className="transition-colors hover:bg-page/70">
            <TableCell className="font-mono text-xs text-muted-ink">{p.patient_id}</TableCell>
            <TableCell className="font-medium text-navy">{p.name}</TableCell>
            <TableCell>{p.age}</TableCell>
            <TableCell className="text-muted-ink">{formatDate(p.last_visit)}</TableCell>
            <TableCell><StatusBadge value={p.genetic_status} /></TableCell>
            <TableCell><StatusBadge value={p.risk_status} /></TableCell>
            <TableCell className="text-right">
              <button
                onClick={() => navigate(`/doctor/patients/${p.patient_id}`)}
                data-testid={`${testPrefix}-view-${p.patient_id}`}
                className="rounded-lg border border-soft-border px-3 py-1.5 text-xs font-semibold text-teal transition-colors hover:border-teal hover:bg-light-teal"
              >
                View profile
              </button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default function DoctorDashboard() {
  const { data: user } = useMe();
  const navigate = useNavigate();
  const [range, setRange] = useState<DateRange>("30d");
  const [severity, setSeverity] = useState<AlertSeverity | "all">("all");
  const [activityTab, setActivityTab] = useState<"all" | "patient_added" | "prescription" | "genetic_update">("all");
  const [selected, setSelected] = useState<PatientRow | null>(null);

  const overview = useQuery({
    queryKey: ["doctor", "overview", range],
    queryFn: () => apiGet<DoctorOverview>(`/doctor/overview?range=${range}`),
    placeholderData: (prev) => prev,
  });
  const data = overview.isError ? undefined : overview.data;

  const today = data?.today ?? new Date().toISOString().slice(0, 10);
  const alerts = useMemo(() => (data?.alerts ?? []).filter((a) => severity === "all" || a.severity === severity), [data, severity]);
  const activity = useMemo(
    () => (data?.recent_activity ?? []).filter((a) => activityTab === "all" || a.kind === activityTab),
    [data, activityTab],
  );
  const chartData = (data?.registrations ?? []).map((p) => ({ ...p, label: formatDate(p.date).slice(0, 6) }));

  const quickActions = [
    { label: "Add Patient", Icon: UserPlus, testId: "quick-action-add-patient", run: () => { toast.info("Adding patients arrives with the Patient Management module (demo)."); navigate("/doctor/patients"); } },
    { label: "View Patients", Icon: Users, testId: "quick-action-view-patients", run: () => navigate("/doctor/patients") },
    { label: "Create Prescription", Icon: ClipboardPlus, testId: "quick-action-create-prescription", run: () => { toast.info("e-Prescribing arrives with the Prescriptions module (demo)."); navigate("/doctor/prescriptions"); } },
    { label: "Review Genetic Results", Icon: Dna, testId: "quick-action-review-genetic", run: () => navigate("/doctor/genetic-analysis") },
  ];

  return (
    <div className="space-y-6">
      {/* A. Welcome */}
      <section className="relative overflow-hidden rounded-2xl bg-deep-navy p-7 text-white sm:p-9 animate-rise" data-testid="doctor-welcome">
        <div className="pointer-events-none absolute -right-20 -top-24 size-80 rounded-full bg-teal/40 blur-3xl" />
        <Dna className="pointer-events-none absolute -bottom-6 right-8 hidden size-44 text-white/10 md:block" strokeWidth={1} />
        <div className="relative flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="text-sm text-[#9FB3C8]" data-testid="doctor-current-date">
              {new Date(`${today}T00:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </p>
            <h1 className="mt-2 font-heading text-3xl font-extrabold tracking-tight sm:text-4xl" data-testid="doctor-welcome-heading">
              Welcome back, Dr. {user?.full_name ?? ""}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm" data-testid="doctor-identity">
              <span className="rounded-full bg-white/10 px-3 py-1 text-[#E6FFFA]" data-testid="doctor-specialization">{user?.doctor?.specialization}</span>
              <span className="rounded-full bg-white/10 px-3 py-1 text-[#E6FFFA]" data-testid="doctor-hospital">{user?.doctor?.hospital_name}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#4FD1C5]/20 px-3 py-1 font-semibold text-[#4FD1C5]" data-testid="doctor-verification-status">
                <BadgeCheck className="size-3.5" /> {user?.doctor?.verification_status === "verified" ? "Verified" : user?.doctor?.verification_status}
              </span>
            </div>
            <p className="mt-3 max-w-xl text-[#BCCCDC]">Here's what's happening across your patient panel today. Patient data below is labelled demo data.</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {quickActions.slice(0, 3).map(({ label, Icon, testId, run }) => (
              <button
                key={label}
                onClick={run}
                data-testid={`welcome-${testId}`}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-4 text-sm font-semibold text-white backdrop-blur transition-[background-color,transform] duration-150 hover:-translate-y-0.5 hover:bg-white/20"
              >
                <Icon className="size-4 text-[#4FD1C5]" /> {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* B. KPIs */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="kpi-grid">
        {overview.isPending &&
          [0, 1, 2, 3].map((i) => <div key={i} className="h-36 animate-pulse rounded-2xl border border-soft-border bg-white" />)}
        {overview.isError && <div className="sm:col-span-2 xl:col-span-4"><ErrorState onRetry={() => overview.refetch()} /></div>}
        {data?.kpis.map((k, i) => {
          const Icon = KPI_ICONS[k.key] ?? Users;
          const T = TREND_ICON[k.trend];
          const alert = k.key === "high_priority_alerts";
          return (
            <motion.button
              key={k.key}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05, duration: 0.3 }}
              onClick={() => navigate(KPI_LINKS[k.key])}
              data-testid={`kpi-card-${k.key}`}
              className="group rounded-2xl border border-soft-border bg-white p-5 text-left shadow-sm transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-teal/40 hover:shadow-md"
            >
              <div className="flex items-start justify-between">
                <span className={cn("grid size-11 place-items-center rounded-xl transition-colors", alert ? "bg-[#FEE2E2] text-[#E12D39]" : "bg-light-teal text-teal group-hover:bg-teal group-hover:text-white")}>
                  <Icon className="size-5" />
                </span>
                <DemoBadge />
              </div>
              <div className="mt-4 text-sm font-medium text-muted-ink">{k.label}</div>
              <div className="mt-1 flex items-end justify-between">
                <span className="font-heading text-3xl font-extrabold text-navy" data-testid={`kpi-value-${k.key}`}>{k.value.toLocaleString()}</span>
                <span className={cn("inline-flex items-center gap-0.5 text-xs font-semibold", k.trend === "up" ? "text-teal" : k.trend === "down" ? "text-[#0D9488]" : "text-muted-ink")}>
                  <T className="size-3.5" /> {k.delta}
                </span>
              </div>
            </motion.button>
          );
        })}
      </section>

      {/* C. Patient overview */}
      <section className="grid gap-6 xl:grid-cols-3">
        <Panel
          title="Patient registrations"
          demo
          className="xl:col-span-2"
          testId="registrations-chart-panel"
          action={
            <div role="tablist" className="flex rounded-lg bg-page p-1" data-testid="date-range-filter">
              {RANGES.map((r) => (
                <button
                  key={r.value}
                  role="tab"
                  aria-selected={range === r.value}
                  onClick={() => setRange(r.value)}
                  data-testid={`date-range-${r.value}`}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors duration-150",
                    range === r.value ? "bg-white text-teal shadow-sm" : "text-muted-ink hover:text-navy",
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
          }
        >
          {overview.isPending ? (
            <SkeletonRows rows={5} />
          ) : overview.isError ? (
            <ErrorState onRetry={() => overview.refetch()} />
          ) : (
            <div className={cn("h-72 transition-opacity", overview.isFetching && "opacity-60")} data-testid="registrations-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="regFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#087E8B" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#087E8B" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#E4EBF2" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#627D98" }} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#627D98" }} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{ borderRadius: 10, border: "1px solid #D9E2EC", fontSize: 12 }}
                    formatter={(value: number) => [value, "New patients"]}
                    labelFormatter={(label: string) => label}
                  />
                  <Area type="monotone" dataKey="count" stroke="#087E8B" strokeWidth={2.5} fill="url(#regFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel title="Activity summary" demo testId="activity-summary-panel">
          {overview.isPending ? (
            <SkeletonRows rows={5} />
          ) : overview.isError ? (
            <ErrorState onRetry={() => overview.refetch()} />
          ) : (
            <>
              <p className="-mt-3 mb-3 text-xs text-muted-ink">Last {RANGES.find((r) => r.value === range)?.label}</p>
              <div className="h-60" data-testid="activity-summary-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.activity_summary ?? []} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="label" width={104} tick={{ fontSize: 12, fill: "#486581" }} tickLine={false} axisLine={false} />
                    <Tooltip cursor={{ fill: "#F4F7FA" }} contentStyle={{ borderRadius: 10, border: "1px solid #D9E2EC", fontSize: 12 }} formatter={(value: number) => [value, "Count"]} />
                    <Bar dataKey="value" fill="#102A43" radius={[0, 6, 6, 0]} barSize={14} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </Panel>
      </section>

      {/* D + E */}
      <section className="grid gap-6 xl:grid-cols-3">
        <Panel
          title="Recent patients"
          demo
          className="xl:col-span-2"
          testId="recent-patients-panel"
          action={
            <Link to="/doctor/patients" className="inline-flex items-center gap-1 text-sm font-semibold text-teal hover:underline" data-testid="recent-patients-view-all">
              View all <ArrowRight className="size-4" />
            </Link>
          }
        >
          {overview.isPending ? <SkeletonRows rows={6} /> : overview.isError ? <ErrorState onRetry={() => overview.refetch()} /> : (
            <PatientsTable rows={data?.recent_patients ?? []} />
          )}
        </Panel>

        <Panel title="Clinical alerts" demo testId="clinical-alerts-panel">
          <div className="-mt-1 mb-4 flex flex-wrap gap-1.5" data-testid="alert-severity-filter">
            {(["all", "critical", "warning", "info"] as const).map((s) => {
              const n = s === "all" ? (data?.alerts.length ?? 0) : (data?.alerts.filter((a) => a.severity === s).length ?? 0);
              return (
                <button
                  key={s}
                  onClick={() => setSeverity(s)}
                  data-testid={`alert-filter-${s}`}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                    severity === s ? "border-navy bg-navy text-white" : "border-soft-border text-muted-ink hover:border-navy/40 hover:text-navy",
                  )}
                >
                  {s === "all" ? "All" : SEVERITY[s].label} · {n}
                </button>
              );
            })}
          </div>
          {overview.isPending ? <SkeletonRows rows={4} /> : overview.isError ? <ErrorState onRetry={() => overview.refetch()} /> : alerts.length === 0 ? (
            <EmptyState message="No alerts at this level." testId="alerts-empty" />
          ) : (
            <ul className="space-y-3">
              {alerts.map((a) => {
                const s = SEVERITY[a.severity];
                return (
                  <li key={a.id} data-testid={`alert-item-${a.id}`} className="flex gap-3 rounded-xl border border-soft-border p-3.5 transition-colors hover:bg-page/60">
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", s.cls)}><s.Icon className="size-4" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-navy">{a.title}</span>
                        <span className="shrink-0 text-[11px] text-[#829AB1]">{timeAgo(a.time)}</span>
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-ink">{a.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </section>

      {/* F + G */}
      <section className="grid gap-6 xl:grid-cols-3">
        <Panel
          title="Recent activity"
          demo
          className="xl:col-span-2"
          testId="recent-activity-panel"
          action={
            <div className="flex flex-wrap gap-1.5" data-testid="activity-filter">
              {([
                ["all", "All"],
                ["patient_added", "Patients"],
                ["prescription", "Prescriptions"],
                ["genetic_update", "Genetic updates"],
              ] as const).map(([v, l]) => (
                <button
                  key={v}
                  onClick={() => setActivityTab(v)}
                  data-testid={`activity-filter-${v}`}
                  className={cn("rounded-full px-3 py-1 text-xs font-semibold transition-colors", activityTab === v ? "bg-light-teal text-teal" : "text-muted-ink hover:text-navy")}
                >
                  {l}
                </button>
              ))}
            </div>
          }
        >
          {overview.isPending ? <SkeletonRows rows={4} /> : overview.isError ? <ErrorState onRetry={() => overview.refetch()} /> : activity.length === 0 ? (
            <EmptyState message="No recent activity." />
          ) : (
            <ol className="relative space-y-4 before:absolute before:left-[17px] before:top-2 before:h-[calc(100%-16px)] before:w-px before:bg-soft-border">
              {activity.map((a) => {
                const Icon = ACTIVITY_ICON[a.kind] ?? Users;
                return (
                  <li key={a.id} className="relative flex items-start gap-3" data-testid={`activity-item-${a.id}`}>
                    <span className="relative z-10 grid size-9 shrink-0 place-items-center rounded-full border-4 border-white bg-light-teal text-teal"><Icon className="size-4" /></span>
                    <div className="flex-1 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-navy">{a.title}</span>
                        <span className="text-xs text-[#829AB1]">{timeAgo(a.time)}</span>
                      </div>
                      <p className="text-sm text-muted-ink">{a.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>

        <Panel title="Quick actions" testId="quick-actions-panel">
          <div className="grid grid-cols-2 gap-3">
            {quickActions.map(({ label, Icon, testId, run }) => (
              <button
                key={label}
                onClick={run}
                data-testid={testId}
                className="group flex flex-col items-start gap-3 rounded-xl border border-soft-border p-4 text-left transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-teal/50 hover:shadow-md"
              >
                <span className="grid size-10 place-items-center rounded-lg bg-light-teal text-teal transition-colors group-hover:bg-teal group-hover:text-white"><Icon className="size-5" /></span>
                <span className="text-sm font-semibold text-navy">{label}</span>
              </button>
            ))}
          </div>
        </Panel>
      </section>

      <PatientProfileSheet patient={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
