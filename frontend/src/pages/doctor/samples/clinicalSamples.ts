import { createPgxSamples, type PgxQueueAlert } from "../pgxQueueSamples";

export interface SamplePatient { patient_id: string; name: string; health_id: string }
export interface PrescriptionOut {
  id: string; rx_number: string; patient_id: string; patient_name: string;
  doctor_name: string; medication_name: string; dosage: string | null;
  instructions: string | null; start_date: string | null; end_date: string | null;
  refills_allowed: number; refills_remaining: number;
  status: "active" | "completed" | "cancelled"; notes: string | null; created_at: string;
}
export interface PrescriptionDraft {
  patient_id: string; medication_name: string; dosage: string; instructions: string;
  start_date: string; end_date: string; refills_allowed: number; notes: string;
}

// These templates demonstrate only the documented fictional patient/drug pairs.
// Never infer additional risks or send sample identifiers to clinical APIs.
export function createAlertTemplates(): PgxQueueAlert[] {
  const pgx = createPgxSamples();
  const allergies = [
    { patient: pgx[0], medication: "Amoxicillin", severity: "critical", reaction: "severe rash" },
    { patient: pgx[4], medication: "Ibuprofen", severity: "warning", reaction: "hives" },
  ].map(({ patient, medication, severity, reaction }, i) => ({
    ...patient, id: `sample-allergy-${i + 1}`, alert_type: "allergy_drug", severity,
    title: `Allergy conflict: ${medication}`, medication, allergen: medication,
    gene: null, high_risk_marker: null,
    detail: `Fictional allergy record: ${medication}, reaction: ${reaction}. Exact medication match in the sample prescription. Clinician review required.`,
    source: "Synthetic allergy record · existing exact medication-match rule",
  }));
  return [...pgx, ...allergies];
}

export const SAMPLE_PATIENTS: SamplePatient[] = createPgxSamples().map((a) => ({
  patient_id: a.patient_id, name: a.patient_name, health_id: a.patient_health_id,
}));

export function createSamplePrescriptions(): PrescriptionOut[] {
  const templates = createAlertTemplates();
  return [...templates, templates[0], templates[4]].map((a, i) => ({
    id: `sample-rx-${i + 1}`, rx_number: `SAMPLE-RX-${String(i + 1).padStart(4, "0")}`,
    patient_id: a.patient_id, patient_name: a.patient_name, doctor_name: "Sample clinician",
    medication_name: a.medication!, dosage: "Not specified (sample)",
    instructions: "Fictional example — not a prescription for use.",
    start_date: new Date().toISOString().slice(0, 10), end_date: null,
    refills_allowed: 0, refills_remaining: 0,
    status: i === 10 ? "completed" : i === 11 ? "cancelled" : "active",
    notes: "Synthetic record", created_at: new Date().toISOString(),
  }));
}

export const matchesSamplePair = (rx: PrescriptionOut, alert: PgxQueueAlert) =>
  rx.patient_id === alert.patient_id &&
  rx.medication_name.trim().toLowerCase() === alert.medication?.trim().toLowerCase();