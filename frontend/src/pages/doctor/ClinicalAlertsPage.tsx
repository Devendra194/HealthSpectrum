import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Search, ChevronRight, Ban, AlertTriangle, Info, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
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
  critical: "border-red-300 bg-red-50",
  warning:  "border-amber-300 bg-amber-50",
  info:     "border-blue-200 bg-blue-50",
};
const SEV_BADGE: Record<string, string> = {
  critical: "bg-red-100 text-red-700 border-red-300",
  warning:  "bg-amber-100 text-amber-700 border-amber-300",
  info:     "bg-blue-100 text-blue-700 border-blue-200",
};
const SEV_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  critical: Ban, warning: AlertTriangle, info: Info,
};
const TYPE_LABEL: Record<string, string> = {
  allergy_drug: "Allergy conflict", pgx_gene_drug: "Gene–Drug (PGx)",
};

function AlertCard({ alert, onAction }: { alert: AlertOut; onAction: () => void }) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  const [notes, setNotes] = useState("");
  const [acting, setActing] = useState<"review" | "dismiss" | null>(null);
  const Icon = SEV_ICON[alert.severity] ?? Info;

  async function act(type: "review" | "dismiss") {
    setActing(type);
    try {
      await apiPatch(`/alerts/${alert.id}/${type}`, { notes: notes || null });
      toast.success(type === "review" ? "Marked as reviewed" : "Alert dismissed");
      onAction();
    } catch { toast.error("Action failed"); }
    finally { setActing(null); setExpanded(false); }
  }

  const isResolved = alert.status !== "active";

  return (
    <div className={cn("rounded-xl border p-4 transition-shadow hover:shadow-sm", SEV_COLOR[alert.severity])} data-testid={`alert-card-${alert.id}`}>
      <div className="flex flex-wrap items-start gap-3">
        <Icon className={cn("mt-0.5 size-4 shrink-0", alert.severity === "critical" ? "text-red-700" : alert.severity === "warning" ? "text-amber-700" : "text-blue-700")} />
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-sm text-navy" data-testid="alert-title">{alert.title}</span>
            <Badge className={cn("border text-xs uppercase font-bold shrink-0", SEV_BADGE[alert.severity])}>{alert.severity}</Badge>
            <Badge variant="outline" className="text-xs text-muted-ink border-current">{TYPE_LABEL[alert.alert_type] ?? alert.alert_type}</Badge>
            {isResolved && (
              <Badge variant="outline" className={cn("text-xs capitalize", alert.status === "reviewed" ? "border-teal/30 text-teal" : "border-gray-300 text-gray-500")}>
                {alert.status}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-ink">{alert.detail}</p>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-ink">
            <button onClick={() => navigate(`/doctor/patients/${alert.patient_id}`)}
              className="inline-flex items-center gap-1 font-medium text-navy hover:text-teal" data-testid="alert-patient-link">
              {alert.patient_name} ({alert.patient_health_id}) <ChevronRight className="size-3" />
            </button>
            {alert.medication && <span>Medication: <span className="text-navy font-medium">{alert.medication}</span></span>}
            {alert.gene && <span>Gene: <span className="text-navy font-mono text-xs">{alert.gene}</span></span>}
            {alert.allergen && <span>Allergen: <span className="text-navy font-medium">{alert.allergen}</span></span>}
            {alert.source && <span className="opacity-70">Source: {alert.source}</span>}
          </div>
          {alert.high_risk_marker && (
            <p className="text-xs text-muted-ink">High-risk marker: <span className="font-mono text-navy">{alert.high_risk_marker}</span></p>
          )}
          {isResolved && alert.review_notes && (
            <p className="text-xs text-muted-ink italic">Note: {alert.review_notes}</p>
          )}
        </div>
        {!isResolved && (
          <button onClick={() => setExpanded((e) => !e)}
            className="shrink-0 rounded-lg border border-soft-border px-3 py-1.5 text-xs font-semibold text-navy hover:border-teal hover:text-teal"
            data-testid="alert-review-toggle">
            {expanded ? "Cancel" : "Review / Dismiss"}
          </button>
        )}
      </div>

      {expanded && (
        <div className="mt-3 border-t border-black/5 pt-3 space-y-2" data-testid="alert-review-panel">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Add review notes (optional)…"
            className="w-full rounded-lg border border-soft-border bg-white px-3 py-2 text-xs focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
            rows={2} data-testid="alert-notes-input" />
          <div className="flex gap-2">
            <button onClick={() => act("review")} disabled={acting !== null}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal/90 disabled:opacity-50"
              data-testid="alert-confirm-review-btn">
              <CheckCircle2 className="size-3.5" /> {acting === "review" ? "Saving…" : "Mark Reviewed"}
            </button>
            <button onClick={() => act("dismiss")} disabled={acting !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
              data-testid="alert-dismiss-btn">
              <XCircle className="size-3.5" /> {acting === "dismiss" ? "Saving…" : "Dismiss"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ClinicalAlertsPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [sevFilter, setSevFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [showDismissed, setShowDismissed] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const params = new URLSearchParams();
  if (sevFilter !== "all") params.set("severity", sevFilter);
  if (typeFilter !== "all") params.set("alert_type", typeFilter);
  if (showDismissed) params.set("status", "dismissed");

  const { data: alerts = [], isPending, isError, refetch } = useQuery({
    queryKey: ["clinical-alerts", sevFilter, typeFilter, showDismissed],
    queryFn: () => apiGet<AlertOut[]>(`/alerts?${params}`),
  });

  async function syncNow() {
    setSyncing(true);
    try {
      const r = await apiPost<{ new_alerts: number; message: string }>("/alerts/sync");
      toast.success(r.message);
      qc.invalidateQueries({ queryKey: ["clinical-alerts"] });
    } catch { toast.error("Sync failed"); }
    finally { setSyncing(false); }
  }

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return alerts.filter((a) =>
      !n || a.patient_name.toLowerCase().includes(n) ||
      a.title.toLowerCase().includes(n) ||
      (a.medication ?? "").toLowerCase().includes(n) ||
      (a.gene ?? "").toLowerCase().includes(n)
    );
  }, [alerts, q]);

  const critCount = alerts.filter((a) => a.severity === "critical" && a.status === "active").length;
  const warnCount = alerts.filter((a) => a.severity === "warning" && a.status === "active").length;

  return (
    <div className="space-y-6 animate-rise">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="alerts-title">Clinical Alerts</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {critCount > 0 && <Badge className="bg-red-100 text-red-700 border border-red-300 text-xs">{critCount} critical</Badge>}
            {warnCount > 0 && <Badge className="bg-amber-100 text-amber-700 border border-amber-300 text-xs">{warnCount} warning</Badge>}
            <span className="text-sm text-muted-ink">{filtered.length} alert{filtered.length !== 1 ? "s" : ""} shown</span>
          </div>
        </div>
        <button onClick={syncNow} disabled={syncing} data-testid="sync-alerts-btn"
          className="inline-flex items-center gap-2 rounded-lg border border-soft-border bg-white px-4 py-2 text-sm font-semibold text-navy shadow-sm hover:border-teal hover:text-teal disabled:opacity-50">
          <RefreshCw className={cn("size-4", syncing && "animate-spin")} />
          {syncing ? "Syncing…" : "Sync Alerts"}
        </button>
      </div>

      <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patient, medication, gene…"
              data-testid="alerts-search"
              className="h-10 w-full rounded-lg border border-soft-border bg-page pl-9 pr-3 text-sm text-navy placeholder:text-[#9FB3C8] focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20" />
          </div>
          {["all", "critical", "warning", "info"].map((s) => (
            <button key={s} onClick={() => setSevFilter(s)} data-testid={`sev-filter-${s}`}
              className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition-colors capitalize",
                sevFilter === s ? "border-navy bg-navy text-white" : "border-soft-border text-muted-ink hover:text-navy")}>
              {s === "all" ? "All severities" : s}
            </button>
          ))}
          <button onClick={() => setTypeFilter(typeFilter === "allergy_drug" ? "all" : "allergy_drug")} data-testid="type-filter-allergy"
            className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
              typeFilter === "allergy_drug" ? "border-navy bg-navy text-white" : "border-soft-border text-muted-ink hover:text-navy")}>
            Allergy only
          </button>
          <button onClick={() => setTypeFilter(typeFilter === "pgx_gene_drug" ? "all" : "pgx_gene_drug")} data-testid="type-filter-pgx"
            className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
              typeFilter === "pgx_gene_drug" ? "border-navy bg-navy text-white" : "border-soft-border text-muted-ink hover:text-navy")}>
            PGx only
          </button>
          <label className="flex items-center gap-1.5 text-xs font-medium text-muted-ink cursor-pointer select-none">
            <input type="checkbox" checked={showDismissed} onChange={(e) => setShowDismissed(e.target.checked)} className="accent-teal" data-testid="show-dismissed-toggle" />
            Show dismissed
          </label>
        </div>

        {isPending ? <SkeletonRows rows={4} /> :
         isError ? <ErrorState onRetry={refetch} /> :
         filtered.length === 0 ? (
           <EmptyState message={alerts.length === 0
             ? "No clinical alerts. Add genetic markers, allergies, and active medications to generate alerts."
             : "No alerts match your filters."} testId="alerts-empty" />
         ) : (
           <div className="space-y-3" data-testid="alerts-list">
             {filtered.map((a) => (
               <AlertCard key={a.id} alert={a} onAction={() => qc.invalidateQueries({ queryKey: ["clinical-alerts"] })} />
             ))}
           </div>
         )}
      </div>
    </div>
  );
}
