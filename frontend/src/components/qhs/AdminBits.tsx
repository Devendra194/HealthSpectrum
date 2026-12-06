import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge, formatDateTime } from "@/components/qhs/DashBits";
import { apiPatch } from "@/lib/api";
import { VERIFICATION_LABEL } from "@/lib/admin";
import { parseApiError } from "@/lib/auth";
import type { AdminDoctor, AdminPatient } from "@/lib/types";
import { cn } from "@/lib/utils";

export const btn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors disabled:opacity-60";

export type DoctorAction = "verified" | "rejected" | "suspended";
export const DOCTOR_ACTIONS: Record<DoctorAction, { label: string; cls: string }> = {
  verified: { label: "Approve", cls: "bg-teal text-white hover:bg-teal-hover" },
  rejected: { label: "Reject", cls: "border border-soft-border text-[#E12D39] hover:border-[#E12D39] hover:bg-[#FEE2E2]" },
  suspended: { label: "Suspend", cls: "border border-soft-border text-[#B45309] hover:border-[#D97706] hover:bg-[#FEF3C7]" },
};

/** Which actions are valid for a doctor's current status (mirrors backend DOCTOR_TRANSITIONS). */
export function doctorActions(d: AdminDoctor): { status: DoctorAction; label: string }[] {
  const s = d.doctor.verification_status;
  if (s === "pending") return [{ status: "verified", label: "Approve" }, { status: "rejected", label: "Reject" }, { status: "suspended", label: "Suspend" }];
  if (s === "verified") return [{ status: "suspended", label: "Suspend" }, { status: "rejected", label: "Reject" }];
  if (s === "rejected") return [{ status: "verified", label: "Approve" }, { status: "suspended", label: "Suspend" }];
  return [{ status: "verified", label: "Reactivate" }];
}

export function DoctorProfileDialog({ doctor, onClose }: { doctor: AdminDoctor | null; onClose: () => void }) {
  const d = doctor?.doctor;
  const rows: [string, string][] = doctor && d ? [
    ["Email", doctor.email], ["Phone", doctor.phone_number], ["Registration no.", d.medical_registration_number],
    ["Medical council", d.medical_council], ["Qualification", d.qualification], ["Specialization", d.specialization],
    ["Hospital / clinic", d.hospital_name], ["Experience", `${d.years_of_experience} years`], ["Location", `${d.city}, ${d.state}`],
    ["Registered", formatDateTime(doctor.created_at)], ["Last sign-in", doctor.last_login ? formatDateTime(doctor.last_login) : "Never"],
    ["Documents", "None uploaded (document upload not yet available)"],
  ] : [];
  return (
    <Dialog open={!!doctor} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl" data-testid="doctor-profile-dialog">
        {doctor && d && (
          <>
            <DialogHeader>
              <DialogTitle className="font-heading text-xl text-navy">Dr. {doctor.full_name}</DialogTitle>
              <DialogDescription className="flex items-center gap-2">
                <StatusBadge value={VERIFICATION_LABEL[d.verification_status]} /> Account {doctor.account_status}
              </DialogDescription>
            </DialogHeader>
            <dl className="grid gap-2.5 sm:grid-cols-2">
              {rows.map(([k, v]) => (
                <div key={k} className="rounded-lg bg-page p-3">
                  <dt className="text-xs text-muted-ink">{k}</dt>
                  <dd className="text-sm font-medium text-navy">{v}</dd>
                </div>
              ))}
            </dl>
            {doctor.verification_notes && <p className="rounded-lg border border-soft-border p-3 text-xs text-muted-ink">Last decision note: {doctor.verification_notes}</p>}
            <p className="text-xs text-[#829AB1]">Approval is a QHS administrative decision. It is not an automatic medical council verification.</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

type Decision =
  | { kind: "doctor"; user: AdminDoctor; status: DoctorAction; label: string }
  | { kind: "patient"; user: AdminPatient; status: "active" | "suspended"; label: string };

/** Confirmation dialog that requires a documented reason before any status change. */
export function StatusDialog({ decision, onClose }: { decision: Decision | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutate = useMutation({
    mutationFn: (d: Decision) =>
      d.kind === "doctor"
        ? apiPatch(`/admin/doctors/${d.user.id}/status`, { status: d.status, reason: reason.trim() })
        : apiPatch(`/admin/patients/${d.user.id}/status`, { account_status: d.status, reason: reason.trim() }),
    onSuccess: (_r, d) => {
      toast.success(`${d.label}: ${d.user.full_name} updated.`);
      qc.invalidateQueries({ queryKey: ["admin"] });
      setReason("");
      onClose();
    },
    onError: (err) => setError(parseApiError(err).fields.reason ?? parseApiError(err).message),
  });

  const submit = () => {
    if (reason.trim().length < 5) return setError("Please document a reason (at least 5 characters).");
    if (decision && !mutate.isPending) mutate.mutate(decision);
  };

  return (
    <Dialog open={!!decision} onOpenChange={(o) => { if (!o) { setReason(""); setError(null); onClose(); } }}>
      <DialogContent data-testid="status-dialog">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl text-navy">{decision?.label} {decision?.kind === "doctor" ? `Dr. ${decision.user.full_name}` : decision?.user.full_name}</DialogTitle>
          <DialogDescription>This change is applied immediately and recorded in the audit log with your identity and reason.</DialogDescription>
        </DialogHeader>
        <div>
          <label htmlFor="status-reason" className="mb-1.5 block text-sm font-medium text-navy">Reason / verification notes (required)</label>
          <Textarea id="status-reason" value={reason} onChange={(e) => { setReason(e.target.value); setError(null); }} maxLength={1000} rows={3}
            placeholder="e.g. Registration number checked against the council register" data-testid="status-reason-input" />
          {error && <p className="mt-1.5 text-sm text-destructive" data-testid="status-reason-error">{error}</p>}
        </div>
        <DialogFooter>
          <button onClick={onClose} className={cn(btn, "border border-soft-border text-navy hover:bg-page")} data-testid="status-cancel">Cancel</button>
          <button onClick={submit} disabled={mutate.isPending} data-testid="status-confirm" className={cn(btn, "bg-navy text-white hover:bg-deep-navy")}>
            {mutate.isPending && <Loader2 className="size-4 animate-spin" />} Confirm
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type { Decision };
