import type { ReactNode } from "react";
import { AlertTriangle, FlaskConical, Inbox, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export function DemoBadge({ className, label }: { className?: string; label?: string }) {
  if (!label) return null;
  return (
    <span
      data-testid="demo-data-badge"
      title="Synthetic demo data — not real patients and not clinical guidance"
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-[#F59E0B]/30 bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#92400E]",
        className,
      )}
    >
      <FlaskConical className="size-3" /> {label}
    </span>
  );
}

export function LiveBadge() {
  return (
    <span data-testid="live-data-badge" className="inline-flex items-center gap-1 rounded-full border border-teal/20 bg-light-teal px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-teal">
      <span className="size-1.5 rounded-full bg-teal" /> Live data
    </span>
  );
}

const TONES: Record<string, string> = {
  approved: "bg-light-teal text-teal border-teal/20",
  rejected: "bg-[#FEE2E2] text-[#9B1C1C] border-[#E12D39]/20",
  inactive: "bg-[#F0F4F8] text-[#486581] border-soft-border",
  high: "bg-[#FEE2E2] text-[#9B1C1C] border-[#E12D39]/20",
  critical: "bg-[#FEE2E2] text-[#9B1C1C] border-[#E12D39]/20",
  moderate: "bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/30",
  warning: "bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/30",
  "pending review": "bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/30",
  "needs attention": "bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/30",
  skipped: "bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/30",
  pending: "bg-[#E0E8F9] text-[#2D3A8C] border-[#4C63B6]/20",
  "in progress": "bg-[#E0E8F9] text-[#2D3A8C] border-[#4C63B6]/20",
  informational: "bg-[#E0E8F9] text-[#2D3A8C] border-[#4C63B6]/20",
  info: "bg-[#E0E8F9] text-[#2D3A8C] border-[#4C63B6]/20",
  low: "bg-light-teal text-teal border-teal/20",
  complete: "bg-light-teal text-teal border-teal/20",
  active: "bg-light-teal text-teal border-teal/20",
  taken: "bg-light-teal text-teal border-teal/20",
  "on track": "bg-light-teal text-teal border-teal/20",
  "reviewed by doctor": "bg-light-teal text-teal border-teal/20",
};

export function StatusBadge({ value, testId }: { value: string; testId?: string }) {
  const tone = TONES[value.toLowerCase()] ?? "bg-page text-muted-ink border-soft-border";
  return (
    <span data-testid={testId} className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold", tone)}>
      {value}
    </span>
  );
}

export function Panel({
  title,
  action,
  children,
  className,
  testId,
  demo = false,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
  demo?: boolean;
}) {
  return (
    <section data-testid={testId} className={cn("rounded-2xl border border-soft-border bg-white p-6 shadow-sm shadow-navy/[0.03]", className)}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="font-heading text-lg font-semibold text-navy">{title}</h2>
          {demo && <DemoBadge />}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function SkeletonRows({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-3", className)} data-testid="loading-state">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 animate-pulse rounded-lg bg-page" />
      ))}
    </div>
  );
}

export function ErrorState({ onRetry, message = "We couldn't load this section." }: { onRetry?: () => void; message?: string }) {
  return (
    <div data-testid="error-state" className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-destructive/30 bg-[#FEE2E2]/40 p-8 text-center">
      <AlertTriangle className="size-6 text-destructive" />
      <p className="text-sm text-[#9B1C1C]">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          data-testid="error-retry-button"
          className="inline-flex items-center gap-1.5 rounded-lg border border-soft-border bg-white px-3 py-1.5 text-sm font-medium text-navy transition-colors hover:border-teal hover:text-teal"
        >
          <RefreshCw className="size-3.5" /> Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ message, testId = "empty-state" }: { message: string; testId?: string }) {
  return (
    <div data-testid={testId} className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-soft-border p-8 text-center">
      <Inbox className="size-6 text-[#9FB3C8]" />
      <p className="text-sm text-muted-ink">{message}</p>
    </div>
  );
}

export function timeAgo(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 0) {
    const ahead = -diff;
    if (ahead < 3600) return `in ${Math.max(1, Math.round(ahead / 60))} min`;
    if (ahead < 86400) return `in ${Math.round(ahead / 3600)} h`;
    return `in ${Math.round(ahead / 86400)} d`;
  }
  if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  return `${Math.round(diff / 86400)} d ago`;
}

export function formatDate(iso: string): string {
  const d = iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return d.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
