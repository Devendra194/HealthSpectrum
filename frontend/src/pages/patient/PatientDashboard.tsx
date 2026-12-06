import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  ArrowRight,
  BellRing,
  Check,
  CircleDashed,
  ClipboardList,
  Dna,
  FileText,
  Pill,
  SkipForward,
  Stethoscope,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DemoBadge, EmptyState, ErrorState, Panel, SkeletonRows, StatusBadge, formatDate, formatDateTime, timeAgo } from "@/components/qhs/DashBits";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/auth";
import type { DoseStatus, PatientOverview, PatientPrescription } from "@/lib/types";
import { cn } from "@/lib/utils";

const DOSE_STYLE: Record<DoseStatus, { Icon: LucideIcon; ring: string; label: string }> = {
  taken: { Icon: Check, ring: "bg-teal text-white", label: "Taken" },
  skipped: { Icon: SkipForward, ring: "bg-[#FEF3C7] text-[#B45309]", label: "Skipped" },
  pending: { Icon: CircleDashed, ring: "bg-[#E0E8F9] text-[#2D3A8C]", label: "Pending" },
};
const ACTIVITY_ICON: Record<string, LucideIcon> = { medicine: Pill, genetic_update: Dna, prescription: ClipboardList, visit: Stethoscope };

function ProgressRing({ percent }: { percent: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 72 72" className="size-20 -rotate-90" data-testid="profile-completion-ring">
      <circle cx="36" cy="36" r={r} stroke="rgba(255,255,255,0.15)" strokeWidth="7" fill="none" />
      <motion.circle
        cx="36" cy="36" r={r} stroke="#4FD1C5" strokeWidth="7" fill="none" strokeLinecap="round"
        strokeDasharray={c}
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: c * (1 - percent / 100) }}
        transition={{ duration: 0.9, ease: "easeOut" }}
      />
    </svg>
  );
}

