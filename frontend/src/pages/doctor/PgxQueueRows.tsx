import { useNavigate } from "react-router-dom";
import { AlertTriangle, Ban, ChevronRight, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { PgxQueueAlert } from "./pgxQueueSamples";

const SEV_COLOR: Record<string, string> = {
  critical: "bg-red-100 text-red-700 border-red-300",
  warning: "bg-amber-100 text-amber-700 border-amber-300",
  info: "bg-blue-100 text-blue-700 border-blue-200",
};

export const PgxQueueRows = ({ alerts, synthetic, onReview }: {
  alerts: PgxQueueAlert[];
  synthetic: boolean;
  onReview: (id: string, type: "review" | "dismiss") => void;
}) => {
  const navigate = useNavigate();
  return <>{alerts.map((a, i) => {
    const Icon = a.severity === "critical" ? Ban : a.severity === "warning" ? AlertTriangle : Info;
    return (
      <TableRow key={a.id} data-testid={`pgx-row-${i}`} className="hover:bg-page/50">
        <TableCell>
          <Badge data-testid={`pgx-severity-${a.id}`} className={cn("border text-xs uppercase font-bold inline-flex items-center gap-1", SEV_COLOR[a.severity])}>
            <Icon className="size-3" />{a.severity}
          </Badge>
        </TableCell>
        <TableCell>
          {synthetic ? <span className="text-sm font-medium text-navy" data-testid={`pgx-sample-patient-${a.id}`}>{a.patient_name}</span> : (
            <button onClick={() => navigate(`/doctor/patients/${a.patient_id}`)}
              className="inline-flex items-center gap-1 text-sm font-medium text-navy hover:text-teal"
              data-testid={`pgx-patient-link-${i}`}>
              {a.patient_name} <ChevronRight className="size-3 opacity-50" />
            </button>
          )}
          <div className="text-xs text-muted-ink font-mono" data-testid={`pgx-health-id-${a.id}`}>{a.patient_health_id}</div>
        </TableCell>
        <TableCell data-testid={`pgx-gene-${a.id}`} className="font-mono text-xs text-teal font-semibold">{a.gene ?? "—"}</TableCell>
        <TableCell data-testid={`pgx-medication-${a.id}`} className="text-sm font-medium text-navy">{a.medication ?? "—"}</TableCell>
        <TableCell data-testid={`pgx-marker-${a.id}`} className="font-mono text-xs text-muted-ink whitespace-normal min-w-28 max-w-44">{a.high_risk_marker ?? "—"}</TableCell>
        <TableCell className="text-xs text-muted-ink whitespace-normal min-w-48 max-w-72">
          <p data-testid={`pgx-detail-${a.id}`}>{a.detail}</p>
          {synthetic && a.status === "resolved" && <p className="mt-1" data-testid={`pgx-resolved-${a.id}`}>No active sample prescription. Historical example only.</p>}
          {a.source && <p className="mt-1.5 text-[11px]" data-testid={`pgx-source-${a.id}`}>Source: {a.source}</p>}
        </TableCell>
        <TableCell className="whitespace-normal min-w-28 max-w-52">
          <Badge data-testid={`pgx-status-${a.id}`} variant="outline" className={cn("text-xs capitalize",
            a.status === "active" ? "border-orange-200 text-orange-700" :
            a.status === "reviewed" ? "border-teal/30 text-teal" : "border-gray-300 text-gray-500")}>
            {a.status}
          </Badge>
          {a.review_notes && <p className="mt-2 text-xs text-muted-ink break-words [overflow-wrap:anywhere]" data-testid={`pgx-saved-note-${a.id}`}>{a.review_notes}</p>}
        </TableCell>
        <TableCell>
          {a.status === "active" && <div className="flex gap-1.5">
            <button onClick={() => onReview(a.id, "review")} data-testid={`pgx-review-btn-${i}`}
              className="rounded px-2 py-1 text-xs font-medium border border-teal/30 text-teal hover:bg-teal/5 transition-colors">Review</button>
            <button onClick={() => onReview(a.id, "dismiss")} data-testid={`pgx-dismiss-btn-${i}`}
              className="rounded px-2 py-1 text-xs font-medium border border-gray-200 text-gray-500 hover:bg-gray-50 transition-colors">Dismiss</button>
          </div>}
        </TableCell>
      </TableRow>
    );
  })}</>;
};