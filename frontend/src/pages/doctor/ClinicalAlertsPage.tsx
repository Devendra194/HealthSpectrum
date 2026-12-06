import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { SkeletonRows, EmptyState, ErrorState } from "@/components/qhs/DashBits";
import { apiGet, apiPost, apiPatch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ClinicalAlertCard } from "./ClinicalAlertCard";
import { useClinicalSamples } from "./samples/useClinicalSamples";
import { SampleSourceControls } from "./samples/SampleSourceControls";
import type { PgxQueueAlert } from "./pgxQueueSamples";

export default function ClinicalAlertsPage() {
  const qc = useQueryClient();
  const { synthetic, setSynthetic, alerts: samples, resetSamples, reviewAlert, version } = useClinicalSamples();
  const [q, setQ] = useState("");
  const [sevFilter, setSevFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("open");
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const params = new URLSearchParams();
  if (sevFilter !== "all") params.set("severity", sevFilter);
  if (typeFilter !== "all") params.set("alert_type", typeFilter);
  if (statusFilter !== "open") params.set("status", statusFilter);
  const { data: liveAlerts = [], isPending, isError, refetch } = useQuery({
    queryKey: ["clinical-alerts", sevFilter, typeFilter, statusFilter], enabled: !synthetic,
    queryFn: () => apiGet<PgxQueueAlert[]>(`/alerts?${params}`),
  });
  const alerts = synthetic ? samples : liveAlerts;
  function clearControls() { setQ(""); setSevFilter("all"); setTypeFilter("all"); setStatusFilter("open"); }
  function invalidateRealData() {
    qc.invalidateQueries({ queryKey: ["clinical-alerts"] }); qc.invalidateQueries({ queryKey: ["pgx-queue"] });
  }
  async function syncNow() {
    if (synthetic) { resetSamples(); clearControls(); toast.success("All connected examples reset. Real records unchanged."); return; }
    setSyncing(true);
    try { const r = await apiPost<{ message: string }>("/alerts/sync"); toast.success(r.message); invalidateRealData(); }
    catch { toast.error("Sync failed"); }
    finally { setSyncing(false); }
  }
  async function act(id: string, type: "review" | "dismiss", notes: string) {
    if (synthetic) {
      reviewAlert(id, type, notes);
      toast.success(type === "review" ? "Sample reviewed. Connected examples updated." : "Sample dismissed. Connected examples updated.");
      return;
    }
    if (id.startsWith("sample-")) throw new Error("Synthetic records cannot be submitted");
    setSaving(true);
    try { await apiPatch(`/alerts/${id}/${type}`, { notes: notes.trim() || null }); invalidateRealData(); toast.success(type === "review" ? "Marked as reviewed" : "Alert dismissed"); }
    finally { setSaving(false); }
  }
  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return alerts.filter((a) => (sevFilter === "all" || a.severity === sevFilter) &&
      (typeFilter === "all" || a.alert_type === typeFilter) &&
      (statusFilter === "open" ? ["active", "reviewed"].includes(a.status) : a.status === statusFilter) &&
      (!n || [a.patient_name, a.patient_health_id, a.title, a.medication, a.gene, a.allergen].some((v) => v?.toLowerCase().includes(n))));
  }, [alerts, q, sevFilter, typeFilter, statusFilter]);
  const critCount = filtered.filter((a) => a.severity === "critical" && a.status === "active").length;
  const warnCount = filtered.filter((a) => a.severity === "warning" && a.status === "active").length;

  return <div className="min-w-0 max-w-full space-y-6 animate-rise">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="font-heading text-2xl font-bold text-navy sm:text-3xl" data-testid="alerts-title">Clinical Alerts</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {critCount > 0 && <Badge data-testid="alerts-critical-count" className="bg-red-100 text-red-700 border border-red-300 text-xs">{critCount} critical</Badge>}
          {warnCount > 0 && <Badge data-testid="alerts-warning-count" className="bg-amber-100 text-amber-700 border border-amber-300 text-xs">{warnCount} warning</Badge>}
          <span data-testid="alerts-result-count" aria-live="polite" className="text-sm text-muted-ink">{filtered.length} {synthetic ? "synthetic " : ""}alert{filtered.length !== 1 ? "s" : ""} shown</span>
        </div>
      </div>
      <button onClick={syncNow} disabled={syncing || saving} data-testid="sync-alerts-btn" className="inline-flex items-center gap-2 rounded-lg border border-soft-border bg-white px-4 py-2 text-sm font-semibold text-navy shadow-sm hover:border-teal hover:text-teal disabled:opacity-50">
        <RefreshCw className={cn("size-4", syncing && "animate-spin")} />{synthetic ? "Reset all examples" : syncing ? "Syncing…" : "Sync Alerts"}
      </button>
    </div>
    <SampleSourceControls prefix="alerts" synthetic={synthetic} disabled={syncing || saving} onChange={(value) => { setSynthetic(value); clearControls(); }} />
    <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 basis-full flex-1 sm:basis-auto sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patient, medication, gene…" aria-label="Search clinical alerts" data-testid="alerts-search" className="h-10 w-full rounded-lg border border-soft-border bg-page pl-9 pr-3 text-sm text-navy focus:border-teal focus:outline-none" />
        </div>
        {["all", "critical", "warning", "info"].map((s) => <button key={s} onClick={() => setSevFilter(s)} aria-pressed={sevFilter === s} data-testid={`sev-filter-${s}`} className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition-colors capitalize", sevFilter === s ? "border-navy bg-navy text-white" : "border-soft-border text-muted-ink hover:text-navy")}>{s === "all" ? "All severities" : s}</button>)}
        {[["allergy_drug", "allergy", "Allergy only"], ["pgx_gene_drug", "pgx", "PGx only"]].map(([type, suffix, label]) => <button key={type} onClick={() => setTypeFilter(typeFilter === type ? "all" : type)} aria-pressed={typeFilter === type} data-testid={`type-filter-${suffix}`} className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition-colors", typeFilter === type ? "border-navy bg-navy text-white" : "border-soft-border text-muted-ink hover:text-navy")}>{label}</button>)}
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Alert review status" data-testid="alerts-status-filter" className="h-9 max-w-full rounded-lg border border-soft-border bg-white px-3 text-xs font-medium text-navy">
          <option value="open">Active & reviewed</option><option value="active">Awaiting review</option><option value="reviewed">Reviewed</option><option value="dismissed">Dismissed</option>
          {synthetic && <option value="resolved">Resolved (no active sample Rx)</option>}
        </select>
      </div>
      {!synthetic && isPending ? <div data-testid="alerts-loading"><SkeletonRows rows={4} /></div> : !synthetic && isError ? <div data-testid="alerts-error"><ErrorState onRetry={refetch} /></div> : filtered.length === 0 ?
        <EmptyState message="No alerts match your filters." testId="alerts-empty" /> :
        <div className="space-y-3" data-testid="alerts-list">{filtered.map((a) => <ClinicalAlertCard key={`${synthetic}-${version}-${a.id}`} alert={a} synthetic={synthetic} busy={saving || syncing} onAction={act} />)}</div>}
    </div>
  </div>;
}