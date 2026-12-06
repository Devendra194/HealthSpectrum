import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, CalendarDays, IdCard, Mail, Phone, ShieldAlert, Stethoscope } from "lucide-react";
import { EmptyState, ErrorState, LiveBadge, SkeletonRows, StatusBadge, formatDateTime } from "@/components/qhs/DashBits";
import { DOCTOR_ACTIONS, DoctorProfileDialog, StatusDialog, btn, doctorActions, type Decision } from "@/components/qhs/AdminBits";
import { apiGet } from "@/lib/api";
import { VERIFICATION_LABEL } from "@/lib/admin";
import type { AdminDoctor, Page } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function DoctorVerification() {
  const [decision, setDecision] = useState<Decision | null>(null);
  const [profile, setProfile] = useState<AdminDoctor | null>(null);
  const list = useQuery({ queryKey: ["admin", "doctors", "pending"], queryFn: () => apiGet<Page<AdminDoctor>>("/admin/doctors/pending") });
  const data = list.isError ? undefined : list.data;

  return (
    <div className="space-y-6 animate-rise">
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="verification-page-title">Doctor Verification</h1>
          <LiveBadge />
        </div>
        <p className="mt-1 text-muted-ink">Pending doctor registrations. Every decision needs a documented reason and is written to the audit log.</p>
      </div>
      <p className="flex items-start gap-2 rounded-xl border border-[#F59E0B]/30 bg-[#FEF3C7] p-3.5 text-sm text-[#92400E]">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" /> Approval is an administrative decision — verify the registration number with the medical council through your off-platform process first. QHS does not check council registers automatically.
      </p>

      {list.isPending ? <SkeletonRows rows={4} /> : list.isError ? <ErrorState onRetry={() => list.refetch()} /> : data?.items.length === 0 ? (
        <EmptyState message="No pending doctor registrations. You're all caught up." testId="verification-empty" />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2" data-testid="verification-list">
          {data?.items.map((u) => (
            <article key={u.id} data-testid={`verification-card-${u.email}`} className="rounded-2xl border border-soft-border bg-white p-6 shadow-sm transition-shadow hover:shadow-md">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-11 place-items-center rounded-full bg-navy font-heading text-sm font-bold text-white">
                    {u.full_name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                  </span>
                  <div>
                    <h2 className="font-heading font-semibold text-navy">Dr. {u.full_name}</h2>
                    <p className="text-xs text-muted-ink">Registered {formatDateTime(u.created_at)}</p>
                  </div>
                </div>
                <StatusBadge value={VERIFICATION_LABEL[u.doctor.verification_status]} />
              </div>
              <dl className="mt-5 grid gap-2 text-sm sm:grid-cols-2">
                {[
                  [Mail, u.email], [Phone, u.phone_number], [IdCard, `${u.doctor.medical_registration_number} · ${u.doctor.medical_council}`],
                  [Stethoscope, `${u.doctor.qualification} · ${u.doctor.specialization}`], [Building2, u.doctor.hospital_name],
                  [CalendarDays, `${u.doctor.years_of_experience} yrs · ${u.doctor.city}, ${u.doctor.state}`],
                ].map(([Icon, v], i) => {
                  const I = Icon as typeof Mail;
                  return <div key={i} className="flex items-center gap-2 text-muted-ink"><I className="size-4 shrink-0 text-teal" /><span className="truncate">{v as string}</span></div>;
                })}
              </dl>
              <div className="mt-5 flex flex-wrap gap-2">
                {doctorActions(u).map((a) => (
                  <button key={a.status} onClick={() => setDecision({ kind: "doctor", user: u, status: a.status, label: a.label })}
                    data-testid={`verification-${a.status}-${u.email}`} className={cn(btn, DOCTOR_ACTIONS[a.status].cls)}>
                    {a.label}
                  </button>
                ))}
                <button onClick={() => setProfile(u)} data-testid={`verification-view-${u.email}`} className={cn(btn, "border border-soft-border text-navy hover:bg-page")}>View profile</button>
              </div>
            </article>
          ))}
        </div>
      )}
      <StatusDialog decision={decision} onClose={() => setDecision(null)} />
      <DoctorProfileDialog doctor={profile} onClose={() => setProfile(null)} />
    </div>
  );
}
