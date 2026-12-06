import { useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Dna, Pill, TriangleAlert, ShieldCheck, Upload, Plus, Trash2, AlertTriangle, CheckCircle2, Info, Ban, ChevronRight, FileDown, FileText, Calendar, X } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet, apiPost, apiPatch } from "@/lib/api";
import { cn } from "@/lib/utils";

// ── types ───────────────────────────────────────────────────────────────────

interface GeneticMarker { id: string; gene: string; variant: string; phenotype: string | null; notes: string | null; }
interface Allergy { id: string; allergen: string; severity: string; reaction: string | null; }
interface Medication { id: string; medication_name: string; dosage: string | null; status: string; notes: string | null; }
interface PatientProfile {
  patient_id: string; health_id: string; name: string; age: number; sex: "F" | "M";
  email: string | null; phone: string | null; blood_group: string | null; date_of_birth: string | null;
  city: string | null; state: string | null; conditions: string[]; genetic_status: string; risk_status: string;
  is_demo: boolean; genetic_markers: GeneticMarker[]; allergies: Allergy[]; medications: Medication[];
}
interface OcrResult { markers: { gene: string; variant: string; phenotype: string | null; source_text: string | null }[]; raw_text_preview: string; parse_warnings: string[]; }

interface PrescriptionOut {
  id: string; rx_number: string; medication_name: string; dosage: string | null;
  instructions: string | null; start_date: string | null; end_date: string | null;
  refills_allowed: number; refills_remaining: number;
  status: "active" | "completed" | "cancelled"; notes: string | null; created_at: string; doctor_name: string;
}

interface CompatibilityAlert {  medication: string; gene: string; variant_in_patient: string | null; high_risk_marker: string;
  alert_action: string; clinical_impact: string; risk_level: string; source: string;
  matched: boolean; insufficient_data: boolean;
}
interface AllergyAlert {
  medication: string; allergen: string; severity: string; reaction: string | null;
}
interface CompatibilityResult {
  alerts: CompatibilityAlert[]; allergy_alerts: AllergyAlert[]; no_data_medications: string[]; medications_checked: string[];
  disclaimer: string;
}

// ── risk helpers ─────────────────────────────────────────────────────────────

const RISK_COLOR: Record<string, string> = {
  contraindicated: "bg-red-100 text-red-800 border-red-200",
  high:            "bg-orange-100 text-orange-800 border-orange-200",
  moderate:        "bg-yellow-100 text-yellow-800 border-yellow-200",
  low:             "bg-blue-100 text-blue-800 border-blue-200",
  informational:   "bg-gray-100 text-gray-700 border-gray-200",
};
const RISK_ICON: Record<string, typeof Ban> = {
  contraindicated: Ban, high: AlertTriangle, moderate: TriangleAlert, low: Info, informational: Info,
};
const SEVERITY_COLOR: Record<string, string> = {
  life_threatening: "bg-red-100 text-red-800", severe: "bg-orange-100 text-orange-800",
  moderate: "bg-yellow-100 text-yellow-800", mild: "bg-blue-100 text-blue-700",
  unknown: "bg-gray-100 text-gray-600",
};

// ── sub-components ──────────────────────────────────────────────────────────

function DemoBanner() {
  return (
    <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800" data-testid="demo-banner">
      Synthetic demo patient — data is for demonstration only. Editing is disabled.
    </div>
  );
}