export default function PatientDashboard() {
  const { data: user } = useMe();
  const overview = useQuery({ queryKey: ["patient", "overview"], queryFn: () => apiGet<PatientOverview>("/patient/overview") });
  const data = overview.isError ? undefined : overview.data;
  const [overrides, setOverrides] = useState<Record<string, DoseStatus>>({});
  const [rx, setRx] = useState<PatientPrescription | null>(null);

  const schedule = (data?.schedule_today ?? []).map((d) => ({ ...d, status: overrides[d.id] ?? d.status }));
  const counts = { taken: 0, skipped: 0, pending: 0 } as Record<DoseStatus, number>;
  schedule.forEach((d) => (counts[d.status] += 1));

  const mark = (id: string, status: DoseStatus) => {
    setOverrides((o) => ({ ...o, [id]: status }));
    toast.success(`Marked as ${status} (demo — not saved)`);
  };

  const cards = data
    ? [
        { key: "genetic", label: "Genetic Profile Status", value: data.genetic_status, Icon: Dna, to: "/patient/genetic-report" },
        { key: "prescriptions", label: "Active Prescriptions", value: String(data.active_prescriptions), Icon: ClipboardList, to: "/patient/prescriptions" },
        { key: "upcoming", label: "Upcoming Medicines Today", value: String(counts.pending), Icon: Pill, to: "/patient/medicine-schedule" },
        { key: "allergies", label: "Allergy Information", value: data.allergies.length ? data.allergies.join(", ") : "None recorded", Icon: TriangleAlert, to: "/patient/allergies" },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* A. Welcome */}
      <section className="relative overflow-hidden rounded-2xl bg-deep-navy p-7 text-white sm:p-9 animate-rise" data-testid="patient-welcome">
        <div className="pointer-events-none absolute -right-20 -top-24 size-80 rounded-full bg-teal/40 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm text-[#9FB3C8]" data-testid="patient-current-date">
              {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
            </p>
            <h1 className="mt-2 font-heading text-3xl font-extrabold tracking-tight sm:text-4xl" data-testid="patient-welcome-heading">
              Welcome back, {user?.full_name ?? ""}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm" data-testid="patient-identity">
              <span className="rounded-full bg-[#4FD1C5]/20 px-3 py-1 font-mono font-semibold text-[#4FD1C5]" data-testid="patient-health-id">
                Health ID {user?.patient?.health_id}
              </span>
              {user?.patient?.blood_group && <span className="rounded-full bg-white/10 px-3 py-1 text-[#E6FFFA]" data-testid="patient-blood-group">Blood group {user.patient.blood_group}</span>}
              {user?.patient?.city && <span className="rounded-full bg-white/10 px-3 py-1 text-[#E6FFFA]" data-testid="patient-city">{user.patient.city}</span>}
            </div>
            <p className="mt-3 max-w-xl text-[#BCCCDC]">Your health at a glance — medicines, reports and reminders in one place.</p>
          </div>
          <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur" data-testid="profile-completion">
            <div className="relative">
              <ProgressRing percent={data?.profile_completion.percent ?? 0} />
              <span className="absolute inset-0 grid place-items-center font-heading text-lg font-extrabold" data-testid="profile-completion-percent">
                {data ? `${data.profile_completion.percent}%` : "—"}
              </span>
            </div>
            <div className="max-w-[220px]">
              <div className="text-sm font-semibold">Profile completion</div>
              <p className="mt-0.5 text-xs text-[#BCCCDC]">
                {data?.profile_completion.missing.length ? `Add: ${data.profile_completion.missing.join(", ")}` : "Your profile is complete."}
              </p>
              <Link to="/patient/profile" className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#4FD1C5] hover:underline" data-testid="profile-completion-link">
                View profile <ArrowRight className="size-3" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* B. Overview cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="patient-overview-cards">
        {overview.isPending && [0, 1, 2, 3].map((i) => <div key={i} className="h-32 animate-pulse rounded-2xl border border-soft-border bg-white" />)}
        {overview.isError && <div className="sm:col-span-2 xl:col-span-4"><ErrorState onRetry={() => overview.refetch()} /></div>}
        {cards.map(({ key, label, value, Icon, to }, i) => (
          <motion.div key={key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <Link
              to={to}
              data-testid={`patient-card-${key}`}
              className="group block h-full rounded-2xl border border-soft-border bg-white p-5 shadow-sm transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-teal/40 hover:shadow-md"
            >
              <div className="flex items-start justify-between">
                <span className={cn("grid size-11 place-items-center rounded-xl transition-colors", key === "allergies" ? "bg-[#FEF3C7] text-[#B45309]" : "bg-light-teal text-teal group-hover:bg-teal group-hover:text-white")}>
                  <Icon className="size-5" />
                </span>
              </div>
              <div className="mt-4 text-sm font-medium text-muted-ink">{label}</div>
              <div className="mt-1 font-heading text-xl font-extrabold text-navy" data-testid={`patient-card-${key}-value`}>{value}</div>
            </Link>
          </motion.div>
        ))}
      </section>

      {/* C + D */}
      <section className="grid gap-6 xl:grid-cols-3">
        <Panel
          title="Today's medicine schedule"
         
          className="xl:col-span-2"
          testId="medicine-schedule-panel"
          action={
            <div className="flex gap-2 text-xs" data-testid="dose-status-summary">
              {(Object.keys(DOSE_STYLE) as DoseStatus[]).map((s) => (
                <span key={s} className="inline-flex items-center gap-1 rounded-full bg-page px-2.5 py-1 font-semibold text-muted-ink">
                  {DOSE_STYLE[s].label} · <span data-testid={`dose-count-${s}`}>{counts[s]}</span>
                </span>
              ))}
            </div>
          }
        >
          <p className="-mt-2 mb-4 text-xs text-muted-ink">Dosages are shown on your prescription label — QHS demo does not display doses.</p>
          {overview.isPending ? <SkeletonRows rows={5} /> : overview.isError ? <ErrorState onRetry={() => overview.refetch()} /> : schedule.length === 0 ? (
            <EmptyState message="No medicines scheduled today." />
          ) : (
            <ol className="relative space-y-3 before:absolute before:left-[19px] before:top-3 before:h-[calc(100%-24px)] before:w-px before:bg-soft-border">
              {schedule.map((d) => {
                const s = DOSE_STYLE[d.status];
                return (
                  <li key={d.id} className="relative flex items-center gap-4" data-testid={`dose-item-${d.id}`}>
                    <span className={cn("relative z-10 grid size-10 shrink-0 place-items-center rounded-full border-4 border-white transition-colors", s.ring)}>
                      <s.Icon className="size-4" />
                    </span>
                    <div className="flex flex-1 flex-wrap items-center justify-between gap-3 rounded-xl border border-soft-border p-3.5 transition-colors hover:bg-page/60">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-teal">{d.time}</span>
                          <span className="text-sm font-semibold text-navy">{d.medicine}</span>
                        </div>
                        <p className="text-xs text-muted-ink">{d.instructions}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span data-testid={`dose-status-${d.id}`}><StatusBadge value={s.label} /></span>
                        {d.status === "pending" && (
                          <>
                            <button onClick={() => mark(d.id, "taken")} data-testid={`dose-mark-taken-${d.id}`} className="rounded-lg bg-teal px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-teal-hover">Taken</button>
                            <button onClick={() => mark(d.id, "skipped")} data-testid={`dose-mark-skipped-${d.id}`} className="rounded-lg border border-soft-border px-2.5 py-1 text-xs font-semibold text-muted-ink transition-colors hover:border-[#D97706] hover:text-[#B45309]">Skip</button>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>

        <Panel title="Genetic report" testId="genetic-report-panel">
          {overview.isPending ? <SkeletonRows rows={4} /> : overview.isError ? <ErrorState onRetry={() => overview.refetch()} /> : !data?.genetic_report.available ? (
            <EmptyState message="No genetic report available yet." />
          ) : (
            <div>
              <div className="flex items-center gap-3 rounded-xl bg-light-teal p-4">
                <span className="grid size-11 place-items-center rounded-xl bg-teal text-white"><FileText className="size-5" /></span>
                <div>
                  <div className="text-sm font-semibold text-navy" data-testid="genetic-report-title">{data.genetic_report.title}</div>
                  <div className="text-xs text-muted-ink">{data.genetic_report.lab}</div>
                </div>
              </div>
              <dl className="mt-4 space-y-2.5">
                {data.genetic_report.markers.map((m) => (
                  <div key={m.gene} className="flex items-center justify-between text-sm">
                    <dt className="font-mono font-semibold text-navy">{m.gene}</dt>
                    <dd className="text-muted-ink">{m.result}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4 text-xs text-muted-ink" data-testid="genetic-report-updated">Last updated {formatDate(data.genetic_report.last_updated)}</div>
              <p className="mt-2 text-xs text-[#829AB1]">Discuss results with your doctor before making any medication changes.</p>
              <Link to="/patient/genetic-report" data-testid="genetic-report-view-button" className="mt-4 flex h-10 items-center justify-center gap-2 rounded-lg bg-teal text-sm font-semibold text-white transition-colors hover:bg-teal-hover">
                View report <ArrowRight className="size-4" />
              </Link>
            </div>
          )}
        </Panel>
      </section>

      {/* E + F + G */}
      <section className="grid gap-6 xl:grid-cols-3">
        <Panel title="Current prescriptions" className="xl:col-span-2" testId="current-prescriptions-panel"
          action={<Link to="/patient/prescriptions" className="inline-flex items-center gap-1 text-sm font-semibold text-teal hover:underline" data-testid="prescriptions-view-all">View all <ArrowRight className="size-4" /></Link>}
        >
          {overview.isPending ? <SkeletonRows rows={3} /> : overview.isError ? <ErrorState onRetry={() => overview.refetch()} /> : (data?.prescriptions.length ?? 0) === 0 ? (
            <EmptyState message="No prescriptions yet. They will appear here once your doctor issues one." testId="prescriptions-empty" />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {(data?.prescriptions ?? []).filter((p) => p.status === "Active").map((p) => (
                <div key={p.id} data-testid={`prescription-card-${p.id}`} className="flex flex-col justify-between rounded-xl border border-soft-border p-4 transition-[box-shadow,border-color] hover:border-teal/40 hover:shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-heading font-semibold text-navy">{p.medication}</div>
                      <div className="text-xs text-muted-ink">{p.doctor}</div>
                    </div>
                    <StatusBadge value={p.status} />
                  </div>
                  <div className="mt-4 flex items-center justify-between">
                    <span className="text-xs text-[#829AB1]">Prescribed {formatDate(p.date)}</span>
                    <button onClick={() => setRx(p)} data-testid={`prescription-view-${p.id}`} className="text-xs font-semibold text-teal hover:underline">View prescription</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel title="Upcoming reminders" testId="reminders-panel">
            {overview.isPending ? <SkeletonRows rows={3} /> : overview.isError ? <ErrorState onRetry={() => overview.refetch()} /> : (data?.reminders.length ?? 0) === 0 ? (
              <EmptyState message="No upcoming reminders." />
            ) : (
              <ul className="space-y-2.5">
                {data?.reminders.map((r) => (
                  <li key={r.id} data-testid={`reminder-item-${r.id}`} className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-page">
                    <span className="grid size-8 place-items-center rounded-lg bg-light-teal text-teal"><BellRing className="size-4" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-navy">{r.title}</div>
                      <div className="text-xs text-muted-ink">{formatDateTime(r.when)} · {timeAgo(r.when)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </section>

      <Panel title="Recent health activity" testId="health-activity-panel">
        {overview.isPending ? <SkeletonRows rows={3} /> : overview.isError ? <ErrorState onRetry={() => overview.refetch()} /> : (data?.recent_activity.length ?? 0) === 0 ? (
          <EmptyState message="No health activity recorded yet." testId="health-activity-empty" />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {data?.recent_activity.map((a) => {
              const Icon = ACTIVITY_ICON[a.kind] ?? FileText;
              return (
                <li key={a.id} data-testid={`health-activity-${a.id}`} className="rounded-xl border border-soft-border p-4">
                  <div className="flex items-center gap-2">
                    <Icon className="size-4 text-teal" />
                    <span className="text-sm font-semibold text-navy">{a.title}</span>
                  </div>
                  <p className="mt-1 text-sm text-muted-ink">{a.detail}</p>
                  <p className="mt-2 text-xs text-[#829AB1]">{timeAgo(a.time)}</p>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Dialog open={!!rx} onOpenChange={(o) => !o && setRx(null)}>
        <DialogContent data-testid="prescription-dialog">
          {rx && (
            <>
              <DialogHeader>
                <div><DemoBadge /></div>
                <DialogTitle className="font-heading text-xl text-navy">{rx.medication}</DialogTitle>
                <DialogDescription>Prescription {rx.id}</DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg bg-page p-3"><dt className="text-xs text-muted-ink">Prescribed by</dt><dd className="font-medium text-navy">{rx.doctor}</dd></div>
                <div className="rounded-lg bg-page p-3"><dt className="text-xs text-muted-ink">Date</dt><dd className="font-medium text-navy">{formatDate(rx.date)}</dd></div>
                <div className="col-span-2 rounded-lg bg-page p-3"><dt className="text-xs text-muted-ink">Notes</dt><dd className="font-medium text-navy">{rx.notes}</dd></div>
              </dl>
              <p className="text-xs text-[#829AB1]">Synthetic demo prescription. Dosage and instructions come from your real prescription only.</p>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
