import { createContext, useContext } from "react";
import type { SampleState } from "./sampleReducer";
import { SAMPLE_PATIENTS, type PrescriptionDraft } from "./clinicalSamples";

interface SamplesContext extends SampleState {
  synthetic: boolean;
  setSynthetic: (value: boolean) => void;
  resetSamples: () => void;
  addPrescription: (draft: PrescriptionDraft) => void;
  updatePrescription: (id: string, status: "completed" | "cancelled") => void;
  reviewAlert: (id: string, action: "review" | "dismiss", notes: string) => void;
  patients: typeof SAMPLE_PATIENTS;
}
export const ClinicalSamplesContext = createContext<SamplesContext | null>(null);

export function useClinicalSamples() {
  const value = useContext(ClinicalSamplesContext);
  if (!value) throw new Error("ClinicalSamplesProvider is required");
  return value;
}