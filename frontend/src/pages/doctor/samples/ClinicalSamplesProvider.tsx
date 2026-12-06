import { useReducer, useState, type ReactNode } from "react";
import { createSampleState, sampleReducer } from "./sampleReducer";
import { SAMPLE_PATIENTS } from "./clinicalSamples";
import { ClinicalSamplesContext } from "./useClinicalSamples";

// Doctor-workspace memory only; never persists data or calls clinical APIs.
export const ClinicalSamplesProvider = ({ children }: { children: ReactNode }) => {
  const [state, dispatch] = useReducer(sampleReducer, undefined, createSampleState);
  const [synthetic, setSynthetic] = useState(true);
  return <ClinicalSamplesContext.Provider value={{
    ...state, synthetic, setSynthetic, patients: SAMPLE_PATIENTS,
    resetSamples: () => dispatch({ type: "reset" }),
    addPrescription: (draft) => dispatch({ type: "add", draft, now: new Date().toISOString() }),
    updatePrescription: (id, status) => dispatch({ type: "status", id, status }),
    reviewAlert: (id, action, notes) => dispatch({ type: "review", id, action, notes, now: new Date().toISOString() }),
  }}>{children}</ClinicalSamplesContext.Provider>;
};