function SectionCard({ title, icon: Icon, children, action }: { title: string; icon: typeof Dna; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-soft-border bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon className="size-4 text-teal" />
          <h3 className="font-heading text-sm font-semibold text-navy">{title}</h3>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

// ── Overview tab ─────────────────────────────────────────────────────────────

function OverviewTab({ profile }: { profile: PatientProfile }) {
  const fields = [
    ["Health ID", profile.health_id],
    ["Age", profile.age > 0 ? `${profile.age} years` : "—"],
    ["Sex", profile.sex === "F" ? "Female" : "Male"],
    ["Date of Birth", profile.date_of_birth ?? "—"],
    ["Blood Group", profile.blood_group ?? "—"],
    ["City", profile.city ?? "—"],
    ["State", profile.state ?? "—"],
    ["Email", profile.email ?? "—"],
    ["Phone", profile.phone ?? "—"],
    ["Genetic Status", profile.genetic_status],
    ["Risk Status", profile.risk_status],
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map(([k, v]) => (
        <div key={k} className="rounded-xl border border-soft-border bg-page p-3">
          <p className="text-xs text-muted-ink">{k}</p>
          <p className="mt-0.5 font-medium text-navy">{v}</p>
        </div>
      ))}
      {profile.conditions.length > 0 && (
        <div className="rounded-xl border border-soft-border bg-page p-3 sm:col-span-2 lg:col-span-3">
          <p className="text-xs text-muted-ink">Conditions</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {profile.conditions.map((c) => (
              <Badge key={c} variant="outline" className="text-xs">{c}</Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Genetic Markers tab ───────────────────────────────────────────────────────

function GeneticsTab({ profile, refetch }: { profile: PatientProfile; refetch: () => void }) {
  const [markers, setMarkers] = useState<Omit<GeneticMarker, "id">[]>(
    profile.genetic_markers.map(({ gene, variant, phenotype, notes }) => ({ gene, variant, phenotype, notes }))
  );
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [ocrPending, setOcrPending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();

  const save = useMutation({
    mutationFn: () => apiPatch(`/clinical/patients/${profile.patient_id}/genetics`, { markers }),
    onSuccess: () => { toast.success("Genetic markers saved"); refetch(); qc.invalidateQueries({ queryKey: ["clinical", "patient", profile.patient_id] }); qc.invalidateQueries({ queryKey: ["pgx-queue"] }); qc.invalidateQueries({ queryKey: ["clinical-alerts"] }); },
    onError: () => toast.error("Save failed"),
  });

  async function handleOcr(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrPending(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiPost<OcrResult>("/clinical/ocr", fd);
      setOcrResult(res);
      toast.success(`OCR found ${res.markers.length} marker(s) — review and confirm below`);
    } catch {
      toast.error("OCR failed — check file format");
    } finally {
      setOcrPending(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function acceptOcr() {
    if (!ocrResult) return;
    const incoming = ocrResult.markers.map((m) => ({ gene: m.gene, variant: m.variant, phenotype: m.phenotype ?? null, notes: m.source_text ? `From report: ${m.source_text.slice(0, 80)}` : null }));
    setMarkers((prev) => {
      const existing = new Set(prev.map((p) => `${p.gene}|${p.variant}`));
      return [...prev, ...incoming.filter((m) => !existing.has(`${m.gene}|${m.variant}`))];
    });
    setOcrResult(null);
    toast.success("Markers added — save to confirm");
  }

  const readOnly = profile.is_demo;

  return (
    <div className="space-y-4">
      {!readOnly && (
        <SectionCard title="Scan Genetic Report" icon={Upload}>
          <p className="mb-3 text-xs text-muted-ink">Upload a lab PDF or image — OCR extracts gene/variant pairs for your review. You must save to persist changes.</p>
          <div className="flex flex-wrap gap-3">
            <label className={cn("inline-flex cursor-pointer items-center gap-2 rounded-lg border border-soft-border bg-white px-4 py-2 text-sm font-medium text-navy transition hover:border-teal hover:text-teal", ocrPending && "opacity-50 pointer-events-none")} data-testid="ocr-upload-label">
              <Upload className="size-4" />
              {ocrPending ? "Scanning…" : "Choose file"}
              <input ref={fileRef} type="file" accept=".pdf,image/*" className="sr-only" onChange={handleOcr} data-testid="ocr-file-input" />
            </label>
          </div>
          {ocrResult && (
            <div className="mt-4 rounded-xl border border-teal/30 bg-teal/5 p-4 space-y-3" data-testid="ocr-result">
              <p className="text-sm font-semibold text-navy">OCR found {ocrResult.markers.length} marker(s)</p>
              {ocrResult.markers.length > 0 && (
                <div className="space-y-1.5">
                  {ocrResult.markers.map((m, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm">
                      <CheckCircle2 className="size-3.5 shrink-0 text-teal" />
                      <span className="font-mono font-medium text-navy">{m.gene}</span>
                      <span className="text-muted-ink">{m.variant}</span>
                      {m.phenotype && <Badge variant="outline" className="text-xs">{m.phenotype}</Badge>}
                    </div>
                  ))}
                </div>
              )}
              {ocrResult.parse_warnings.map((w, i) => (
                <p key={i} className="text-xs text-amber-700">{w}</p>
              ))}
              <div className="flex gap-2 pt-1">
                <button onClick={acceptOcr} className="rounded-lg bg-teal px-4 py-1.5 text-sm font-semibold text-white hover:bg-teal/90" data-testid="ocr-accept-btn">
                  Accept & add to list
                </button>
                <button onClick={() => setOcrResult(null)} className="rounded-lg border border-soft-border px-4 py-1.5 text-sm font-semibold text-navy hover:bg-page" data-testid="ocr-discard-btn">
                  Discard
                </button>
              </div>
            </div>
          )}
        </SectionCard>
      )}

      <SectionCard title={`Genetic Markers (${markers.length})`} icon={Dna}
        action={!readOnly && (
          <button onClick={() => setMarkers((m) => [...m, { gene: "", variant: "", phenotype: null, notes: null }])}
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline" data-testid="add-marker-btn">
            <Plus className="size-3.5" /> Add
          </button>
        )}>
        {markers.length === 0 ? (
          <p className="text-sm text-muted-ink">No genetic markers recorded.</p>
        ) : (
          <div className="space-y-2">
            {markers.map((m, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-soft-border bg-page p-2.5" data-testid={`marker-row-${i}`}>
                {readOnly ? (
                  <>
                    <span className="font-mono text-sm font-semibold text-navy w-28">{m.gene}</span>
                    <span className="text-sm text-navy">{m.variant}</span>
                    {m.phenotype && <Badge variant="outline" className="text-xs">{m.phenotype}</Badge>}
                  </>
                ) : (
                  <>
                    <Input value={m.gene} placeholder="Gene" onChange={(e) => setMarkers((ms) => ms.map((x, j) => j === i ? { ...x, gene: e.target.value } : x))} className="h-7 w-28 text-xs font-mono" data-testid={`marker-gene-${i}`} />
                    <Input value={m.variant} placeholder="Variant (e.g. *2/*2)" onChange={(e) => setMarkers((ms) => ms.map((x, j) => j === i ? { ...x, variant: e.target.value } : x))} className="h-7 flex-1 min-w-32 text-xs" data-testid={`marker-variant-${i}`} />
                    <Input value={m.phenotype ?? ""} placeholder="Phenotype (opt.)" onChange={(e) => setMarkers((ms) => ms.map((x, j) => j === i ? { ...x, phenotype: e.target.value || null } : x))} className="h-7 flex-1 min-w-32 text-xs" />
                    <button onClick={() => setMarkers((ms) => ms.filter((_, j) => j !== i))} className="text-muted-ink hover:text-red-600" data-testid={`marker-delete-${i}`}><Trash2 className="size-3.5" /></button>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
        {!readOnly && markers.length > 0 && (
          <button onClick={() => save.mutate()} disabled={save.isPending}
            className="mt-3 rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50" data-testid="save-genetics-btn">
            {save.isPending ? "Saving…" : "Save — Doctor confirmed"}
          </button>
        )}
      </SectionCard>
    </div>
  );
}

// ── Allergies tab ─────────────────────────────────────────────────────────────

function AllergiesTab({ profile, refetch }: { profile: PatientProfile; refetch: () => void }) {
  const [allergies, setAllergies] = useState(profile.allergies.map(({ allergen, severity, reaction }) => ({ allergen, severity, reaction: reaction ?? "" })));
  const qc = useQueryClient();
  const readOnly = profile.is_demo;
  const save = useMutation({
    mutationFn: () => apiPatch(`/clinical/patients/${profile.patient_id}/allergies`, { allergies: allergies.map((a) => ({ ...a, reaction: a.reaction || null })) }),
    onSuccess: () => { toast.success("Allergies saved"); refetch(); qc.invalidateQueries({ queryKey: ["clinical", "patient", profile.patient_id] }); qc.invalidateQueries({ queryKey: ["pgx-queue"] }); qc.invalidateQueries({ queryKey: ["clinical-alerts"] }); },
    onError: () => toast.error("Save failed"),
  });

  return (
    <SectionCard title={`Allergies (${allergies.length})`} icon={TriangleAlert}
      action={!readOnly && (
        <button onClick={() => setAllergies((a) => [...a, { allergen: "", severity: "unknown", reaction: "" }])}
          className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline" data-testid="add-allergy-btn">
          <Plus className="size-3.5" /> Add
        </button>
      )}>
      {allergies.length === 0 ? (
        <p className="text-sm text-muted-ink">No documented allergies.</p>
      ) : (
        <div className="space-y-2">
          {allergies.map((a, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-soft-border bg-page p-2.5" data-testid={`allergy-row-${i}`}>
              {readOnly ? (
                <>
                  <span className="font-medium text-sm text-navy flex-1">{a.allergen}</span>
                  <Badge className={cn("text-xs border", SEVERITY_COLOR[a.severity] ?? SEVERITY_COLOR.unknown)}>{a.severity}</Badge>
                  {a.reaction && <span className="text-xs text-muted-ink">{a.reaction}</span>}
                </>
              ) : (
                <>
                  <Input value={a.allergen} placeholder="Allergen" onChange={(e) => setAllergies((al) => al.map((x, j) => j === i ? { ...x, allergen: e.target.value } : x))} className="h-7 flex-1 min-w-32 text-xs" data-testid={`allergy-name-${i}`} />
                  <Select value={a.severity} onValueChange={(v) => setAllergies((al) => al.map((x, j) => j === i ? { ...x, severity: v } : x))}>
                    <SelectTrigger className="h-7 w-36 text-xs" data-testid={`allergy-severity-${i}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["mild", "moderate", "severe", "life_threatening", "unknown"].map((s) => <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Input value={a.reaction} placeholder="Reaction (opt.)" onChange={(e) => setAllergies((al) => al.map((x, j) => j === i ? { ...x, reaction: e.target.value } : x))} className="h-7 flex-1 min-w-32 text-xs" />
                  <button onClick={() => setAllergies((al) => al.filter((_, j) => j !== i))} className="text-muted-ink hover:text-red-600"><Trash2 className="size-3.5" /></button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {!readOnly && (
        <button onClick={() => save.mutate()} disabled={save.isPending}
          className="mt-3 rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50" data-testid="save-allergies-btn">
          {save.isPending ? "Saving…" : "Save — Doctor confirmed"}
        </button>
      )}
    </SectionCard>
  );
}

// ── Medications tab ───────────────────────────────────────────────────────────

function MedicationsTab({ profile, refetch }: { profile: PatientProfile; refetch: () => void }) {
  const [meds, setMeds] = useState(profile.medications.map(({ medication_name, dosage, status, notes }) => ({ medication_name, dosage: dosage ?? "", status, notes: notes ?? "" })));
  const qc = useQueryClient();
  const readOnly = profile.is_demo;
  const save = useMutation({
    mutationFn: () => apiPatch(`/clinical/patients/${profile.patient_id}/medications`, { medications: meds.map((m) => ({ ...m, dosage: m.dosage || null, notes: m.notes || null })) }),
    onSuccess: () => { toast.success("Medications saved"); refetch(); qc.invalidateQueries({ queryKey: ["clinical", "patient", profile.patient_id] }); qc.invalidateQueries({ queryKey: ["pgx-queue"] }); qc.invalidateQueries({ queryKey: ["clinical-alerts"] }); },
    onError: () => toast.error("Save failed"),
  });

  return (
    <SectionCard title={`Medications (${meds.length})`} icon={Pill}
      action={!readOnly && (
        <button onClick={() => setMeds((m) => [...m, { medication_name: "", dosage: "", status: "active", notes: "" }])}
          className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline" data-testid="add-medication-btn">
          <Plus className="size-3.5" /> Add
        </button>
      )}>
      {meds.length === 0 ? (
        <p className="text-sm text-muted-ink">No medications recorded.</p>
      ) : (
        <div className="space-y-2">
          {meds.map((m, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-soft-border bg-page p-2.5" data-testid={`med-row-${i}`}>
              {readOnly ? (
                <>
                  <span className="font-medium text-sm text-navy flex-1">{m.medication_name}</span>
                  {m.dosage && <span className="text-xs text-muted-ink">{m.dosage}</span>}
                  <Badge variant="outline" className={cn("text-xs", m.status === "active" ? "border-teal text-teal" : "border-muted-ink text-muted-ink")}>{m.status}</Badge>
                </>
              ) : (
                <>
                  <Input value={m.medication_name} placeholder="Medication name" onChange={(e) => setMeds((ms) => ms.map((x, j) => j === i ? { ...x, medication_name: e.target.value } : x))} className="h-7 flex-1 min-w-36 text-xs" data-testid={`med-name-${i}`} />
                  <Input value={m.dosage} placeholder="Dosage (opt.)" onChange={(e) => setMeds((ms) => ms.map((x, j) => j === i ? { ...x, dosage: e.target.value } : x))} className="h-7 w-28 text-xs" />
                  <Select value={m.status} onValueChange={(v) => setMeds((ms) => ms.map((x, j) => j === i ? { ...x, status: v } : x))}>
                    <SelectTrigger className="h-7 w-32 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="active" className="text-xs">Active</SelectItem><SelectItem value="discontinued" className="text-xs">Discontinued</SelectItem></SelectContent>
                  </Select>
                  <button onClick={() => setMeds((ms) => ms.filter((_, j) => j !== i))} className="text-muted-ink hover:text-red-600"><Trash2 className="size-3.5" /></button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {!readOnly && (
        <button onClick={() => save.mutate()} disabled={save.isPending}
          className="mt-3 rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50" data-testid="save-medications-btn">
          {save.isPending ? "Saving…" : "Save — Doctor confirmed"}
        </button>
      )}
    </SectionCard>
  );
}

// ── Compatibility tab ─────────────────────────────────────────────────────────

function CompatibilityTab({ profile, onResult }: { profile: PatientProfile; onResult: (r: CompatibilityResult) => void }) {
  const [inputs, setInputs] = useState<string[]>(profile.medications.filter((m) => m.status === "active").map((m) => m.medication_name));
  const [newMed, setNewMed] = useState("");
  const [result, setResult] = useState<CompatibilityResult | null>(null);
  const [checking, setChecking] = useState(false);

  async function runCheck() {
    if (inputs.length === 0) { toast.error("Add at least one medication to check"); return; }
    setChecking(true);
    try {
      const res = await apiPost<CompatibilityResult>("/clinical/check", { patient_id: profile.patient_id, medications: inputs });
      setResult(res);
      onResult(res);
    } catch { toast.error("Check failed"); }
    finally { setChecking(false); }
  }

  const riskOrder: Record<string, number> = { contraindicated: 0, high: 1, moderate: 2, low: 3, informational: 4 };

  return (
    <div className="space-y-4">
      <SectionCard title="Medications to Check" icon={ShieldCheck}>
        <div className="mb-3 flex gap-2">
          <Input value={newMed} placeholder="Type medication name and press Enter" onChange={(e) => setNewMed(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && newMed.trim()) { setInputs((m) => [...m, newMed.trim()]); setNewMed(""); } }}
            className="text-sm" data-testid="compat-med-input" />
          <button onClick={() => { if (newMed.trim()) { setInputs((m) => [...m, newMed.trim()]); setNewMed(""); } }}
            className="shrink-0 rounded-lg border border-soft-border px-3 py-2 text-sm font-medium text-navy hover:border-teal hover:text-teal" data-testid="compat-add-med-btn">
            <Plus className="size-4" />
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5 min-h-[2rem]">
          {inputs.map((m, i) => (
            <span key={i} className="inline-flex items-center gap-1 rounded-full border border-soft-border bg-page px-3 py-1 text-xs font-medium text-navy" data-testid={`compat-chip-${i}`}>
              {m}
              <button onClick={() => setInputs((ms) => ms.filter((_, j) => j !== i))} className="text-muted-ink hover:text-red-600"><Trash2 className="size-3" /></button>
            </span>
          ))}
        </div>
        <div className="mt-3 flex gap-2 items-center">
          <button onClick={runCheck} disabled={checking || inputs.length === 0}
            className="rounded-lg bg-navy px-6 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50" data-testid="run-compatibility-btn">
            {checking ? "Checking…" : "Check Compatibility"}
          </button>
          {profile.genetic_markers.length === 0 && (
            <p className="text-xs text-amber-700">No genetic markers on record — results will show Insufficient Data.</p>
          )}
        </div>
      </SectionCard>

      {result && (
        <div className="space-y-3" data-testid="compat-results">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800" data-testid="compat-disclaimer">
            {result.disclaimer}
          </div>

          {/* Allergy alerts */}
          {result.allergy_alerts.length > 0 && (
            <div className="space-y-2" data-testid="allergy-alerts-section">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-ink">Allergy Warnings</p>
              {result.allergy_alerts.map((a, i) => (
                <div key={i} className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-1" data-testid={`allergy-alert-${i}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Ban className="size-4 text-red-700 shrink-0" />
                    <span className="font-semibold text-sm text-red-800">{a.medication}</span>
                    <ChevronRight className="size-3 opacity-50 text-red-600" />
                    <span className="text-sm font-medium text-red-700">Allergy: {a.allergen}</span>
                    <Badge className="text-xs uppercase font-bold border border-red-300 bg-red-100 text-red-800">
                      {a.severity}
                    </Badge>
                  </div>
                  {a.reaction && (
                    <div className="pl-6 text-xs text-red-700">
                      <span className="font-semibold">Documented reaction: </span>{a.reaction}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {result.no_data_medications.length > 0 && (
            <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm">
              <p className="font-semibold text-gray-700 mb-1">No pharmacogenomic data</p>
              <p className="text-xs text-gray-500">{result.no_data_medications.join(", ")} — not found in the gene-drug interaction database.</p>
            </div>
          )}

          {result.alerts.length === 0 && result.allergy_alerts.length === 0 && result.no_data_medications.length < result.medications_checked.length && (
            <div className="rounded-xl border border-teal/30 bg-teal/5 px-4 py-3 text-sm text-teal font-medium flex items-center gap-2" data-testid="compat-no-alerts">
              <CheckCircle2 className="size-4" /> No interactions flagged based on available genetic data.
            </div>
          )}

          {/* PGx alerts */}
          {result.alerts.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-ink">Gene–Drug Interactions</p>
              {result.alerts.sort((a, b) => (riskOrder[a.risk_level] ?? 5) - (riskOrder[b.risk_level] ?? 5)).map((alert, i) => {
                const Icon = RISK_ICON[alert.risk_level] ?? Info;
                return (
                  <div key={i} className={cn("rounded-xl border p-4 space-y-2", RISK_COLOR[alert.risk_level])} data-testid={`compat-alert-${i}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <Icon className="size-4 shrink-0" />
                      <span className="font-semibold text-sm">{alert.medication}</span>
                      <ChevronRight className="size-3 opacity-50" />
                      <span className="text-sm font-mono">{alert.gene}</span>
                      <Badge className={cn("text-xs uppercase font-bold border", RISK_COLOR[alert.risk_level])}>{alert.risk_level}</Badge>
                      {alert.insufficient_data && <Badge variant="outline" className="text-xs border-current opacity-70">Insufficient Data</Badge>}
                    </div>
                    <div className="grid gap-1 text-xs pl-6">
                      <div><span className="font-semibold">Recommendation: </span>{alert.alert_action}</div>
                      <div><span className="font-semibold">Clinical impact: </span>{alert.clinical_impact}</div>
                      <div><span className="font-semibold">High-risk marker: </span>{alert.high_risk_marker}</div>
                      {alert.variant_in_patient && <div><span className="font-semibold">Patient variant: </span>{alert.variant_in_patient}</div>}
                      {alert.insufficient_data && <div className="italic opacity-80">Genetic data for {alert.gene} not on record — test result needed to confirm.</div>}
                      <div className="opacity-70">Source: {alert.source}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── PDF clinical summary ──────────────────────────────────────────────────────

function downloadPdf(profile: PatientProfile, result: CompatibilityResult | null) {
  const allergyRows = profile.allergies.map((a) =>
    `<tr><td>${a.allergen}</td><td>${a.severity}</td><td>${a.reaction ?? "—"}</td></tr>`
  ).join("");
  const markerRows = profile.genetic_markers.map((m) =>
    `<tr><td>${m.gene}</td><td>${m.variant}</td><td>${m.phenotype ?? "—"}</td></tr>`
  ).join("");
  const activeMeds = profile.medications.filter((m) => m.status === "active");
  const medRows = activeMeds.map((m) =>
    `<tr><td>${m.medication_name}</td><td>${m.dosage ?? "—"}</td></tr>`
  ).join("");
  const allergyAlertRows = (result?.allergy_alerts ?? []).map((a) =>
    `<tr class="alert-allergy"><td>${a.medication}</td><td>Allergy: ${a.allergen}</td><td>${a.severity}</td><td>${a.reaction ?? "—"}</td></tr>`
  ).join("");
  const pgxAlertRows = (result?.alerts ?? []).filter((a) => !a.insufficient_data).map((a) =>
    `<tr class="alert-${a.risk_level}"><td>${a.medication}</td><td>${a.gene} ${a.variant_in_patient ?? ""}</td><td>${a.risk_level.toUpperCase()}</td><td>${a.alert_action}</td></tr>`
  ).join("");

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>QHS Clinical Summary — ${profile.name}</title>
<style>
  body{font-family:Arial,sans-serif;margin:40px;color:#1a2740;font-size:13px}
  h1{color:#0a2540;border-bottom:2px solid #2d9d8f;padding-bottom:8px;font-size:22px}
  h2{color:#2d9d8f;font-size:14px;margin-top:22px;margin-bottom:6px}
  table{width:100%;border-collapse:collapse;margin-top:4px}
  th,td{border:1px solid #d1dbe8;padding:7px 10px;text-align:left;font-size:12px}
  th{background:#f0f4f8;font-weight:600}
  .meta{color:#4a6080;font-size:12px;margin-bottom:16px}
  .none{color:#8899aa;font-style:italic;font-size:12px;padding:4px 0}
  .alert-allergy td{background:#fef2f2}
  .alert-contraindicated td,.alert-high td{background:#fef2f2}
  .alert-moderate td{background:#fffbeb}
  .alert-low td,.alert-informational td{background:#f0f9ff}
  .disclaimer{background:#fffbeb;border:1px solid #fcd34d;padding:10px 14px;border-radius:4px;font-size:11px;margin-top:24px;color:#78350f}
  @page{margin:18mm}
</style></head>
<body>
<h1>QHS Clinical Summary</h1>
<div class="meta">
  <strong>${profile.name}</strong> &nbsp;·&nbsp; ${profile.health_id}
  &nbsp;·&nbsp; ${profile.age > 0 ? profile.age + " yrs" : "Age unknown"}
  &nbsp;·&nbsp; ${profile.sex === "F" ? "Female" : "Male"}
  &nbsp;·&nbsp; Blood group: ${profile.blood_group ?? "—"}
  &nbsp;&nbsp;|&nbsp;&nbsp; Generated: ${new Date().toLocaleString()}
</div>

<h2>Genetic Markers (${profile.genetic_markers.length})</h2>
${profile.genetic_markers.length === 0
  ? '<p class="none">No genetic markers on record.</p>'
  : `<table><tr><th>Gene</th><th>Variant</th><th>Phenotype</th></tr>${markerRows}</table>`}

<h2>Allergies (${profile.allergies.length})</h2>
${profile.allergies.length === 0
  ? '<p class="none">No documented allergies.</p>'
  : `<table><tr><th>Allergen</th><th>Severity</th><th>Reaction</th></tr>${allergyRows}</table>`}

<h2>Active Medications (${activeMeds.length})</h2>
${activeMeds.length === 0
  ? '<p class="none">No active medications.</p>'
  : `<table><tr><th>Medication</th><th>Dosage</th></tr>${medRows}</table>`}

${result ? `
<h2>Compatibility Flags</h2>
${allergyAlertRows || pgxAlertRows
  ? `<table><tr><th>Medication</th><th>Interaction</th><th>Severity / Level</th><th>Recommendation</th></tr>
     ${allergyAlertRows}${pgxAlertRows}</table>`
  : '<p class="none">No compatibility flags found for the checked medications.</p>'}
` : ""}

<div class="disclaimer">
  <strong>Disclaimer:</strong> This summary is for clinical decision-support only.
  It does not constitute a diagnosis, prescription, or dose recommendation.
  Always apply clinical judgement. &mdash; QHS Platform
</div>
</body></html>`;

  const win = window.open("", "_blank");
  if (win) {
    win.document.write(html);
    win.document.close();
    setTimeout(() => win.print(), 400);
  }
}


// ── Main page ─────────────────────────────────────────────────────────────────

export default function PatientProfile() {
  const { patientId } = useParams<{ patientId: string }>();
  const navigate = useNavigate();
  const [compatResult, setCompatResult] = useState<CompatibilityResult | null>(null);

  const { data: profile, isPending, isError, refetch } = useQuery({
    queryKey: ["clinical", "patient", patientId],
    queryFn: () => apiGet<PatientProfile>(`/clinical/patients/${patientId}`),
    enabled: !!patientId,
  });

  if (isPending) {
    return (
      <div className="flex flex-col gap-6 p-6 lg:p-8" data-testid="patient-profile-loading">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-soft-border" />
        <div className="h-64 animate-pulse rounded-2xl bg-soft-border" />
      </div>
    );
  }

  if (isError || !profile) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 p-12 text-center" data-testid="patient-profile-error">
        <p className="text-muted-ink">Patient not found.</p>
        <button onClick={() => navigate(-1)} className="text-teal text-sm font-semibold hover:underline">Go back</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8" data-testid="patient-profile-page">
      {/* Header */}
      <div className="flex flex-wrap items-start gap-4">
        <button onClick={() => navigate(-1)} className="mt-1 text-muted-ink hover:text-navy" data-testid="back-btn">
          <ArrowLeft className="size-5" />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-bold text-navy" data-testid="patient-name">{profile.name}</h1>
            {profile.is_demo && <Badge variant="outline" className="text-xs border-amber-300 text-amber-700">Demo</Badge>}
            <Badge variant="outline" className="text-xs font-mono">{profile.health_id}</Badge>
          </div>
          <p className="text-sm text-muted-ink mt-0.5">{profile.age > 0 ? `${profile.age} years` : "Age unknown"} · {profile.sex === "F" ? "Female" : "Male"}{profile.city ? ` · ${profile.city}` : ""}</p>
        </div>
        <button
          onClick={() => downloadPdf(profile, compatResult)}
          data-testid="download-pdf-btn"
          className="inline-flex items-center gap-2 rounded-lg border border-soft-border bg-white px-4 py-2 text-sm font-semibold text-navy shadow-sm transition hover:border-teal hover:text-teal"
        >
          <FileDown className="size-4" />
          Download PDF
        </button>
      </div>

      {profile.is_demo && <DemoBanner />}

      {/* Tabs */}
      <Tabs defaultValue="overview">
        <TabsList className="mb-2" data-testid="profile-tabs">
          <TabsTrigger value="overview" data-testid="tab-overview">Overview</TabsTrigger>
          <TabsTrigger value="genetics" data-testid="tab-genetics">Genetic Markers</TabsTrigger>
          <TabsTrigger value="allergies" data-testid="tab-allergies">Allergies</TabsTrigger>
          <TabsTrigger value="medications" data-testid="tab-medications">Medications</TabsTrigger>
          <TabsTrigger value="prescriptions" data-testid="tab-prescriptions">Prescriptions</TabsTrigger>
          <TabsTrigger value="compatibility" data-testid="tab-compatibility">Compatibility Check</TabsTrigger>
        </TabsList>

        <TabsContent value="overview"><OverviewTab profile={profile} /></TabsContent>
        <TabsContent value="genetics"><GeneticsTab profile={profile} refetch={refetch} /></TabsContent>
        <TabsContent value="allergies"><AllergiesTab profile={profile} refetch={refetch} /></TabsContent>
        <TabsContent value="medications"><MedicationsTab profile={profile} refetch={refetch} /></TabsContent>
        <TabsContent value="compatibility"><CompatibilityTab profile={profile} onResult={setCompatResult} /></TabsContent>
        <TabsContent value="prescriptions"><PrescriptionsTab patientId={profile.patient_id} /></TabsContent>
      </Tabs>
    </div>
  );
}

// ── Prescriptions tab ─────────────────────────────────────────────────────────

const RX_STATUS_COLOR: Record<string, string> = {
  active:    "bg-teal/10 text-teal border-teal/20",
  completed: "bg-blue-100 text-blue-700 border-blue-200",
  cancelled: "bg-gray-100 text-gray-500 border-gray-200",
};

function PrescriptionsTab({ patientId }: { patientId: string }) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ medication_name: "", dosage: "", instructions: "", start_date: new Date().toISOString().slice(0, 10), end_date: "", refills_allowed: 0, notes: "" });
  const [saving, setSaving] = useState(false);

  const { data: rxList = [], isPending } = useQuery({
    queryKey: ["prescriptions", "patient", patientId],
    queryFn: () => apiGet<PrescriptionOut[]>(`/prescriptions/patients/${patientId}`),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiPatch(`/prescriptions/${id}`, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["prescriptions", "patient", patientId] }); toast.success("Status updated"); },
    onError: () => toast.error("Update failed"),
  });

  async function saveRx() {
    if (!form.medication_name.trim()) { toast.error("Medication name required"); return; }
    setSaving(true);
    try {
      await apiPost(`/prescriptions/patients/${patientId}`, {
        medication_name: form.medication_name, dosage: form.dosage || null,
        instructions: form.instructions || null, start_date: form.start_date || null,
        end_date: form.end_date || null, refills_allowed: form.refills_allowed, notes: form.notes || null,
      });
      toast.success("Prescription created");
      setShowForm(false);
      setForm({ medication_name: "", dosage: "", instructions: "", start_date: new Date().toISOString().slice(0, 10), end_date: "", refills_allowed: 0, notes: "" });
      qc.invalidateQueries({ queryKey: ["prescriptions", "patient", patientId] });
    } catch { toast.error("Failed to create prescription"); }
    finally { setSaving(false); }
  }

  return (
    <div className="space-y-4">
      <SectionCard title="Prescriptions" icon={FileText}>
        <div className="mb-3">
          <button onClick={() => setShowForm((s) => !s)} data-testid="add-rx-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-soft-border px-3 py-1.5 text-xs font-semibold text-navy hover:border-teal hover:text-teal">
            {showForm ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
            {showForm ? "Cancel" : "Add Prescription"}
          </button>
        </div>

        {showForm && (
          <div className="mb-4 rounded-xl border border-soft-border bg-page p-4 space-y-3" data-testid="rx-form">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted-ink">Medication *</label>
                <Input value={form.medication_name} onChange={(e) => setForm((f) => ({ ...f, medication_name: e.target.value }))} className="text-sm" placeholder="e.g. Atorvastatin" data-testid="rx-med-input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted-ink">Dosage</label>
                <Input value={form.dosage} onChange={(e) => setForm((f) => ({ ...f, dosage: e.target.value }))} className="text-sm" placeholder="e.g. 20mg once daily" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted-ink">Start Date</label>
                <Input type="date" value={form.start_date} onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))} className="text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted-ink">End Date</label>
                <Input type="date" value={form.end_date} onChange={(e) => setForm((f) => ({ ...f, end_date: e.target.value }))} className="text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted-ink">Refills</label>
                <Input type="number" min={0} max={12} value={form.refills_allowed} onChange={(e) => setForm((f) => ({ ...f, refills_allowed: parseInt(e.target.value) || 0 }))} className="text-sm" />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted-ink">Instructions</label>
              <Input value={form.instructions} onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))} className="text-sm" placeholder="Take with food…" />
            </div>
            <button onClick={saveRx} disabled={saving} data-testid="save-rx-btn"
              className="rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50">
              {saving ? "Saving…" : "Create Prescription"}
            </button>
          </div>
        )}

        {isPending ? (
          <p className="text-sm text-muted-ink">Loading prescriptions…</p>
        ) : rxList.length === 0 ? (
          <p className="text-sm text-muted-ink italic" data-testid="rx-empty">No prescriptions on record.</p>
        ) : (
          <div className="divide-y divide-soft-border" data-testid="rx-list">
            {rxList.map((rx, i) => (
              <div key={rx.id} className="py-3 space-y-1" data-testid={`rx-item-${i}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-ink">{rx.rx_number}</span>
                  <span className="font-semibold text-sm text-navy">{rx.medication_name}</span>
                  {rx.dosage && <span className="text-xs text-muted-ink">· {rx.dosage}</span>}
                  <Badge className={cn("border text-xs capitalize", RX_STATUS_COLOR[rx.status] ?? "")}>{rx.status}</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-ink pl-0.5">
                  {rx.start_date && <span className="inline-flex items-center gap-1"><Calendar className="size-3" />{rx.start_date}{rx.end_date ? ` → ${rx.end_date}` : ""}</span>}
                  {rx.refills_allowed > 0 && <span>Refills: {rx.refills_remaining}/{rx.refills_allowed}</span>}
                  <span>Prescribed by {rx.doctor_name}</span>
                </div>
                {rx.instructions && <p className="text-xs text-muted-ink pl-0.5">Instructions: {rx.instructions}</p>}
                {rx.status === "active" && (
                  <div className="flex gap-1.5 pt-1">
                    <button onClick={() => updateMut.mutate({ id: rx.id, status: "completed" })}
                      className="rounded px-2 py-1 text-xs font-medium border border-blue-200 text-blue-700 hover:bg-blue-50" data-testid={`complete-rx-${i}`}>
                      Mark Complete
                    </button>
                    <button onClick={() => updateMut.mutate({ id: rx.id, status: "cancelled" })}
                      className="rounded px-2 py-1 text-xs font-medium border border-red-200 text-red-600 hover:bg-red-50" data-testid={`cancel-rx-${i}`}>
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
