import { useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DemoBadge, EmptyState, ErrorState, SkeletonRows, StatusBadge, formatDate, formatDateTime } from "@/components/qhs/DashBits";
import { ApiError, apiGet } from "@/lib/api";
import type { Role, SectionResponse } from "@/lib/types";

/** Generic demo list page for any sidebar section served by /api/{role}/sections/{key}. */
export default function SectionPage({ role }: { role: Role }) {
  const { section = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const [badgeFilter, setBadgeFilter] = useState("all");

  const query = useQuery({
    queryKey: [role, "section", section],
    queryFn: () => apiGet<SectionResponse>(`/${role}/sections/${section}`),
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  });
  const data = query.isError ? undefined : query.data;
  const badgeCol = data?.columns.find((c) => c.kind === "badge");
  const badgeValues = useMemo(() => Array.from(new Set((data?.rows ?? []).map((r) => (badgeCol ? r[badgeCol.key] : "")))).filter(Boolean), [data, badgeCol]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.rows ?? []).filter(
      (r) =>
        (!needle || Object.values(r).some((v) => v.toLowerCase().includes(needle))) &&
        (badgeFilter === "all" || !badgeCol || r[badgeCol.key] === badgeFilter),
    );
  }, [data, q, badgeFilter, badgeCol]);

  const notFound = query.error instanceof ApiError && query.error.status === 404;

  return (
    <div className="space-y-6 animate-rise" key={section}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="section-title">
              {data?.title ?? (notFound ? "Section not found" : " ")}
            </h1>
            {data?.is_demo && <DemoBadge />}
          </div>
          <p className="mt-1 text-muted-ink" data-testid="section-description">{data?.description}</p>
        </div>
      </div>

      {data?.notice && (
        <div className="rounded-xl border border-[#F59E0B]/30 bg-[#FEF3C7] px-4 py-3 text-sm text-[#92400E]" data-testid="section-demo-notice">
          {data.notice}
        </div>
      )}

      <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
            <input
              value={q}
              onChange={(e) => {
                const v = e.target.value;
                setParams(v ? { q: v } : {}, { replace: true });
              }}
              placeholder="Filter rows…"
              data-testid="section-filter-input"
              className="h-10 w-full rounded-lg border border-soft-border bg-page pl-9 pr-3 text-sm text-navy placeholder:text-[#9FB3C8] focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
            />
          </div>
          {badgeCol && badgeValues.length > 1 && (
            <div className="flex flex-wrap gap-1.5" data-testid="section-status-filter">
              {["all", ...badgeValues].map((v) => (
                <button
                  key={v}
                  onClick={() => setBadgeFilter(v)}
                  data-testid={`section-status-filter-${v.toLowerCase().replace(/\s+/g, "-")}`}
                  className={
                    badgeFilter === v
                      ? "rounded-full border border-navy bg-navy px-3 py-1 text-xs font-semibold text-white"
                      : "rounded-full border border-soft-border px-3 py-1 text-xs font-semibold text-muted-ink transition-colors hover:text-navy"
                  }
                >
                  {v === "all" ? "All" : v}
                </button>
              ))}
            </div>
          )}
          {data && <span className="ml-auto text-xs text-muted-ink" data-testid="section-row-count">{rows.length} of {data.rows.length} rows</span>}
        </div>

        {query.isPending ? (
          <SkeletonRows rows={6} />
        ) : notFound ? (
          <EmptyState message="This section doesn't exist." testId="section-not-found" />
        ) : query.isError ? (
          <ErrorState onRetry={() => query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState message="No rows match your filters." testId="section-empty" />
        ) : (
          <Table data-testid="section-table">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {data?.columns.map((c) => (
                  <TableHead key={c.key} className="text-xs font-semibold uppercase tracking-wider text-muted-ink">{c.label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={i} data-testid={`section-row-${i}`} className="transition-colors hover:bg-page/70">
                  {data?.columns.map((c) => (
                    <TableCell key={c.key} className={c.key.endsWith("id") ? "font-mono text-xs text-muted-ink" : "text-navy"}>
                      {c.kind === "badge" ? (
                        <StatusBadge value={r[c.key]} />
                      ) : c.kind === "date" ? (
                        r[c.key].length > 10 ? formatDateTime(r[c.key]) : formatDate(r[c.key])
                      ) : (
                        <span className="whitespace-normal">{r[c.key]}</span>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
