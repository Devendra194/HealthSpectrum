import { useQuery } from "@tanstack/react-query";
import { Dna, Download, Printer, TriangleAlert } from "lucide-react";
import { Panel, ErrorState, SkeletonRows, EmptyState, StatusBadge, formatDate } from "@/components/qhs/DashBits";
import { apiGet } from "@/lib/api";

interface Marker { id: string; gene: string; variant: string; phenotype: string | null; notes: string | null }
interface Allergy { id: string; allergen: string; severity: string; reaction: string | null }
interface Profile { name: string; health_id: string; genetic_markers: Marker[]; allergies: Allergy[] }
interface Rx {
  id: string; rx_number: string; doctor_name: string; medication_name: string; dosage: string | null; instructions: string | null;
  start_date: string | null; end_date: string | null; refills_allowed: number; refills_remaining: number; status: string; notes: string | null; created_at: string; patient_name: string;
}

const useProfile = () => useQuery({ queryKey: ["patient", "clinical-profile"], queryFn: () => apiGet<Profile>("/patient/clinical-profile"), refetchInterval: 30_000 });

function Header({ title, sub, testId }: { title: string; sub: string; testId: string }) {
  return (
    <div>
      <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid={testId}>{title}</h1>
      <p className="mt-1 text-muted-ink">{sub}</p>
    </div>
  );
}

export function MyGeneticReport() {
  const q = useProfile();
  return (
    <div className="space-y-6 animate-rise">
      <Header title="My Genetic Report" sub="Genetic results confirmed by your doctor. Read-only — discuss any questions with your doctor." testId="genetic-report-title" />
      <Panel title="Genetic results" testId="genetic-report-panel">
        {q.isPending ? <SkeletonRows /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : !q.data.genetic_markers.length
          ? <EmptyState message="No genetic results on file yet." testId="genetic-empty" /> : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {q.data.genetic_markers.map((m) => (
                <li key={m.id} data-testid={`genetic-marker-${m.gene}`} className="rounded-xl border border-soft-border p-4">
                  <p className="flex items-center gap-2 font-semibold text-navy"><Dna className="size-4 text-teal" />{m.gene} <span className="font-mono text-sm text-muted-ink">{m.variant}</span></p>
                  <p className="mt-1 text-sm text-navy">{m.phenotype ?? "Phenotype not reported"}</p>
                  {m.notes && <p className="mt-1 text-xs text-muted-ink">{m.notes}</p>}
                </li>
              ))}
            </ul>
          )}
        <p className="mt-4 text-xs text-[#829AB1]">Informational only — not a diagnosis or a dose recommendation.</p>
      </Panel>
    </div>
  );
}

