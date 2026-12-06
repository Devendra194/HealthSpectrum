import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Panel, ErrorState, SkeletonRows, EmptyState, StatusBadge } from "@/components/qhs/DashBits";
import { AdherenceSummary, CalendarToolbar, HistoryPanel, ScheduleCalendar, useCalendarRange } from "@/components/qhs/MedSchedule";
import { ApiError, apiGet, apiPatch } from "@/lib/api";
import { useSchedule, type Schedule } from "@/lib/medSchedule";

interface PatientRow { patient_id: string; name: string; health_id: string }

function ScheduleRow({ s }: { s: Schedule }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [times, setTimes] = useState(s.times.join(", "));
  const mut = useMutation({
    mutationFn: () => apiPatch(`/prescriptions/${s.prescription_id}`, { schedule_times: times.split(",").map((t) => t.trim()).filter(Boolean) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["medicine-schedule"] }); qc.invalidateQueries({ queryKey: ["prescriptions"] }); setEditing(false); toast.success("Prescription schedule updated"); },
    onError: (e) => toast.error(e instanceof ApiError && typeof (e.body as { detail?: unknown })?.detail === "string" ? (e.body as { detail: string }).detail : "Update failed"),
  });
  return (
    <li data-testid={`doctor-schedule-${s.rx_number}`} className="rounded-xl border border-soft-border p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-[180px] flex-1">
          <span className="block font-semibold text-navy">{s.medication_name} <span className="font-mono text-xs text-muted-ink">{s.rx_number}</span></span>
          <span className="block text-xs text-muted-ink">{s.dosage ?? "Dose as prescribed"} · from {s.start_date}{s.end_date ? ` to ${s.end_date}` : ""}</span>
        </span>
        <span className="font-mono text-sm text-navy" data-testid={`doctor-schedule-times-${s.rx_number}`}>{s.times.join(" · ")}</span>
        <StatusBadge value={s.status} />
        {s.status === "active" && (
          <button onClick={() => setEditing((e) => !e)} data-testid={`edit-times-${s.rx_number}`} className="inline-flex items-center gap-1 rounded-lg border border-soft-border px-2.5 py-1.5 text-xs font-semibold text-navy hover:border-teal hover:text-teal">
            <Pencil className="size-3.5" />Edit timings
          </button>
        )}
      </div>
      {editing && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input value={times} onChange={(e) => setTimes(e.target.value)} data-testid={`times-input-${s.rx_number}`} placeholder="08:00, 20:00"
            className="h-9 w-56 rounded-lg border border-soft-border bg-page px-3 font-mono text-sm text-navy" />
          <button onClick={() => mut.mutate()} disabled={mut.isPending} data-testid={`save-times-${s.rx_number}`} className="rounded-lg bg-teal px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Save as prescription change</button>
          <span className="text-xs text-muted-ink">Saved as an audited update to this prescription. Dose changes are made on the prescription itself.</span>
        </div>
      )}
    </li>
  );
}

export default function DoctorMedicineSchedule() {
  const [params, setParams] = useSearchParams();
  const patients = useQuery({ queryKey: ["clinical", "patients"], queryFn: () => apiGet<PatientRow[]>("/clinical/patients") });
  const pid = params.get("patient") ?? "";
  useEffect(() => {
    if (!pid && patients.data?.length) setParams({ patient: patients.data[0].patient_id }, { replace: true });
  }, [pid, patients.data, setParams]);
  const range = useCalendarRange();
  const q = useSchedule(`/medicine-schedule/patients/${pid}`, range.start, range.days, !!pid);

  return (
    <div className="space-y-6 animate-rise">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="doctor-schedule-title">Medicine Schedule</h1>
          <p className="mt-1 text-muted-ink">Schedules are generated from approved prescriptions. Adherence is reported by the patient.</p>
        </div>
        <select value={pid} onChange={(e) => setParams({ patient: e.target.value })} data-testid="doctor-schedule-patient-select"
          className="h-10 min-w-[260px] rounded-lg border border-soft-border bg-white px-3 text-sm text-navy">
          {patients.data?.map((p) => <option key={p.patient_id} value={p.patient_id}>{p.name} · {p.health_id}</option>)}
        </select>
      </div>
      {patients.data?.length === 0 ? <EmptyState message="No registered patients yet." testId="doctor-schedule-no-patients" /> : (
        <>
          <AdherenceSummary data={q.data} />
          <Panel title="Prescribed schedules" testId="doctor-schedules-panel">
            {q.isPending ? <SkeletonRows /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : !q.data.schedules.length
              ? <EmptyState message="No prescriptions for this patient yet." testId="doctor-schedules-empty" />
              : <ul className="space-y-2">{q.data.schedules.map((s) => <ScheduleRow key={`${s.schedule_id}${s.times.join()}`} s={s} />)}</ul>}
          </Panel>
          <Panel title="Dose calendar" testId="doctor-calendar-panel" action={<CalendarToolbar range={range} />}>
            <ScheduleCalendar data={q.data} start={range.start} days={range.days} />
          </Panel>
          <HistoryPanel data={q.data} />
        </>
      )}
    </div>
  );
}
