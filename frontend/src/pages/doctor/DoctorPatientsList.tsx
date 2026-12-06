import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search, UserCircle2, Dna, ChevronRight, UserPlus } from "lucide-react";
import { AddPatientDialog } from "@/pages/doctor/AddPatientDialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { SkeletonRows, EmptyState, ErrorState } from "@/components/qhs/DashBits";
import { apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";

interface PatientListRow {
  patient_id: string;
  health_id: string;
  name: string;
  age: number;
  sex: "F" | "M";
  last_visit: string;
  genetic_status: string;
  risk_status: string;
  conditions: string[];
  is_demo: boolean;
}

const GENETIC_COLOR: Record<string, string> = {
  Complete:        "bg-teal/10 text-teal border-teal/20",
  "Not tested":    "bg-gray-100 text-gray-500 border-gray-200",
  "Pending review":"bg-amber-100 text-amber-700 border-amber-200",
  "In progress":   "bg-blue-100 text-blue-700 border-blue-200",
};

export default function DoctorPatientsList() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [geneticFilter, setGeneticFilter] = useState("all");
  const [params, setParams] = useSearchParams();
  const [addOpen, setAddOpenState] = useState(params.get("add") === "1");
  const setAddOpen = (v: boolean) => { setAddOpenState(v); if (!v && params.has("add")) setParams({}, { replace: true }); };

  const { data: patients = [], isPending, isError, refetch } = useQuery({
    queryKey: ["clinical", "patients"],
    queryFn: () => apiGet<PatientListRow[]>("/clinical/patients"),
  });

  const geneticValues = useMemo(
    () => Array.from(new Set(patients.map((p) => p.genetic_status))).filter(Boolean),
    [patients],
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return patients.filter(
      (p) =>
        (!needle || p.name.toLowerCase().includes(needle) || p.health_id.toLowerCase().includes(needle)) &&
        (geneticFilter === "all" || p.genetic_status === geneticFilter),
    );
  }, [patients, q, geneticFilter]);

  return (
    <div className="space-y-6 animate-rise">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="patients-list-title">
            Patients
          </h1>
          <p className="mt-1 text-sm text-muted-ink" data-testid="patients-list-desc">
            {isPending ? "Loading…" : `${patients.length} registered patient${patients.length !== 1 ? "s" : ""}`}
          </p>
        </div>
        <button onClick={() => setAddOpen(true)} data-testid="add-patient-btn"
          className="inline-flex items-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy/90">
          <UserPlus className="size-4" />Add Patient
        </button>
      </div>
      <AddPatientDialog open={addOpen} onOpenChange={setAddOpen} />

      <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6">
        {/* Filters */}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name or health ID…"
              data-testid="patients-search-input"
              className="h-10 w-full rounded-lg border border-soft-border bg-page pl-9 pr-3 text-sm text-navy placeholder:text-[#9FB3C8] focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
            />
          </div>

          {/* Genetic filter chips */}
          {geneticValues.length > 1 && (
            <div className="flex flex-wrap gap-1.5" data-testid="genetic-filter">
              {["all", ...geneticValues].map((v) => (
                <button
                  key={v}
                  onClick={() => setGeneticFilter(v)}
                  data-testid={`genetic-filter-${v.toLowerCase().replace(/\s+/g, "-")}`}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                    geneticFilter === v
                      ? "border-navy bg-navy text-white"
                      : "border-soft-border text-muted-ink hover:text-navy",
                  )}
                >
                  {v === "all" ? "All" : v}
                </button>
              ))}
            </div>
          )}

          <span className="ml-auto text-xs text-muted-ink" data-testid="patients-row-count">
            {filtered.length} of {patients.length}
          </span>
        </div>

        {/* Table */}
        {isPending ? (
          <SkeletonRows rows={6} />
        ) : isError ? (
          <ErrorState onRetry={refetch} />
        ) : filtered.length === 0 ? (
          <EmptyState
            message={patients.length === 0 ? "No patients registered yet." : "No patients match your search."}
            testId="patients-empty"
          />
        ) : (
          <Table data-testid="patients-table">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-ink">Patient</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-ink">Health ID</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-ink">Age / Sex</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-ink">Last active</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-ink">Genetics</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p, i) => (
                <TableRow
                  key={p.patient_id}
                  data-testid={`patient-row-${i}`}
                  className="cursor-pointer transition-colors hover:bg-page/70"
                  onClick={() => navigate(`/doctor/patients/${p.patient_id}`)}
                >
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-navy/10">
                        <UserCircle2 className="size-4 text-navy/60" />
                      </div>
                      <span className="font-medium text-navy" data-testid={`patient-name-${i}`}>{p.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-ink">{p.health_id}</TableCell>
                  <TableCell className="text-sm text-navy">
                    {p.age > 0 ? p.age : "—"} · {p.sex === "F" ? "F" : "M"}
                  </TableCell>
                  <TableCell className="text-sm text-muted-ink">{p.last_visit}</TableCell>
                  <TableCell>
                    <Badge
                      className={cn(
                        "border text-xs",
                        GENETIC_COLOR[p.genetic_status] ?? "bg-gray-100 text-gray-500 border-gray-200",
                      )}
                    >
                      <Dna className="mr-1 size-3" />
                      {p.genetic_status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <button
                      onClick={(e) => { e.stopPropagation(); navigate(`/doctor/patients/${p.patient_id}`); }}
                      data-testid={`view-profile-btn-${i}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-soft-border px-3 py-1.5 text-xs font-semibold text-navy transition hover:border-teal hover:text-teal"
                    >
                      View Profile <ChevronRight className="size-3" />
                    </button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