export function MyAllergies() {
  const q = useProfile();
  return (
    <div className="space-y-6 animate-rise">
      <Header title="My Allergies" sub="Allergies documented by your doctor." testId="allergies-title" />
      <Panel title="Documented allergies" testId="allergies-panel">
        {q.isPending ? <SkeletonRows /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : !q.data.allergies.length
          ? <EmptyState message="No documented allergies." testId="allergies-empty" /> : (
            <ul className="space-y-3">
              {q.data.allergies.map((a) => {
                const serious = ["severe", "life_threatening"].includes(a.severity);
                return (
                  <li key={a.id} data-testid={`allergy-${a.allergen}`} className={serious ? "rounded-xl border border-[#E12D39]/30 bg-[#FFF1F1] p-4" : "rounded-xl border border-soft-border p-4"}>
                    <div className="flex flex-wrap items-center gap-2">
                      <TriangleAlert className={serious ? "size-4 text-[#E12D39]" : "size-4 text-[#D97706]"} />
                      <span className="font-semibold text-navy">{a.allergen}</span>
                      <StatusBadge value={a.severity.replace("_", " ")} />
                    </div>
                    {a.reaction && <p className="mt-1 text-sm text-navy">Reaction: {a.reaction}</p>}
                    <p className="mt-1 text-xs text-muted-ink" data-testid={`allergy-warning-${a.allergen}`}>
                      {serious ? "Warning: avoid this allergen and related medicines. Tell every clinician and pharmacist before any new medicine." : "Mention this allergy before starting any new medicine."}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
      </Panel>
    </div>
  );
}

function rxHtml(rx: Rx) {
  const row = (k: string, v: string) => `<tr><th>${k}</th><td>${v}</td></tr>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${rx.rx_number}</title><style>
body{font-family:Arial,sans-serif;margin:40px;color:#1a2740;font-size:13px}h1{color:#0a2540;border-bottom:2px solid #2d9d8f;padding-bottom:8px;font-size:22px}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #d1dbe8;padding:8px 10px;text-align:left}th{background:#f0f4f8;width:30%}
.note{margin-top:20px;font-size:11px;color:#78350f;background:#fffbeb;border:1px solid #fcd34d;padding:10px}</style></head><body>
<h1>QHS Prescription — ${rx.rx_number}</h1><table>
${row("Patient", rx.patient_name)}${row("Prescribing doctor", `Dr. ${rx.doctor_name}`)}${row("Medication", rx.medication_name)}
${row("Dosage", rx.dosage ?? "As directed")}${row("Instructions", rx.instructions ?? "—")}${row("Start date", rx.start_date ?? "—")}
${row("End date", rx.end_date ?? "—")}${row("Refills", `${rx.refills_remaining} of ${rx.refills_allowed} remaining`)}${row("Status", rx.status)}${row("Issued", new Date(rx.created_at).toLocaleString())}
</table><p class="note">Doctor-approved prescription record from QHS. Doses can only be changed by the prescribing doctor.</p></body></html>`;
}

function printRx(rx: Rx) {
  const win = window.open("", "_blank");
  if (!win) return;
  win.document.write(rxHtml(rx));
  win.document.close();
  setTimeout(() => win.print(), 400);
}

function downloadRx(rx: Rx) {
  const url = URL.createObjectURL(new Blob([rxHtml(rx)], { type: "text/html" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${rx.rx_number}.html` });
  a.click();
  URL.revokeObjectURL(url);
}

export function MyPrescriptions() {
  const q = useQuery({ queryKey: ["patient", "prescriptions"], queryFn: () => apiGet<Rx[]>("/patient/prescriptions"), refetchInterval: 30_000 });
  const btn = "inline-flex items-center gap-1.5 rounded-lg border border-soft-border px-3 py-1.5 text-xs font-semibold text-navy transition-colors hover:border-teal hover:text-teal";
  return (
    <div className="space-y-6 animate-rise">
      <Header title="My Prescriptions" sub="Prescriptions issued and approved by your doctor." testId="my-prescriptions-title" />
      <Panel title="Prescriptions" testId="my-prescriptions-panel">
        {q.isPending ? <SkeletonRows /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : !q.data.length
          ? <EmptyState message="No prescriptions yet." testId="my-prescriptions-empty" /> : (
            <ul className="space-y-3">
              {q.data.map((rx) => (
                <li key={rx.id} data-testid={`my-rx-${rx.rx_number}`} className="flex flex-wrap items-center gap-4 rounded-xl border border-soft-border p-4">
                  <div className="min-w-[200px] flex-1">
                    <p className="font-semibold text-navy">{rx.medication_name} <span className="font-mono text-xs text-muted-ink">{rx.rx_number}</span></p>
                    <p className="text-sm text-navy">{rx.dosage ?? "As directed"}{rx.instructions ? ` · ${rx.instructions}` : ""}</p>
                    <p className="text-xs text-muted-ink">Dr. {rx.doctor_name} · from {rx.start_date ? formatDate(rx.start_date) : "—"}{rx.end_date ? ` to ${formatDate(rx.end_date)}` : ""}</p>
                  </div>
                  <StatusBadge value={rx.status} />
                  <button className={btn} onClick={() => downloadRx(rx)} data-testid={`rx-download-${rx.rx_number}`}><Download className="size-3.5" />Download</button>
                  <button className={btn} onClick={() => printRx(rx)} data-testid={`rx-print-${rx.rx_number}`}><Printer className="size-3.5" />Print</button>
                </li>
              ))}
            </ul>
          )}
      </Panel>
    </div>
  );
}
