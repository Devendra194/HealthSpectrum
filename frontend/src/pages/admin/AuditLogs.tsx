import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Lock, RotateCcw } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LiveBadge, SkeletonRows } from "@/components/qhs/DashBits";
import { apiGet } from "@/lib/api";
import { describeAudit, eventLabel, utcStamp } from "@/lib/admin";
import { parseApiError } from "@/lib/auth";
import type { AuditLogPage } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;
const ctl = "h-10 rounded-lg border border-soft-border bg-white px-3 text-sm text-navy focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20";

function tone(action: string) {
  if (action.includes("failed") || action.includes("rejected") || action.includes("suspended")) return "bg-[#FEE2E2] text-[#9B1C1C]";
  if (action.startsWith("doctor.") || action.startsWith("patient.")) return "bg-[#FEF3C7] text-[#92400E]";
  if (action.startsWith("auth.")) return "bg-[#E0E8F9] text-[#2D3A8C]";
  return "bg-light-teal text-teal";
}

export default function AuditLogs() {
  const [user, setUser] = useState("");
  const [applied, setApplied] = useState({ user: "", action: "", from: "", to: "" });
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const qs = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) });
  if (applied.user) qs.set("q", applied.user);
  if (applied.action) qs.set("event_type", applied.action);
  if (applied.from) qs.set("date_from", applied.from);
  if (applied.to) qs.set("date_to", applied.to);

  const q = useQuery({
    queryKey: ["admin", "audit", applied, page],
    queryFn: () => apiGet<AuditLogPage>(`/admin/audit-logs?${qs.toString()}`),
    placeholderData: keepPreviousData,
  });
  const data = q.isError ? undefined : q.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const apply = (next: Partial<typeof applied> = {}) => {
    setApplied({ user: user.trim(), action, from, to, ...next });
    setPage(1);
  };
  const reset = () => {
    setUser(""); setAction(""); setFrom(""); setTo("");
    setApplied({ user: "", action: "", from: "", to: "" });
    setPage(1);
  };

  return (
    <div className="space-y-6 animate-rise">
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="audit-page-title">Audit Logs</h1>
          <LiveBadge />
          <span className="inline-flex items-center gap-1 rounded-full bg-page px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-ink ring-1 ring-soft-border"><Lock className="size-3" /> Read-only</span>
        </div>
        <p className="mt-1 text-muted-ink">Append-only record of sign-ins, verification and account decisions (who, what, target, previous → new status, reason). Cannot be edited. All timestamps are UTC.</p>
      </div>

      <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6">
        <form className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-[1.4fr_1.2fr_1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); apply(); }} data-testid="audit-filters">
          <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="User email (actor or target)" className={ctl} data-testid="audit-filter-user" />
          <select value={action} onChange={(e) => { setAction(e.target.value); apply({ action: e.target.value }); }} className={ctl} data-testid="audit-filter-action">
            <option value="">All events</option>
            {(data?.available_event_types ?? []).map((a) => <option key={a} value={a}>{eventLabel(a)}</option>)}
          </select>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={ctl} data-testid="audit-filter-from" aria-label="From date (UTC)" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={ctl} data-testid="audit-filter-to" aria-label="To date (UTC)" />
          <div className="flex gap-2">
            <button type="submit" className="h-10 rounded-lg bg-teal px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-hover" data-testid="audit-filter-apply">Apply</button>
            <button type="button" onClick={reset} aria-label="Reset filters" className="grid size-10 place-items-center rounded-lg border border-soft-border text-muted-ink transition-colors hover:text-navy" data-testid="audit-filter-reset"><RotateCcw className="size-4" /></button>
          </div>
        </form>

        {q.isPending ? <SkeletonRows rows={8} /> : q.isError ? <ErrorState message={parseApiError(q.error).message} onRetry={() => q.refetch()} /> : data?.items.length === 0 ? (
          <EmptyState message="No audit events match these filters." testId="audit-empty" />
        ) : (
          <Table data-testid="audit-table">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {["Timestamp (UTC)", "Action", "Actor", "Target", "Details", "IP"].map((h) => <TableHead key={h} className="text-xs font-semibold uppercase tracking-wider text-muted-ink">{h}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.items.map((e) => (
                <TableRow key={e.id} data-testid={`audit-row-${e.id}`} className="hover:bg-page/70">
                  <TableCell className="whitespace-nowrap font-mono text-xs text-muted-ink">{utcStamp(e.timestamp)}</TableCell>
                  <TableCell><span className={cn("whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", tone(e.event_type))} data-testid="audit-action">{eventLabel(e.event_type)}</span></TableCell>
                  <TableCell className="text-sm text-navy">{e.actor_email ?? <span className="text-[#829AB1]">{e.event_type === "user.registered" ? "Self" : "System"}</span>}{e.actor_role && <span className="ml-1 text-xs capitalize text-[#829AB1]">({e.actor_role})</span>}</TableCell>
                  <TableCell className="text-sm text-muted-ink">{e.target_email ?? "—"}</TableCell>
                  <TableCell className="max-w-xs whitespace-normal text-xs text-muted-ink">{describeAudit(e)}</TableCell>
                  <TableCell className="font-mono text-xs text-[#829AB1]">{e.ip_address ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {data && (
          <div className="mt-4 flex items-center justify-between gap-2" data-testid="audit-pagination">
            <span className="text-xs text-muted-ink" data-testid="audit-total">{data.total} events</span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-ink">Page {page} of {pages}</span>
              <button disabled={page <= 1} onClick={() => setPage(page - 1)} data-testid="audit-prev-page" className="grid size-8 place-items-center rounded-lg border border-soft-border disabled:opacity-40"><ChevronLeft className="size-4" /></button>
              <button disabled={page >= pages} onClick={() => setPage(page + 1)} data-testid="audit-next-page" className="grid size-8 place-items-center rounded-lg border border-soft-border disabled:opacity-40"><ChevronRight className="size-4" /></button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
