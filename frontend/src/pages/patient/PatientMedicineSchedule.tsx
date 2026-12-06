import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BellRing, Check, SkipForward, X } from "lucide-react";
import { toast } from "sonner";
import { Panel, ErrorState, SkeletonRows, EmptyState } from "@/components/qhs/DashBits";
import { AdherenceSummary, CalendarToolbar, DoseBadge, HistoryPanel, ScheduleCalendar, SYNC_NOTE, useCalendarRange } from "@/components/qhs/MedSchedule";
import { ApiError, apiPost, apiPut } from "@/lib/api";
import { localTz, useSchedule, type Dose, type ReminderPrefs } from "@/lib/medSchedule";

function MarkButtons({ d }: { d: Dose }) {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: (status: string) => apiPost(`/medicine-schedule/me/doses?tz=${encodeURIComponent(localTz())}`, { schedule_id: d.schedule_id, date: d.date, time: d.time, status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["medicine-schedule"] }); toast.success("Dose status saved"); },
    onError: (e) => toast.error(e instanceof ApiError && typeof (e.body as { detail?: unknown })?.detail === "string" ? (e.body as { detail: string }).detail : "Could not save"),
  });
  if (d.status === "upcoming" && new Date(d.scheduled_at).getTime() - Date.now() > 3_600_000) return null;
  const id = `${d.schedule_id.slice(0, 8)}-${d.date}-${d.time.replace(":", "")}`;
  const b = "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50";
  return (
    <span className="flex gap-1.5">
      <button disabled={mut.isPending} onClick={() => mut.mutate("taken")} data-testid={`mark-taken-${id}`} className={`${b} border-teal/30 text-teal hover:bg-light-teal`}><Check className="size-3.5" />Taken</button>
      <button disabled={mut.isPending} onClick={() => mut.mutate("skipped")} data-testid={`mark-skipped-${id}`} className={`${b} border-[#F59E0B]/40 text-[#92400E] hover:bg-[#FEF3C7]`}><SkipForward className="size-3.5" />Skipped</button>
      <button disabled={mut.isPending} onClick={() => mut.mutate("missed")} data-testid={`mark-missed-${id}`} className={`${b} border-[#E12D39]/30 text-[#AB091E] hover:bg-[#FFE3E3]`}><X className="size-3.5" />Missed</button>
    </span>
  );
}

function PrefsPanel({ prefs }: { prefs: ReminderPrefs }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(prefs);
  useEffect(() => setForm(prefs), [prefs]);
  const valid = form.lead_minutes >= 0 && form.lead_minutes <= 240 && form.missed_window_minutes >= 15 && form.missed_window_minutes <= 720;
  const mut = useMutation({
    mutationFn: () => apiPut("/medicine-schedule/me/preferences", form),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["medicine-schedule"] }); toast.success("Reminder preferences saved"); },
    onError: () => toast.error("Could not save preferences"),
  });
  const input = "h-9 w-24 rounded-lg border border-soft-border bg-page px-2.5 text-sm text-navy";
  return (
    <Panel title="Reminder preferences" testId="reminder-prefs-panel">
      <div className="space-y-4 text-sm">
        <label className="flex items-center gap-2.5 text-navy">
          <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} data-testid="prefs-enabled" className="size-4 accent-[#2D9D8F]" />
          Show in-app reminders
        </label>
        <label className="flex items-center justify-between gap-3 text-muted-ink">Remind me before a dose (minutes)
          <input type="number" min={0} max={240} value={form.lead_minutes} onChange={(e) => setForm({ ...form, lead_minutes: Number(e.target.value) })} data-testid="prefs-lead" className={input} />
        </label>
        <label className="flex items-center justify-between gap-3 text-muted-ink">Count as "Missed — unconfirmed" after (minutes)
          <input type="number" min={15} max={720} value={form.missed_window_minutes} onChange={(e) => setForm({ ...form, missed_window_minutes: Number(e.target.value) })} data-testid="prefs-window" className={input} />
        </label>
        <p className="text-xs text-muted-ink">Reminders appear only inside QHS while it is open. No push notifications, SMS or emails are sent.</p>
        {!valid && <p className="text-xs font-semibold text-[#CF1124]" data-testid="prefs-error">Reminder lead must be 0–240 minutes and the missed window 15–720 minutes.</p>}
        <button onClick={() => mut.mutate()} disabled={mut.isPending || !valid} data-testid="prefs-save" className="rounded-lg bg-teal px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50">Save preferences</button>
      </div>
    </Panel>
  );
}

export default function PatientMedicineSchedule() {
  const range = useCalendarRange();
  const q = useSchedule("/medicine-schedule/me", range.start, range.days);
  return (
    <div className="space-y-6 animate-rise">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-navy sm:text-3xl" data-testid="patient-schedule-title">Medicine Schedule</h1>
        <p className="mt-1 text-muted-ink">{SYNC_NOTE}</p>
      </div>
      <AdherenceSummary data={q.data} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Calendar" className="xl:col-span-2" testId="patient-schedule-panel" action={<CalendarToolbar range={range} />}>
          {q.isPending ? <SkeletonRows rows={4} /> : q.isError ? <ErrorState onRetry={() => q.refetch()} /> : q.data.schedules.length === 0
            ? <EmptyState message="No approved prescriptions yet. Your schedule appears once your doctor issues one." testId="patient-schedule-empty" />
            : <ScheduleCalendar data={q.data} start={range.start} days={range.days} actions={range.days === 1 ? (d) => <MarkButtons d={d} /> : undefined} />}
        </Panel>
        <div className="space-y-6">
          <Panel title="Upcoming reminders" testId="upcoming-reminders-panel">
            {!q.data?.upcoming.length ? <EmptyState message="No doses in the next 24 hours." testId="upcoming-empty" /> : (
              <ul className="space-y-2">
                {q.data.upcoming.map((d) => (
                  <li key={`${d.schedule_id}${d.date}${d.time}`} className="flex items-center gap-2.5 rounded-lg bg-page px-3 py-2 text-sm">
                    <BellRing className="size-4 text-teal" />
                    <span className="flex-1 text-navy"><b>{d.time}</b> {d.medication_name}<span className="block text-xs text-muted-ink">{d.date}</span></span>
                    <DoseBadge status={d.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {q.data && <PrefsPanel prefs={q.data.preferences} />}
        </div>
      </div>
      <HistoryPanel data={q.data} />
    </div>
  );
}
