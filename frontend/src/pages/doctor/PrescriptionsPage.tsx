import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, ChevronRight, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SkeletonRows, EmptyState, ErrorState } from "@/components/qhs/DashBits";
import { apiGet, apiPatch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { NewPrescriptionModal } from "./NewPrescriptionModal";
import { useClinicalSamples } from "./samples/useClinicalSamples";
import { SampleSourceControls } from "./samples/SampleSourceControls";
import { matchesSamplePair, type PrescriptionOut } from "./samples/clinicalSamples";

const STATUS_COLOR: Record<string, string> = {
  active: "bg-teal/10 text-teal border-teal/20", completed: "bg-blue-100 text-blue-700 border-blue-200", cancelled: "bg-gray-100 text-gray-500 border-gray-200",
};

export default function PrescriptionsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { synthetic, setSynthetic, prescriptions: samples, alerts, updatePrescription, resetSamples } = useClinicalSamples();
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");
  const [showModal, setShowModal] = useState(false);
  const { data: livePrescriptions = [], isPending, isError, refetch } = useQuery({
    queryKey: ["prescriptions", statusFilter], enabled: !synthetic,
    queryFn: () => apiGet<PrescriptionOut[]>(`/prescriptions${statusFilter !== "all" ? `?status=${statusFilter}` : ""}`),
  });
  const prescriptions = synthetic ? samples : livePrescriptions;
  function invalidateRealData() {
    for (const key of ["prescriptions", "clinical-alerts", "pgx-queue"]) qc.invalidateQueries({ queryKey: [key] });
  }
  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => {
      if (id.startsWith("sample-")) throw new Error("Synthetic records cannot be submitted");
      return apiPatch(`/prescriptions/${id}`, { status });
    },
    onSuccess: () => { invalidateRealData(); toast.success("Updated"); }, onError: () => toast.error("Update failed"),
  });
  function changeStatus(id: string, status: "completed" | "cancelled") {
    if (synthetic) {
      updatePrescription(id, status);
      toast.success(`Sample prescription ${status}. Connected alerts updated; no real records changed.`);
    } else updateStatus.mutate({ id, status });
  }
  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return prescriptions.filter((rx) => (statusFilter === "all" || rx.status === statusFilter) &&
      (!n || [rx.patient_name, rx.medication_name, rx.rx_number].some((v) => v.toLowerCase().includes(n))));
  }, [prescriptions, q, statusFilter]);
  function clearControls() { setQ(""); setStatusFilter("active"); setShowModal(false); }

  return <div className="min-w-0 max-w-full space-y-6 animate-rise">
    {showModal && <NewPrescriptionModal onClose={() => setShowModal(false)} onSaved={() => {
      setQ(""); setStatusFilter("active"); if (!synthetic) invalidateRealData();
    }} />}
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="font-heading text-2xl font-bold text-navy sm:text-3xl" data-testid="prescriptions-title">Prescriptions</h1>
        <p className="mt-1 text-sm text-muted-ink" data-testid="rx-result-count" aria-live="polite">{!synthetic && isPending ? "Loading…" : `${filtered.length} ${synthetic ? "synthetic " : ""}prescription(s)`}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {synthetic && <button onClick={() => { resetSamples(); clearControls(); toast.success("All connected examples reset. Real records unchanged."); }} data-testid="rx-reset-examples" className="inline-flex items-center gap-2 rounded-lg border border-soft-border bg-white px-4 py-2 text-sm font-semibold text-navy hover:border-teal"><RefreshCw className="size-4" />Reset all examples</button>}
        <button onClick={() => setShowModal(true)} data-testid="new-rx-btn" className="inline-flex items-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy/90"><Plus className="size-4" />{synthetic ? "New sample prescription" : "New Prescription"}</button>
      </div>
    </div>
    <SampleSourceControls prefix="rx" synthetic={synthetic} disabled={updateStatus.isPending} onChange={(value) => { setSynthetic(value); clearControls(); }} />
    <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 basis-full flex-1 sm:basis-auto sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patient, medication, Rx#…" aria-label="Search prescriptions" data-testid="rx-search" className="h-10 w-full rounded-lg border border-soft-border bg-page pl-9 pr-3 text-sm text-navy focus:border-teal focus:outline-none" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-10 w-36 text-sm" data-testid="rx-status-filter" aria-label="Prescription status"><SelectValue /></SelectTrigger>
          <SelectContent data-testid="rx-status-options">{["all", "active", "completed", "cancelled"].map((s) => <SelectItem key={s} data-testid={`rx-filter-${s}`} value={s}>{s === "all" ? "All statuses" : s[0].toUpperCase() + s.slice(1)}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {!synthetic && isPending ? <div data-testid="rx-loading"><SkeletonRows rows={5} /></div> : !synthetic && isError ? <div data-testid="rx-error"><ErrorState onRetry={refetch} /></div> : filtered.length === 0 ?
        <EmptyState message="No prescriptions match your filters." testId="rx-empty" /> : <Table data-testid="rx-table" aria-label={synthetic ? "Synthetic prescriptions" : "Patient prescriptions"}>
          <TableHeader><TableRow className="hover:bg-transparent">{["Rx #", "Patient", "Medication", "Dosage", "Doctor", "Start Date", "Status", "Actions"].map((h) => <TableHead key={h} className="text-xs font-semibold uppercase text-muted-ink">{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{filtered.map((rx, i) => <TableRow key={rx.id} data-testid={`rx-row-${i}`} className="hover:bg-page/50">
            <TableCell data-testid={`rx-number-${rx.id}`} className="font-mono text-xs text-muted-ink">{rx.rx_number}</TableCell>
            <TableCell>{synthetic ? <span data-testid={`rx-sample-patient-${rx.id}`} className="font-medium text-navy text-sm">{rx.patient_name}</span> :
              <button onClick={() => navigate(`/doctor/patients/${rx.patient_id}`)} className="font-medium text-navy hover:text-teal flex items-center gap-1 text-sm" data-testid={`rx-patient-link-${i}`}>{rx.patient_name}<ChevronRight className="size-3 opacity-50" /></button>}</TableCell>
            <TableCell className="whitespace-normal min-w-36 max-w-56">
              <span data-testid={`rx-medication-${rx.id}`} className="font-medium text-navy text-sm">{rx.medication_name}</span>
              {synthetic && !alerts.some((a) => matchesSamplePair(rx, a)) && <p data-testid={`rx-unscreened-${rx.id}`} className="mt-1 text-xs text-amber-800">Not assessed — no matching sample rule.</p>}
            </TableCell>
            <TableCell data-testid={`rx-dosage-${rx.id}`} className="text-sm text-muted-ink">{rx.dosage || "—"}</TableCell>
            <TableCell data-testid={`rx-doctor-${rx.id}`} className="text-sm text-muted-ink">{rx.doctor_name}</TableCell>
            <TableCell data-testid={`rx-start-${rx.id}`} className="text-sm text-muted-ink">{rx.start_date || "—"}</TableCell>
            <TableCell><Badge data-testid={`rx-status-${rx.id}`} className={cn("border text-xs capitalize", STATUS_COLOR[rx.status])}>{rx.status}</Badge></TableCell>
            <TableCell>{rx.status === "active" && <div className="flex gap-1.5">
              <button disabled={updateStatus.isPending} onClick={() => changeStatus(rx.id, "completed")} data-testid={`rx-complete-${i}`} className="rounded px-2 py-1 text-xs font-medium border border-blue-200 text-blue-700 hover:bg-blue-50 disabled:opacity-50">Complete</button>
              <button disabled={updateStatus.isPending} onClick={() => changeStatus(rx.id, "cancelled")} data-testid={`rx-cancel-${i}`} className="rounded px-2 py-1 text-xs font-medium border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50">Cancel</button>
            </div>}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
    </div>
  </div>;
}