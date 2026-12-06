import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet, apiPost } from "@/lib/api";
import { useClinicalSamples } from "./samples/useClinicalSamples";
import type { PrescriptionDraft, SamplePatient } from "./samples/clinicalSamples";

export const NewPrescriptionModal = ({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) => {
  const { synthetic, patients: samplePatients, addPrescription } = useClinicalSamples();
  const { data: realPatients = [], isPending, isError, refetch } = useQuery({
    queryKey: ["clinical", "patients"], queryFn: () => apiGet<SamplePatient[]>("/clinical/patients"), enabled: !synthetic,
  });
  const patients = synthetic ? samplePatients : realPatients;
  const [form, setForm] = useState<PrescriptionDraft>({
    patient_id: "", medication_name: "", dosage: "", instructions: "",
    start_date: new Date().toISOString().slice(0, 10), end_date: "", refills_allowed: 0, notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!patients.some((p) => p.patient_id === form.patient_id) || !form.medication_name.trim()) {
      setError("Select a patient and enter a medication name."); return;
    }
    if (form.end_date && form.start_date && form.end_date < form.start_date) {
      setError("End date cannot be before start date."); return;
    }
    if (!Number.isInteger(form.refills_allowed) || form.refills_allowed < 0 || form.refills_allowed > 12) {
      setError("Refills must be a whole number from 0 to 12."); return;
    }
    setError("");
    if (synthetic) {
      addPrescription({ ...form, medication_name: form.medication_name.trim() });
      toast.success("Sample prescription added. Connected examples updated; no real records changed.");
      onSaved(); onClose(); return;
    }
    if (form.patient_id.startsWith("sample-")) { setError("Synthetic patients cannot be saved as real records."); return; }
    setSaving(true);
    try {
      const { patient_id, ...body } = form;
      await apiPost(`/prescriptions/patients/${patient_id}`, {
        ...body, medication_name: form.medication_name.trim(), dosage: form.dosage || null,
        instructions: form.instructions || null, start_date: form.start_date || null,
        end_date: form.end_date || null, notes: form.notes || null,
      });
      toast.success("Prescription created"); onSaved(); onClose();
    } catch { setError("Failed to create prescription. Please try again."); }
    finally { setSaving(false); }
  }
  const field = (label: string, key: keyof PrescriptionDraft, type = "text") => <div>
    <label htmlFor={`rx-input-${key}`} className="mb-1 block text-xs font-semibold text-muted-ink">{label}</label>
    <Input id={`rx-input-${key}`} data-testid={`rx-input-${key.replaceAll("_", "-")}`} type={type}
      value={form[key]} disabled={saving} maxLength={key === "medication_name" ? 200 : 2000}
      min={type === "number" ? 0 : undefined} max={type === "number" ? 12 : undefined} step={type === "number" ? 1 : undefined}
      onChange={(e) => setForm((f) => ({ ...f, [key]: type === "number" ? Number(e.target.value) : e.target.value }))} className="w-full min-w-0 text-sm" />
  </div>;
  return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <DialogContent showCloseButton={false} data-testid="new-rx-modal" className="max-h-[90dvh] overflow-y-auto rounded-2xl p-6 sm:max-w-lg">
      <div className="flex items-center justify-between gap-3">
        <DialogTitle data-testid="new-rx-title" className="font-heading text-lg font-bold text-navy">{synthetic ? "New Sample Prescription" : "New Prescription"}</DialogTitle>
        <button onClick={onClose} disabled={saving} aria-label="Close prescription form" data-testid="rx-modal-close" className="rounded-lg p-1.5 hover:bg-page"><X className="size-4" /></button>
      </div>
      <DialogDescription data-testid="rx-form-notice" className="text-xs text-muted-ink">
        {synthetic ? "Fictional records only. Only existing sample patient–drug pairs are screened; other entries are not assessed. No treatment or dosing advice." : "Patient prescription record."}
      </DialogDescription>
      <form onSubmit={submit} className="space-y-3" data-testid="rx-create-form">
        {error && <p role="alert" data-testid="rx-form-error" className="text-sm text-red-700">{error}</p>}
        {!synthetic && isError && <div role="alert" data-testid="rx-patients-error" className="text-sm text-red-700">Patients could not be loaded. <button type="button" onClick={() => refetch()} data-testid="rx-patients-retry" className="underline">Retry</button></div>}
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted-ink" id="rx-patient-label">Patient *</label>
          <Select value={form.patient_id} onValueChange={(v) => setForm((f) => ({ ...f, patient_id: v }))} disabled={saving}>
            <SelectTrigger className="w-full min-w-0 text-sm" data-testid="rx-patient-select" aria-labelledby="rx-patient-label"><SelectValue placeholder={!synthetic && isPending ? "Loading patients…" : "Select patient…"} /></SelectTrigger>
            <SelectContent data-testid="rx-patient-options">{patients.map((p) => <SelectItem data-testid={`rx-patient-option-${p.patient_id}`} key={p.patient_id} value={p.patient_id}>{p.name} ({p.health_id})</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {field("Medication Name *", "medication_name")}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{field("Dosage", "dosage")}{field("Start Date", "start_date", "date")}</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{field("End Date", "end_date", "date")}{field("Refills Allowed", "refills_allowed", "number")}</div>
        {field("Instructions", "instructions")}{field("Notes", "notes")}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} disabled={saving} data-testid="rx-modal-cancel" className="rounded-lg border border-soft-border px-4 py-2 text-sm font-medium text-navy hover:bg-page">Cancel</button>
          <button type="submit" disabled={saving || (!synthetic && (isPending || isError))} data-testid="rx-save-btn" className="rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50">
            {saving ? "Saving…" : synthetic ? "Create sample" : "Create Prescription"}
          </button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
};