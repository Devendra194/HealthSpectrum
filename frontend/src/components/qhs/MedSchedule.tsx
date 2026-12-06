import { useState } from "react";
import { addDays, format, parseISO, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { Panel, EmptyState, formatDateTime } from "@/components/qhs/DashBits";
import { cn } from "@/lib/utils";
import { STATUS_LABEL, ymd, type Dose, type DoseStatus, type SchedulePayload } from "@/lib/medSchedule";

const TONE: Record<DoseStatus, string> = {
  taken: "bg-light-teal text-teal border-teal/20",
  skipped: "bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/30",
  missed: "bg-[#FFE3E3] text-[#AB091E] border-[#E12D39]/20",
  missed_unconfirmed: "bg-[#FFF1F1] text-[#CF1124] border-dashed border-[#E12D39]/40",
  due: "bg-[#E0E8F9] text-[#2D3A8C] border-[#4C63B6]/30",
  upcoming: "bg-page text-muted-ink border-soft-border",
};

export function DoseBadge({ status, testId, short }: { status: DoseStatus; testId?: string; short?: boolean }) {
  const label = short && status === "missed_unconfirmed" ? "Unconfirmed" : STATUS_LABEL[status];
  return <span data-testid={testId} title={STATUS_LABEL[status]} className={cn("inline-flex max-w-full truncate rounded-full border px-2 py-0.5 text-xs font-semibold", TONE[status])}>{label}</span>;
}

export type ViewMode = "day" | "week";

export function useCalendarRange() {
  const [mode, setMode] = useState<ViewMode>("day");
  const [anchor, setAnchor] = useState(() => new Date());
  const start = mode === "week" ? startOfWeek(anchor, { weekStartsOn: 1 }) : anchor;
  const days = mode === "week" ? 7 : 1;
  const shift = (dir: number) => setAnchor((a) => addDays(a, dir * days));
  return { mode, setMode, start, days, shift, today: () => setAnchor(new Date()) };
}

export function CalendarToolbar({ range }: { range: ReturnType<typeof useCalendarRange> }) {
  const label = range.days === 1 ? format(range.start, "EEEE, d MMM yyyy") : `${format(range.start, "d MMM")} – ${format(addDays(range.start, 6), "d MMM yyyy")}`;
  const btn = "grid size-9 place-items-center rounded-lg border border-soft-border text-navy transition-colors hover:border-teal hover:text-teal";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-lg border border-soft-border p-0.5" data-testid="schedule-view-toggle">
        {(["day", "week"] as ViewMode[]).map((m) => (
          <button key={m} onClick={() => range.setMode(m)} data-testid={`schedule-view-${m}`}
            className={cn("rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors", range.mode === m ? "bg-navy text-white" : "text-muted-ink hover:text-navy")}>{m}</button>
        ))}
      </div>
      <button className={btn} onClick={() => range.shift(-1)} data-testid="schedule-prev" aria-label="Previous"><ChevronLeft className="size-4" /></button>
      <button className="rounded-lg border border-soft-border px-3 py-1.5 text-xs font-semibold text-navy hover:border-teal" onClick={range.today} data-testid="schedule-today">Today</button>
      <button className={btn} onClick={() => range.shift(1)} data-testid="schedule-next" aria-label="Next"><ChevronRight className="size-4" /></button>
      <span className="ml-1 text-sm font-semibold text-navy" data-testid="schedule-range-label">{label}</span>
    </div>
  );
}

