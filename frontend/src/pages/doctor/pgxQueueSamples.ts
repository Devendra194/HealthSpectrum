export interface PgxQueueAlert {
  id: string; patient_id: string; patient_name: string; patient_health_id: string;
  alert_type: string; severity: string; title: string; detail: string;
  medication: string | null; gene: string | null; allergen: string | null;
  high_risk_marker: string | null; source: string | null;
  status: string; review_notes: string | null;
  reviewed_by_name: string | null; reviewed_at: string | null; created_at: string;
}

// Fictional, UI-only cases based on existing backend/scripts/seed_pgx.py rules.
// These identifiers must never be sent to patient, prescription, or alert APIs.
const CASES = [
  { rule: 1, gene: "CYP2C19", medication: "Clopidogrel", marker: "*2/*2", severity: "critical",
    detail: "Reduced prodrug activation; potential loss of antiplatelet effect. Clinician review required." },
  { rule: 4, gene: "SLCO1B1", medication: "Simvastatin", marker: "521T>C (*5/*5)", severity: "critical",
    detail: "Reduced hepatic uptake; increased statin exposure and muscle toxicity risk. Clinician review required." },
  { rule: 6, gene: "CYP2D6", medication: "Codeine", marker: "*1/*1xN (Ultrarapid)", severity: "critical",
    detail: "Ultrarapid morphine conversion; respiratory toxicity risk. Clinician review required." },
  { rule: 61, gene: "HLA-B", medication: "Abacavir", marker: "*57:01 Positive", severity: "critical",
    detail: "Marker associated with abacavir hypersensitivity. Clinician review required." },
  { rule: 25, gene: "CYP2C19", medication: "Citalopram", marker: "*2/*2 (Poor)", severity: "warning",
    detail: "Increased exposure and QT prolongation risk. Review the existing gene–drug guidance." },
  { rule: 67, gene: "CYP2C9", medication: "Phenytoin", marker: "*3/*3 (Poor)", severity: "warning",
    detail: "Reduced clearance; increased exposure and neurological toxicity risk. Clinician review required." },
  { rule: 5, gene: "SLCO1B1", medication: "Atorvastatin", marker: "521T>C (*5 heterozygous)", severity: "warning",
    detail: "Increased systemic exposure and muscle toxicity risk. Review the existing gene–drug guidance." },
  { rule: 20, gene: "CYP2D6", medication: "Carvedilol", marker: "*4/*4 (Poor)", severity: "info",
    detail: "Increased exposure; blood pressure and heart-rate monitoring flagged by the existing rule." },
];

export function createPgxSamples(): PgxQueueAlert[] {
  return CASES.map((sample, index) => {
    const number = String(index + 1).padStart(2, "0");
    return {
      id: `sample-pgx-${number}`, patient_id: `sample-patient-${number}`,
      patient_name: `Sample Patient ${number}`, patient_health_id: `SYNTHETIC-${number}`,
      alert_type: "pgx_gene_drug", severity: sample.severity,
      title: `${sample.gene} × ${sample.medication}`, detail: sample.detail,
      medication: sample.medication, gene: sample.gene, allergen: null,
      high_risk_marker: sample.marker,
      source: `QHS existing rule #${sample.rule} · CPIC/PharmGKB matrix`,
      status: "active", review_notes: null, reviewed_by_name: null,
      reviewed_at: null, created_at: new Date().toISOString(),
    };
  });
}