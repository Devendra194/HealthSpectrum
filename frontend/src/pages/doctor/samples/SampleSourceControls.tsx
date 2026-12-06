import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";

export const SampleSourceControls = ({ prefix, synthetic, onChange, disabled = false }: {
  prefix: string; synthetic: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) => <>
  <div className="flex flex-wrap gap-2" role="group" aria-label="Clinical data source" data-testid={`${prefix}-data-source`}>
    {[true, false].map((value) => <button key={String(value)} disabled={disabled} aria-pressed={synthetic === value}
      onClick={() => onChange(value)} data-testid={`${prefix}-mode-${value ? "synthetic" : "real"}`}
      className={cn("rounded-lg border px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50",
        synthetic === value ? "bg-navy border-navy text-white" : "bg-white border-soft-border text-navy hover:border-teal")}>
      {value ? "Synthetic examples" : "Real patients"}
    </button>)}
  </div>
  {synthetic && <div role="note" data-testid={`${prefix}-synthetic-notice`} className="flex items-start gap-3 border-l-4 border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
    <FlaskConical className="mt-0.5 size-5 shrink-0" />
    <p><strong>Synthetic examples — not real patients.</strong> Changes are shared across Prescriptions, Clinical Alerts, and PGx Risk Queue until reload, sign-out, or reset. No real records or audit logs are changed. Not for treatment decisions.</p>
  </div>}
</>;