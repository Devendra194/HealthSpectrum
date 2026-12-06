import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Search, ChevronRight, Ban, AlertTriangle, Info, CheckCircle2, XCircle, Dna } from "lucide-react";
import { toast } from "sonner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { SkeletonRows, EmptyState, ErrorState } from "@/components/qhs/DashBits";
import { apiGet, apiPost, apiPatch } from "@/lib/api";
import { cn } from "@/lib/utils";

interface AlertOut {
  id: string; patient_id: string; patient_name: string; patient_health_id: string;
  alert_type: string; severity: string; title: string; detail: string;
  medication: string | null; gene: string | null; allergen: string | null;
  high_risk_marker: string | null; source: string | null;
  status: string; review_notes: string | null;
  reviewed_by_name: string | null; reviewed_at: string | null; created_at: string;
}

const SEV_COLOR: Record<string, string> = {
  critical: "bg-red-100 text-red-700 border-red-300",
  warning:  "bg-amber-100 text-amber-700 border-amber-300",
  info:     "bg-blue-100 text-blue-700 border-blue-200",
};
const SEV_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  critical: Ban, warning: AlertTriangle, info: Info,
};

export default function PgxRiskQueuePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [sevFilter, setSevFilter] = useState("all");
  const [syncing, setSyncing] = useState(false);
  const [reviewing, setReviewing] = useState<{ id: string; type: "review" | "dismiss" } | null>(null);
  const [reviewNote, setReviewNote] = useState("");

  const params = new URLSearchParams();
  if (sevFilter !== "all") params.set("severity", sevFilter);

  const { data: alerts = [], isPending, isError, refetch } = useQuery({
    queryKey: ["pgx-queue", sevFilter],
    queryFn: () => apiGet<AlertOut[]>(`/alerts/pgx-queue?${params}`),
  });

  async function syncNow() {
    setSyncing(true);
    try {
      const r = await apiPost<{ new_alerts: number; message: string }>("/alerts/sync");
      toast.success(r.message);
      qc.invalidateQueries({ queryKey: ["pgx-queue"] });
    } catch { toast.error("Sync failed"); }
    finally { setSyncing(false); }
  }

  async function submitReview() {
    if (!reviewing) return;
    try {
      await apiPatch(`/alerts/${reviewing.id}/${reviewing.type}`, { notes: reviewNote || null });
      toast.success(reviewing.type === "review" ? "Marked as reviewed" : "Alert dismissed");
      qc.invalidateQueries({ queryKey: ["pgx-queue"] });
      setReviewing(null); setReviewNote("");
    } catch { toast.error("Action failed"); }
  }

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return alerts.filter((a) =>
      !n || a.patient_name.toLowerCase().includes(n) ||
      (a.gene ?? "").toLowerCase().includes(n) ||
      (a.medication ?? "").toLowerCase().includes(n)
    );
  }, [alerts, q]);

  const critCount = alerts.filter((a) => a.severity === "critical").length;

  return (
    <div className="space-y-6 animate-rise">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Dna className="size-6 text-teal" />
            <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="pgx-queue-title">PGx Risk Queue</h1>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {critCount > 0 && <Badge className="bg-red-100 text-red-700 border border-red-300 text-xs">{critCount} critical</Badge>}
            <span className="text-sm text-muted-ink">
              {filtered.length} gene–drug interaction{filtered.length !== 1 ? "s" : ""} requiring review
            </span>
          </div>
        </div>
        <button onClick={syncNow} disabled={syncing} data-testid="pgx-sync-btn"
          className="inline-flex items-center gap-2 rounded-lg border border-soft-border bg-white px-4 py-2 text-sm font-semibold text-navy shadow-sm hover:border-teal hover:text-teal disabled:opacity-50">
          <RefreshCw className={cn("size-4", syncing && "animate-spin")} />
          {syncing ? "Syncing…" : "Sync Queue"}
        </button>
      </div>

      {reviewing && (
        <div className="rounded-xl border border-soft-border bg-white p-4 shadow-sm space-y-3" data-testid="review-inline-form">
          <p className="text-sm font-semibold text-navy">
            {reviewing.type === "review" ? "Mark as Reviewed" : "Dismiss Alert"} — add a note (optional)
          </p>
          <textarea value={reviewNote} onChange={(e) => setReviewNote(e.target.value)}
            placeholder="Clinical note or reason…" rows={2} data-testid="pgx-review-notes"
            className="w-full rounded-lg border border-soft-border px-3 py-2 text-sm focus:border-teal focus:outline-none" />
          <div className="flex gap-2">
            <button onClick={submitReview} data-testid="pgx-submit-review"
              className={cn("rounded-lg px-4 py-1.5 text-sm font-semibold text-white",
                reviewing.type === "review" ? "bg-teal hover:bg-teal/90" : "bg-red-600 hover:bg-red-700")}>
              <span className="inline-flex items-center gap-1.5">
                {reviewing.type === "review" ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
                Confirm
              </span>
            </button>
            <button onClick={() => { setReviewing(null); setReviewNote(""); }}
              className="rounded-lg border border-soft-border px-4 py-1.5 text-sm font-medium text-navy hover:bg-page">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patient, gene, medication…"
              data-testid="pgx-search"
              className="h-10 w-full rounded-lg border border-soft-border bg-page pl-9 pr-3 text-sm text-navy placeholder:text-[#9FB3C8] focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20" />
          </div>
          {["all", "critical", "warning", "info"].map((s) => (
            <button key={s} onClick={() => setSevFilter(s)} data-testid={`pgx-sev-${s}`}
              className={cn("rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors",
                sevFilter === s ? "border-navy bg-navy text-white" : "border-soft-border text-muted-ink hover:text-navy")}>
              {s === "all" ? "All" : s}
            </button>
          ))}
        </div>

        {isPending ? <SkeletonRows rows={4} /> :
         isError ? <ErrorState onRetry={refetch} /> :
         filtered.length === 0 ? (
           <EmptyState message={alerts.length === 0
             ? "No PGx risk entries. Add genetic markers and active medications to generate the queue."
             : "No entries match your filters."} testId="pgx-empty" />
         ) : (
          <Table data-testid="pgx-table">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {["Severity", "Patient", "Gene", "Medication", "High-Risk Marker", "Alert Action", "Status", "Actions"].map((h) => (
                  <TableHead key={h} className="text-xs font-semibold uppercase tracking-wider text-muted-ink whitespace-nowrap">{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((a, i) => {
                const Icon = SEV_ICON[a.severity] ?? Info;
                return (
                  <TableRow key={a.id} data-testid={`pgx-row-${i}`} className="hover:bg-page/50">
                    <TableCell>
                      <Badge className={cn("border text-xs uppercase font-bold inline-flex items-center gap-1", SEV_COLOR[a.severity] ?? "")}>
                        <Icon className="size-3" />{a.severity}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <button onClick={() => navigate(`/doctor/patients/${a.patient_id}`)}
                        className="inline-flex items-center gap-1 text-sm font-medium text-navy hover:text-teal"
                        data-testid={`pgx-patient-link-${i}`}>
                        {a.patient_name} <ChevronRight className="size-3 opacity-50" />
                      </button>
                      <div className="text-xs text-muted-ink font-mono">{a.patient_health_id}</div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-teal font-semibold">{a.gene ?? "—"}</TableCell>
                    <TableCell className="text-sm font-medium text-navy">{a.medication ?? "—"}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-ink max-w-[160px] truncate" title={a.high_risk_marker ?? ""}>{a.high_risk_marker ?? "—"}</TableCell>
                    <TableCell className="text-xs text-muted-ink max-w-[200px]">{a.detail}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={cn("text-xs capitalize",
                        a.status === "active" ? "border-orange-200 text-orange-700" :
                        a.status === "reviewed" ? "border-teal/30 text-teal" : "border-gray-300 text-gray-500")}>
                        {a.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {a.status === "active" && (
                        <div className="flex gap-1.5">
                          <button onClick={() => { setReviewing({ id: a.id, type: "review" }); setReviewNote(""); }}
                            data-testid={`pgx-review-btn-${i}`}
                            className="rounded px-2 py-1 text-xs font-medium border border-teal/30 text-teal hover:bg-teal/5">
                            Review
                          </button>
                          <button onClick={() => { setReviewing({ id: a.id, type: "dismiss" }); setReviewNote(""); }}
                            data-testid={`pgx-dismiss-btn-${i}`}
                            className="rounded px-2 py-1 text-xs font-medium border border-gray-200 text-gray-500 hover:bg-gray-50">
                            Dismiss
                          </button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
