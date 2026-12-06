import { createAlertTemplates, createSamplePrescriptions, matchesSamplePair, SAMPLE_PATIENTS } from "./clinicalSamples";
import type { PrescriptionDraft, PrescriptionOut } from "./clinicalSamples";
import type { PgxQueueAlert } from "../pgxQueueSamples";

export interface SampleState { prescriptions: PrescriptionOut[]; alerts: PgxQueueAlert[]; version: number }
type Action =
  | { type: "reset" }
  | { type: "add"; draft: PrescriptionDraft; now: string }
  | { type: "status"; id: string; status: "completed" | "cancelled" }
  | { type: "review"; id: string; action: "review" | "dismiss"; notes: string; now: string };

export const createSampleState = (): SampleState => ({
  prescriptions: createSamplePrescriptions(), alerts: createAlertTemplates(), version: 0,
});

function syncSamples(alerts: PgxQueueAlert[], prescriptions: PrescriptionOut[]) {
  return alerts.map((alert) => {
    const active = prescriptions.some((rx) => rx.status === "active" && matchesSamplePair(rx, alert));
    if (!active) return { ...alert, status: "resolved" };
    if (alert.status === "resolved") return { ...alert, status: "active", review_notes: null, reviewed_at: null, reviewed_by_name: null };
    return alert;
  });
}

export function sampleReducer(state: SampleState, action: Action): SampleState {
  if (action.type === "reset") return { ...createSampleState(), version: state.version + 1 };
  if (action.type === "review") return {
    ...state, alerts: state.alerts.map((alert) => alert.id === action.id && alert.status === "active" ? {
      ...alert, status: action.action === "review" ? "reviewed" : "dismissed",
      review_notes: action.notes.trim() || null, reviewed_by_name: "Sample clinician", reviewed_at: action.now,
    } : alert),
  };
  let prescriptions = state.prescriptions;
  if (action.type === "status") {
    prescriptions = prescriptions.map((rx) => rx.id === action.id && rx.status === "active" ? { ...rx, status: action.status } : rx);
  }
  if (action.type === "add") {
    const patient = SAMPLE_PATIENTS.find((p) => p.patient_id === action.draft.patient_id);
    if (!patient || !action.draft.medication_name.trim()) return state;
    const number = state.prescriptions.length + 1;
    prescriptions = [{
      ...action.draft, id: `sample-rx-${number}`, rx_number: `SAMPLE-RX-${String(number).padStart(4, "0")}`,
      patient_name: patient.name, medication_name: action.draft.medication_name.trim(),
      doctor_name: "Sample clinician", status: "active", refills_remaining: action.draft.refills_allowed,
      start_date: action.draft.start_date || null, end_date: action.draft.end_date || null,
      created_at: action.now,
    }, ...prescriptions];
  }
  return { ...state, prescriptions, alerts: syncSamples(state.alerts, prescriptions) };
}