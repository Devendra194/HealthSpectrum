import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Ban, AlertTriangle, Info, ChevronRight, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { PgxQueueAlert } from "./pgxQueueSamples";

const COLOR: Record<string, string> = { critical: "border-red-300 bg-red-50", warning: "border-amber-300 bg-amber-50", info: "border-blue-200 bg-blue-50" };
const BADGE: Record<string, string> = { critical: "bg-red-100 text-red-700 border-red-300", warning: "bg-amber-100 text-amber-700 border-amber-300", info: "bg-blue-100 text-blue-700 border-blue-200" };

export const ClinicalAlertCard = ({ alert, synthetic, busy, onAction }: {
  alert: PgxQueueAlert; synthetic: boolean; busy: boolean;
  onAction: (id: string, type: "review" | "dismiss", notes: string) => Promise<void>;
}) => {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  const [notes, setNotes] = useState("");
  const [acting, setActing] = useState<"review" | "dismiss" | null>(null);
  const id = alert.id;
  const Icon = alert.severity === "critical" ? Ban : alert.severity === "warning" ? AlertTriangle : Info;
  async function act(type: "review" | "dismiss") {
    if (acting || busy) return;
    setActing(type);
    try { await onAction(id, type, notes); setExpanded(false); setNotes(""); }
    catch { toast.error("Action failed. Please try again."); }
    finally { setActing(null); }
  }
  return <div className={cn("rounded-xl border p-4 transition-shadow hover:shadow-sm", COLOR[alert.severity])} data-testid={`alert-card-${id}`}>
    <div className="flex flex-wrap items-start gap-3">
      <Icon className={cn("mt-0.5 size-4 shrink-0", alert.severity === "critical" ? "text-red-700" : alert.severity === "warning" ? "text-amber-700" : "text-blue-700")} />
      <div className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-sm text-navy" data-testid={`alert-title-${id}`}>{alert.title}</span>
          <Badge data-testid={`alert-severity-${id}`} className={cn("border text-xs uppercase font-bold", BADGE[alert.severity])}>{alert.severity}</Badge>
          <Badge data-testid={`alert-type-${id}`} variant="outline" className="text-xs text-muted-ink border-current">{alert.alert_type === "allergy_drug" ? "Allergy conflict" : "Gene–Drug (PGx)"}</Badge>
          <Badge data-testid={`alert-status-${id}`} variant="outline" className="text-xs capitalize text-muted-ink border-current">{alert.status}</Badge>
        </div>
        <p className="text-xs text-muted-ink" data-testid={`alert-detail-${id}`}>{alert.detail}</p>
        {synthetic && alert.status === "resolved" && <p className="text-xs font-medium text-muted-ink" data-testid={`alert-resolved-${id}`}>No active sample prescription. Historical example only.</p>}
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-ink">
          {synthetic ? <span data-testid={`alert-sample-patient-${id}`} className="font-medium text-navy">{alert.patient_name} ({alert.patient_health_id})</span> :
            <button onClick={() => navigate(`/doctor/patients/${alert.patient_id}`)} className="inline-flex items-center gap-1 font-medium text-navy hover:text-teal" data-testid={`alert-patient-link-${id}`}>{alert.patient_name} ({alert.patient_health_id})<ChevronRight className="size-3" /></button>}
          {alert.medication && <span data-testid={`alert-medication-${id}`}>Medication: <span className="font-medium text-navy">{alert.medication}</span></span>}
          {alert.gene && <span data-testid={`alert-gene-${id}`}>Gene: {alert.gene}</span>}
          {alert.allergen && <span data-testid={`alert-allergen-${id}`}>Allergen: {alert.allergen}</span>}
          {alert.source && <span data-testid={`alert-source-${id}`}>Source: {alert.source}</span>}
        </div>
        {alert.high_risk_marker && <p className="text-xs text-muted-ink" data-testid={`alert-marker-${id}`}>High-risk marker: <span className="font-mono text-navy">{alert.high_risk_marker}</span></p>}
        {alert.review_notes && <p className="text-xs text-muted-ink italic" data-testid={`alert-saved-note-${id}`}>Note: {alert.review_notes}</p>}
      </div>
      {alert.status === "active" && <button disabled={busy || acting !== null} onClick={() => { setExpanded(!expanded); setNotes(""); }} data-testid={`alert-review-toggle-${id}`}
        className="shrink-0 rounded-lg border border-soft-border px-3 py-1.5 text-xs font-semibold text-navy hover:border-teal hover:text-teal disabled:opacity-50">{expanded ? "Cancel" : "Review / Dismiss"}</button>}
    </div>
    {expanded && alert.status === "active" && <div className="mt-3 border-t border-black/5 pt-3 space-y-2" data-testid={`alert-review-panel-${id}`}>
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Add review notes (optional)…" aria-label={`Review notes for ${alert.patient_name}, ${alert.medication}`} maxLength={2000} disabled={busy || acting !== null}
        className="w-full rounded-lg border border-soft-border bg-white px-3 py-2 text-xs focus:border-teal focus:outline-none" rows={2} data-testid={`alert-notes-input-${id}`} />
      <div className="flex flex-wrap gap-2">
        <button onClick={() => act("review")} disabled={busy || acting !== null} data-testid={`alert-confirm-review-${id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-teal px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal/90 disabled:opacity-50"><CheckCircle2 className="size-3.5" />{acting === "review" ? "Saving…" : "Mark Reviewed"}</button>
        <button onClick={() => act("dismiss")} disabled={busy || acting !== null} data-testid={`alert-dismiss-${id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><XCircle className="size-3.5" />{acting === "dismiss" ? "Saving…" : "Dismiss"}</button>
      </div>
    </div>}
  </div>;
};