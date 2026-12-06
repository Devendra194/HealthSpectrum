import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Loader2, Mail, Phone, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, ErrorState, LiveBadge, SkeletonRows, StatusBadge, formatDateTime } from "@/components/qhs/DashBits";
import { apiGet, apiPost } from "@/lib/api";
import { parseApiError } from "@/lib/auth";
import type { AdminUser, UserListResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

type Tab = "pending" | "approved" | "rejected";
const btn = "inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-60";

export default function DoctorVerification() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("pending");
  const [decision, setDecision] = useState<{ user: AdminUser; kind: "approve" | "reject" } | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);

  const list = useQuery({ queryKey: ["admin", "verifications", tab], queryFn: () => apiGet<UserListResponse>(`/admin/verifications?status=${tab}`) });
  const data = list.isError ? undefined : list.data;

  const decide = useMutation({
    mutationFn: ({ user, kind }: { user: AdminUser; kind: "approve" | "reject" }) =>
      apiPost<AdminUser>(`/admin/verifications/${user.id}/${kind}`, kind === "approve" ? { note: note.trim() || null } : { reason: note.trim() }),
    onSuccess: (u, v) => {
      toast.success(v.kind === "approve" ? `Dr. ${u.full_name} approved — they can now sign in.` : `Dr. ${u.full_name}'s request was rejected.`);
      qc.invalidateQueries({ queryKey: ["admin"] });
      setDecision(null);
    },
    onError: (err) => setNoteError(parseApiError(err).fields.reason ?? parseApiError(err).message),
  });

  const open = (user: AdminUser, kind: "approve" | "reject") => {
    setNote("");
    setNoteError(null);
    setDecision({ user, kind });
  };
  const submit = () => {
    if (decision?.kind === "reject" && note.trim().length < 5) {
      setNoteError("Please give a reason (at least 5 characters).");
      return;
    }
    if (decision) decide.mutate(decision);
  };

  return (
    <div className="space-y-6 animate-rise">
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="verification-page-title">Doctor Verification</h1>
          <LiveBadge />
        </div>
        <p className="mt-1 text-muted-ink">Review doctor registrations. Every decision is recorded in the audit log with a UTC timestamp.</p>
      </div>

      <div role="tablist" className="inline-flex rounded-lg bg-white p-1 shadow-sm ring-1 ring-soft-border" data-testid="verification-tabs">
        {(["pending", "approved", "rejected"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`verification-tab-${t}`}
            className={cn("rounded-md px-4 py-2 text-sm font-semibold capitalize transition-colors", tab === t ? "bg-navy text-white" : "text-muted-ink hover:text-navy")}>
            {t}
          </button>
        ))}
      </div>

      {list.isPending ? <SkeletonRows rows={4} /> : list.isError ? <ErrorState onRetry={() => list.refetch()} /> : data?.items.length === 0 ? (
        <EmptyState message={tab === "pending" ? "No pending doctor requests. You're all caught up." : `No ${tab} doctors.`} testId="verification-empty" />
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
                    <p className="text-xs text-muted-ink">Submitted {formatDateTime(u.created_at)}</p>
                  </div>
                </div>
                <StatusBadge value={u.verification_status === "pending" ? "Pending review" : u.verification_status === "approved" ? "Approved" : "Rejected"} />
              </div>
              <dl className="mt-5 space-y-2 text-sm">
                <div className="flex items-center gap-2 text-muted-ink"><Mail className="size-4 text-teal" /><span>{u.email}</span></div>
                <div className="flex items-center gap-2 text-muted-ink"><Phone className="size-4 text-teal" /><span>{u.phone}</span></div>
                {u.verified_at && <div className="flex items-center gap-2 text-muted-ink"><CalendarDays className="size-4 text-teal" /><span>Decision {formatDateTime(u.verified_at)}</span></div>}
              </dl>
              {u.verification_note && <p className="mt-3 rounded-lg bg-page p-3 text-xs text-muted-ink" data-testid={`verification-note-${u.email}`}>Note: {u.verification_note}</p>}
              {tab === "pending" && (
                <p className="mt-3 flex items-start gap-2 rounded-lg border border-[#F59E0B]/30 bg-[#FEF3C7] p-3 text-xs text-[#92400E]">
                  <ShieldAlert className="mt-0.5 size-3.5 shrink-0" /> Registration doesn't yet collect licence documents — verify credentials through your usual off-platform process before approving.
                </p>
              )}
              <div className="mt-5 flex gap-2">
                {u.verification_status !== "approved" && (
                  <button onClick={() => open(u, "approve")} data-testid={`verification-approve-${u.email}`} className={cn(btn, "flex-1 bg-teal text-white hover:bg-teal-hover")}><Check className="size-4" /> {u.verification_status === "rejected" ? "Re-review & approve" : "Approve"}</button>
                )}
                {u.verification_status !== "rejected" && (
                  <button onClick={() => open(u, "reject")} data-testid={`verification-reject-${u.email}`} className={cn(btn, "flex-1 border border-soft-border text-[#E12D39] hover:border-[#E12D39] hover:bg-[#FEE2E2]")}><X className="size-4" /> {u.verification_status === "approved" ? "Revoke approval" : "Reject"}</button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={!!decision} onOpenChange={(o) => !o && setDecision(null)}>
        <DialogContent data-testid="verification-dialog">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl text-navy">{decision?.kind === "approve" ? "Approve doctor" : "Reject doctor"}</DialogTitle>
            <DialogDescription>
              {decision?.kind === "approve" ? `Dr. ${decision?.user.full_name} will be able to sign in immediately.` : `Dr. ${decision?.user.full_name} won't be able to sign in. The record is kept for re-review.`}
            </DialogDescription>
          </DialogHeader>
          <div>
            <label htmlFor="verification-note" className="mb-1.5 block text-sm font-medium text-navy">{decision?.kind === "approve" ? "Note (optional)" : "Reason (required)"}</label>
            <Textarea id="verification-note" value={note} onChange={(e) => { setNote(e.target.value); setNoteError(null); }} maxLength={500} rows={3} data-testid="verification-note-input"
              placeholder={decision?.kind === "approve" ? "e.g. Licence checked against state registry" : "e.g. Licence number could not be verified"} />
            {noteError && <p className="mt-1.5 text-sm text-destructive" data-testid="verification-note-error">{noteError}</p>}
          </div>
          <DialogFooter>
            <button onClick={() => setDecision(null)} className={cn(btn, "border border-soft-border text-navy hover:bg-page")} data-testid="verification-cancel">Cancel</button>
            <button onClick={submit} disabled={decide.isPending} data-testid="verification-confirm"
              className={cn(btn, decision?.kind === "approve" ? "bg-teal text-white hover:bg-teal-hover" : "bg-[#E12D39] text-white hover:bg-[#C81E2B]")}>
              {decide.isPending && <Loader2 className="size-4 animate-spin" />} {decision?.kind === "approve" ? "Approve" : "Reject"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
