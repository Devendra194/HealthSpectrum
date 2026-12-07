import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export function QhsMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("size-10", className)} aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#087E8B" />
      <path d="M13 9c0 7 14 8 14 15s-14 8-14 15" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M27 9c0 7-14 8-14 15s14 8 14 15" stroke="#4FD1C5" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M15.5 14.5h9M15.5 25.5h9" stroke="#E6F4F4" strokeWidth="1.8" strokeLinecap="round" opacity=".8" />
    </svg>
  );
}

export function QhsLogo({ inverse = false, to = "/login" }: { inverse?: boolean; to?: string }) {
  return (
    <Link to={to} className="flex items-center gap-3" data-testid="qhs-logo-link" aria-label="Quick Health Spectrum home">
      <QhsMark />
      <div className="leading-tight">
        <div className={cn("font-heading text-lg font-extrabold tracking-tight", inverse ? "text-white" : "text-navy")}>
          QHS
        </div>
        <div className={cn("text-[11px] font-medium uppercase tracking-[0.18em]", inverse ? "text-[#9FB3C8]" : "text-muted-ink")}>
          Quick Health Spectrum
        </div>
      </div>
    </Link>
  );
}
