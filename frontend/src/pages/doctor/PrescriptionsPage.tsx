import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, ChevronRight, FileText, X, Calendar } from "lucide-react";
import { toast } from "sonner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SkeletonRows, EmptyState, ErrorState } from "@/components/qhs/DashBits";
import { apiGet, apiPost, apiPatch } from "@/lib/api";
import { cn } from "@/lib/utils";

interface PatientListRow { patient_id: string; name: string; health_id: string; }
interface PrescriptionOut {
  id: string; rx_number: string; patient_id: string; patient_name: string;
  doctor_name: string; medication_name: string; dosage: string | null;
  instructions: string | null; start_date: string | null; end_date: string | null;
  refills_allowed: number; refills_remaining: number;
  status: "active" | "completed" | "cancelled"; notes: string | null; created_at: string;
}

const STATUS_COLOR: Record<string, string> = {
  active:    "bg-teal/10 text-teal border-teal/20",
  completed: "bg-blue-100 text-blue-700 border-blue-200",
  cancelled: "bg-gray-100 text-gray-500 border-gray-200",
};

function NewRxModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { data: patients = [] } = useQuery({
    queryKey: ["clinical", "patients"],
    queryFn: () => apiGet<PatientListRow[]>("/clinical/patients"),
  });
  const [form, setForm] = useState({
    patient_id: "", medication_name: "", dosage: "", instructions: "",
    start_date: new Date().toISOString().slice(0, 10),
    end_date: "", refills_allowed: 0, notes: "",
  });
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!form.patient_id || !form.medication_name.trim()) {
      toast.error("Patient and medication name are required"); return;
    }
    setSaving(true);
    try {
      await apiPost(`/prescriptions/patients/${form.patient_id}`, {
        medication_name: form.medication_name, dosage: form.dosage || null,
        instructions: form.instructions || null,
        start_date: form.start_date || null, end_date: form.end_date || null,
        refills_allowed: form.refills_allowed, notes: form.notes || null,
      });
      toast.success("Prescription created");
      onSaved(); onClose();
    } catch { toast.error("Failed to create prescription"); }
    finally { setSaving(false); }
  }

  const F = (label: string, key: keyof typeof form, type = "text", extra?: React.ReactNode) => (
    <div>
      <label className="mb-1 block text-xs font-semibold text-muted-ink">{label}</label>
      {extra ?? (
        <Input type={type} value={form[key] as string}
          onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
          className="text-sm" />
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" data-testid="new-rx-modal">
      <div className="w-full max-w-lg rounded-2xl border border-soft-border bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-heading text-lg font-bold text-navy">New Prescription</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-page"><X className="size-4" /></button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-ink">Patient *</label>
            <Select value={form.patient_id} onValueChange={(v) => setForm((f) => ({ ...f, patient_id: v }))}>
              <SelectTrigger className="text-sm" data-testid="rx-patient-select">
                <SelectValue placeholder="Select patient…" />
              </SelectTrigger>
              <SelectContent>
                {patients.map((p) => (
                  <SelectItem key={p.patient_id} value={p.patient_id}>{p.name} ({p.health_id})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {F("Medication Name *", "medication_name")}
          <div className="grid grid-cols-2 gap-3">
            {F("Dosage", "dosage")}
            {F("Start Date", "start_date", "date")}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {F("End Date", "end_date", "date")}
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted-ink">Refills Allowed</label>
              <Input type="number" min={0} max={12} value={form.refills_allowed}
                onChange={(e) => setForm((f) => ({ ...f, refills_allowed: parseInt(e.target.value) || 0 }))}
                className="text-sm" />
            </div>
          </div>
          {F("Instructions", "instructions")}
          {F("Notes", "notes")}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-soft-border px-4 py-2 text-sm font-medium text-navy hover:bg-page">Cancel</button>
          <button onClick={submit} disabled={saving} data-testid="rx-save-btn"
            className="rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50">
            {saving ? "Saving…" : "Create Prescription"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PrescriptionsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");
  const [showModal, setShowModal] = useState(false);

  const { data: prescriptions = [], isPending, isError, refetch } = useQuery({
    queryKey: ["prescriptions", statusFilter],
    queryFn: () => apiGet<PrescriptionOut[]>(`/prescriptions${statusFilter !== "all" ? `?status=${statusFilter}` : ""}`),
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiPatch(`/prescriptions/${id}`, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["prescriptions"] }); toast.success("Updated"); },
    onError: () => toast.error("Update failed"),
  });

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return prescriptions.filter((rx) =>
      !n || rx.patient_name.toLowerCase().includes(n) ||
      rx.medication_name.toLowerCase().includes(n) ||
      rx.rx_number.toLowerCase().includes(n)
    );
  }, [prescriptions, q]);

  return (
    <div className="space-y-6 animate-rise">
      {showModal && <NewRxModal onClose={() => setShowModal(false)} onSaved={() => qc.invalidateQueries({ queryKey: ["prescriptions"] })} />}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="prescriptions-title">Prescriptions</h1>
          <p className="mt-1 text-sm text-muted-ink">{isPending ? "Loading…" : `${filtered.length} prescription(s)`}</p>
        </div>
        <button onClick={() => setShowModal(true)} data-testid="new-rx-btn"
          className="inline-flex items-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy/90">
          <Plus className="size-4" /> New Prescription
        </button>
      </div>

      <div className="rounded-2xl border border-soft-border bg-white p-4 shadow-sm sm:p-6">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9FB3C8]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patient, medication, Rx#…"
              data-testid="rx-search"
              className="h-10 w-full rounded-lg border border-soft-border bg-page pl-9 pr-3 text-sm text-navy placeholder:text-[#9FB3C8] focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-10 w-36 text-sm" data-testid="rx-status-filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isPending ? <SkeletonRows rows={5} /> :
         isError ? <ErrorState onRetry={refetch} /> :
         filtered.length === 0 ? (
           <EmptyState message={prescriptions.length === 0 ? "No prescriptions yet. Click 'New Prescription' to create one." : "No prescriptions match your filters."} testId="rx-empty" />
         ) : (
          <Table data-testid="rx-table">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {["Rx #", "Patient", "Medication", "Dosage", "Doctor", "Start Date", "Status", "Actions"].map((h) => (
                  <TableHead key={h} className="text-xs font-semibold uppercase tracking-wider text-muted-ink">{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((rx, i) => (
                <TableRow key={rx.id} data-testid={`rx-row-${i}`} className="hover:bg-page/50">
                  <TableCell className="font-mono text-xs text-muted-ink">{rx.rx_number}</TableCell>
                  <TableCell>
                    <button onClick={() => navigate(`/doctor/patients/${rx.patient_id}`)}
                      className="font-medium text-navy hover:text-teal flex items-center gap-1 text-sm"
                      data-testid={`rx-patient-link-${i}`}>
                      {rx.patient_name} <ChevronRight className="size-3 opacity-50" />
                    </button>
                  </TableCell>
                  <TableCell className="font-medium text-navy text-sm">{rx.medication_name}</TableCell>
                  <TableCell className="text-sm text-muted-ink">{rx.dosage ?? "—"}</TableCell>
                  <TableCell className="text-sm text-muted-ink">{rx.doctor_name}</TableCell>
                  <TableCell className="text-sm text-muted-ink">
                    <span className="inline-flex items-center gap-1"><Calendar className="size-3" />{rx.start_date ?? "—"}</span>
                  </TableCell>
                  <TableCell>
                    <Badge className={cn("border text-xs capitalize", STATUS_COLOR[rx.status] ?? "")}>{rx.status}</Badge>
                  </TableCell>
                  <TableCell>
                    {rx.status === "active" && (
                      <div className="flex gap-1.5">
                        <button onClick={() => updateStatus.mutate({ id: rx.id, status: "completed" })}
                          data-testid={`rx-complete-${i}`}
                          className="rounded px-2 py-1 text-xs font-medium border border-blue-200 text-blue-700 hover:bg-blue-50">
                          Complete
                        </button>
                        <button onClick={() => updateStatus.mutate({ id: rx.id, status: "cancelled" })}
                          data-testid={`rx-cancel-${i}`}
                          className="rounded px-2 py-1 text-xs font-medium border border-red-200 text-red-600 hover:bg-red-50">
                          Cancel
                        </button>
                      </div>
                    )}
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
