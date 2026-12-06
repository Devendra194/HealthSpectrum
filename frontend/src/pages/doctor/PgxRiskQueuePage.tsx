import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Search, CheckCircle2, XCircle, Dna, FlaskConical } from "lucide-react";
import { toast } from "sonner";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { SkeletonRows, EmptyState, ErrorState } from "@/components/qhs/DashBits";
import { apiGet, apiPost, apiPatch } from "@/lib/api";
import { cn } from "@/lib/utils";

import { createPgxSamples, type PgxQueueAlert } from "./pgxQueueSamples";
import { PgxQueueRows } from "./PgxQueueRows";

export default function PgxRiskQueuePage() {
  const qc = useQueryClient();
  const [synthetic, setSynthetic] = useState(true);
  const [samples, setSamples] = useState(createPgxSamples);
  const [q, setQ] = useState("");
  const [sevFilter, setSevFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("open");
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reviewing, setReviewing] = useState<{ id: string; type: "review" | "dismiss" } | null>(null);
  const [reviewNote, setReviewNote] = useState("");

  const params = new URLSearchParams();
  if (sevFilter !== "all") params.set("severity", sevFilter);
  if (statusFilter !== "open") params.set("status", statusFilter);

  const { data: liveAlerts = [], isPending, isError, refetch } = useQuery({
    queryKey: ["pgx-queue", sevFilter, statusFilter],
    queryFn: () => apiGet<PgxQueueAlert[]>(`/alerts/pgx-queue?${params}`),
    enabled: !synthetic,
  });
  const alerts = synthetic ? samples : liveAlerts;

  function clearControls() {
    setQ(""); setSevFilter("all"); setStatusFilter("open");
    setReviewing(null); setReviewNote("");
  }

  async function syncNow() {
    if (synthetic) {
      setSamples(createPgxSamples()); clearControls();
      toast.success("Synthetic examples reset. Real records unchanged.");
      return;
    }
    setSyncing(true);
    try {
      const r = await apiPost<{ new_alerts: number; message: string }>("/alerts/sync");
      toast.success(r.message);
      qc.invalidateQueries({ queryKey: ["pgx-queue"] });
      qc.invalidateQueries({ queryKey: ["clinical-alerts"] });
    } catch { toast.error("Sync failed"); }
    finally { setSyncing(false); }
  }

  async function submitReview() {
    if (!reviewing || saving) return;
    if (synthetic) {
      setSamples((current) => current.map((a) => a.id === reviewing.id ? {
        ...a, status: reviewing.type === "review" ? "reviewed" : "dismissed",
        review_notes: reviewNote.trim() || null, reviewed_by_name: "Synthetic example reviewer",
        reviewed_at: new Date().toISOString(),
      } : a));
      toast.success(reviewing.type === "review" ? "Sample marked reviewed — no clinical record changed" : "Sample dismissed — no clinical record changed");
      setReviewing(null); setReviewNote("");
      return;
    }
    setSaving(true);
    try {
      await apiPatch(`/alerts/${reviewing.id}/${reviewing.type}`, { notes: reviewNote || null });
      toast.success(reviewing.type === "review" ? "Marked as reviewed" : "Alert dismissed");
      qc.invalidateQueries({ queryKey: ["pgx-queue"] });
      qc.invalidateQueries({ queryKey: ["clinical-alerts"] });
      setReviewing(null); setReviewNote("");
    } catch { toast.error("Action failed"); }
    finally { setSaving(false); }
  }

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return alerts.filter((a) =>
      (sevFilter === "all" || a.severity === sevFilter) &&
      (statusFilter === "open" ? a.status !== "dismissed" : a.status === statusFilter) &&
      (!n || [a.patient_name, a.patient_health_id, a.gene, a.medication].some((v) => v?.toLowerCase().includes(n)))
    );
  }, [alerts, q, sevFilter, statusFilter]);

  const critCount = filtered.filter((a) => a.severity === "critical" && a.status === "active").length;
  const reviewTarget = alerts.find((a) => a.id === reviewing?.id);

  return (
    <div className="min-w-0 max-w-full space-y-6 animate-rise">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Dna className="size-6 text-teal" />
            <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="pgx-queue-title">PGx Risk Queue</h1>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {critCount > 0 && <Badge data-testid="pgx-critical-count" className="bg-red-100 text-red-700 border border-red-300 text-xs">{critCount} critical awaiting review</Badge>}
            <span className="text-sm text-muted-ink" data-testid="pgx-result-count" aria-live="polite">
              {filtered.length} {synthetic ? "synthetic " : ""}gene–drug interaction{filtered.length !== 1 ? "s" : ""} shown
            </span>
          </div>
        </div>
        <button onClick={syncNow} disabled={syncing || saving} data-testid="pgx-sync-btn"
          className="inline-flex items-center gap-2 rounded-lg border border-soft-border bg-white px-4 py-2 text-sm font-semibold text-navy shadow-sm hover:border-teal hover:text-teal disabled:opacity-50">
          <RefreshCw className={cn("size-4", syncing && "animate-spin")} />
          {synthetic ? "Reset examples" : syncing ? "Syncing…" : "Sync Queue"}
        </button>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Queue data source" data-testid="pgx-data-source">
        {[true, false].map((sampleMode) => (
          <button key={String(sampleMode)} disabled={saving || syncing} aria-pressed={synthetic === sampleMode}
            onClick={() => { setSynthetic(sampleMode); clearControls(); }} data-testid={sampleMode ? "pgx-mode-synthetic" : "pgx-mode-real"}
            className={cn("rounded-lg border px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50",
              synthetic === sampleMode ? "bg-navy border-navy text-white" : "bg-white border-soft-border text-navy hover:border-teal")}>
            {sampleMode ? "Synthetic examples" : "Real patients"}
          </button>
        ))}
      </div>
      {synthetic && <div role="note" data-testid="pgx-synthetic-notice" className="flex items-start gap-3 border-l-4 border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
        <FlaskConical className="mt-0.5 size-5 shrink-0" />
        <p><strong>Synthetic examples — not real patients.</strong> Review notes and dismissals stay on this page and reset when you leave or reload. No clinical records or audit logs are changed. Not for treatment decisions.</p>
      </div>}

      {reviewing && (
        <div className="rounded-xl border border-soft-border bg-white p-4 shadow-sm space-y-3" data-testid="review-inline-form">
          <p className="text-sm font-semibold text-navy" data-testid="pgx-review-target">
            {synthetic ? "Synthetic example: " : ""}{reviewTarget?.patient_name} · {reviewTarget?.medication} — {reviewing.type === "review" ? "Mark as Reviewed" : "Dismiss Alert"}
          </p>
          <textarea value={reviewNote} onChange={(e) => setReviewNote(e.target.value)}
            aria-label="Review note (optional)" maxLength={2000} disabled={saving}
            placeholder="Clinical note or reason…" rows={2} data-testid="pgx-review-notes"
            className="w-full rounded-lg border border-soft-border px-3 py-2 text-sm focus:border-teal focus:outline-none" />
          <div className="flex gap-2">
            <button onClick={submitReview} disabled={saving} data-testid="pgx-submit-review"
              className={cn("rounded-lg px-4 py-1.5 text-sm font-semibold text-white",
                reviewing.type === "review" ? "bg-teal hover:bg-teal/90" : "bg-red-600 hover:bg-red-700")}>
              <span className="inline-flex items-center gap-1.5">
                {reviewing.type === "review" ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
                {saving ? "Saving…" : "Confirm"}
              </span>
            </button>
            <button onClick={() => { setReviewing(null); setReviewNote(""); }} disabled={saving} data-testid="pgx-cancel-review"
              className="rounded-lg border border-soft-border px-4 py-1.5 text-sm font-medium text-navy hover:bg-page">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-0 basis-full sm:basis-auto flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patient, gene, medication…" aria-label="Search PGx queue"
              data-testid="pgx-search"
              className="h-10 w-full rounded-lg border border-soft-border bg-page pl-9 pr-3 text-sm text-navy placeholder:text-[#9FB3C8] focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20" />
          </div>
          {["all", "critical", "warning", "info"].map((s) => (
            <button key={s} onClick={() => setSevFilter(s)} data-testid={`pgx-sev-${s}`} aria-pressed={sevFilter === s}
              className={cn("rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors",
                sevFilter === s ? "border-navy bg-navy text-white" : "border-soft-border text-muted-ink hover:text-navy")}>
              {s === "all" ? "All" : s}
            </button>
          ))}
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Review status" data-testid="pgx-status-filter"
            className="h-9 max-w-full rounded-lg border border-soft-border bg-white px-3 text-xs font-medium text-navy">
            <option value="open">Active & reviewed</option>
            <option value="active">Awaiting review</option>
            <option value="reviewed">Reviewed</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </div>

        {!synthetic && isPending ? <div data-testid="pgx-loading"><SkeletonRows rows={4} /></div> :
         !synthetic && isError ? <div data-testid="pgx-error"><ErrorState onRetry={refetch} /></div> :
         filtered.length === 0 ? (
           <EmptyState message={alerts.length === 0
             ? "No PGx risk entries. Add genetic markers and active medications to generate the queue."
             : "No entries match your filters."} testId="pgx-empty" />
         ) : (
          <Table data-testid="pgx-table" aria-label={synthetic ? "Synthetic PGx examples" : "Real patient PGx queue"}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {["Severity", "Patient", "Gene", "Medication", "High-Risk Marker", "Alert Action", "Status", "Actions"].map((h) => (
                  <TableHead key={h} className="text-xs font-semibold uppercase tracking-wider text-muted-ink whitespace-nowrap">{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              <PgxQueueRows alerts={filtered} synthetic={synthetic} onReview={(id, type) => { setReviewing({ id, type }); setReviewNote(""); }} />
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