function DoseRow({ d, actions }: { d: Dose; actions?: (d: Dose) => React.ReactNode }) {
  const id = `${d.schedule_id.slice(0, 8)}-${d.date}-${d.time.replace(":", "")}`;
  return (
    <li data-testid={`dose-${id}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-soft-border bg-white px-4 py-3">
      <span className="flex w-16 items-center gap-1 font-mono text-sm font-semibold text-navy"><Clock className="size-3.5 text-teal" />{d.time}</span>
      <span className="min-w-[160px] flex-1">
        <span className="block text-sm font-semibold text-navy">{d.medication_name}</span>
        <span className="block text-xs text-muted-ink">{d.dosage ?? "Dose as prescribed"} · {d.rx_number}</span>
      </span>
      <span className="text-right">
        <DoseBadge status={d.status} testId={`dose-status-${id}`} />
        {d.marked_at && <span className="mt-0.5 block text-[11px] text-muted-ink">marked {formatDateTime(d.marked_at)}{d.marked_by_role ? ` by ${d.marked_by_role}` : ""}</span>}
      </span>
      {actions?.(d)}
    </li>
  );
}

export function ScheduleCalendar({ data, start, days, actions }: { data?: SchedulePayload; start: Date; days: number; actions?: (d: Dose) => React.ReactNode }) {
  if (!data) return null;
  const cols = Array.from({ length: days }, (_, i) => ymd(addDays(start, i)));
  if (days === 1) {
    const list = data.doses.filter((d) => d.date === cols[0]);
    return list.length ? <ul className="space-y-2" data-testid="schedule-day-list">{list.map((d) => <DoseRow key={`${d.schedule_id}${d.date}${d.time}`} d={d} actions={actions} />)}</ul>
      : <EmptyState message="No medicines scheduled for this day." testId="schedule-day-empty" />;
  }
  return (
    <div className="grid gap-3 md:grid-cols-7" data-testid="schedule-week-grid">
      {cols.map((c) => {
        const list = data.doses.filter((d) => d.date === c);
        return (
          <div key={c} className="rounded-xl border border-soft-border bg-page/60 p-2.5" data-testid={`schedule-week-day-${c}`}>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-ink">{format(parseISO(c), "EEE d")}</p>
            {list.length === 0 && <p className="text-xs text-[#9FB3C8]">—</p>}
            <ul className="space-y-1.5">
              {list.map((d) => (
                <li key={`${d.schedule_id}${d.time}`} className="rounded-lg bg-white p-2 text-xs shadow-sm">
                  <span className="font-mono font-semibold text-navy">{d.time}</span> <span className="text-navy">{d.medication_name}</span>
                  <div className="mt-1"><DoseBadge status={d.status} short /></div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export function AdherenceSummary({ data }: { data?: SchedulePayload }) {
  const s = data?.summary;
  const items = [
    { k: "adherence", label: "Adherence", v: s?.adherence_percent == null ? "—" : `${s.adherence_percent}%` },
    { k: "taken", label: "Taken", v: s?.taken ?? 0 },
    { k: "skipped", label: "Skipped", v: s?.skipped ?? 0 },
    { k: "missed", label: "Missed", v: s?.missed ?? 0 },
    { k: "unconfirmed", label: "Missed — unconfirmed", v: s?.missed_unconfirmed ?? 0 },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="adherence-summary">
      {items.map((i) => (
        <div key={i.k} className="rounded-xl border border-soft-border bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-ink">{i.label}</p>
          <p className="mt-1 font-heading text-2xl font-bold text-navy" data-testid={`adherence-${i.k}`}>{i.v}</p>
        </div>
      ))}
    </div>
  );
}

export function HistoryPanel({ data }: { data?: SchedulePayload }) {
  return (
    <Panel title="Medication history" testId="medication-history-panel">
      {!data?.history.length ? <EmptyState message="No doses have been marked yet." testId="history-empty" /> : (
        <ul className="divide-y divide-soft-border">
          {data.history.map((h, i) => (
            <li key={i} data-testid={`history-row-${i}`} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
              <span className="min-w-[140px] flex-1 font-semibold text-navy">{h.medication_name}</span>
              <span className="font-mono text-xs text-muted-ink">{h.date} {h.time}</span>
              <DoseBadge status={h.status} />
              <span className="text-xs text-muted-ink">marked {formatDateTime(h.marked_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export const SYNC_NOTE = "Doses are set by your doctor's approved prescription. Times shown in your local time zone.";
