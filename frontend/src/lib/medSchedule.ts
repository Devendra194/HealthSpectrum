import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { apiGet } from "@/lib/api";

export type DoseStatus = "taken" | "skipped" | "missed" | "missed_unconfirmed" | "due" | "upcoming";

export interface Dose {
  schedule_id: string; prescription_id: string; rx_number: string; medication_name: string;
  dosage: string | null; instructions: string | null; date: string; time: string; scheduled_at: string;
  status: DoseStatus; marked_at: string | null; marked_by_role: string | null;
}
export interface Schedule {
  schedule_id: string; prescription_id: string; rx_number: string; medication_name: string; dosage: string | null;
  instructions: string | null; times: string[]; start_date: string; end_date: string | null; status: string; updated_at: string | null;
}
export interface ReminderPrefs { enabled: boolean; lead_minutes: number; missed_window_minutes: number }
export interface SchedulePayload {
  patient_id: string; start: string; days: number; timezone: string; now: string;
  schedules: Schedule[]; doses: Dose[]; upcoming: Dose[];
  history: { medication_name: string; date: string; time: string; status: DoseStatus; marked_at: string }[];
  summary: { taken: number; skipped: number; missed: number; missed_unconfirmed: number; adherence_percent: number | null; total_past: number };
  preferences: ReminderPrefs;
}

export const localTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export const ymd = (d: Date) => format(d, "yyyy-MM-dd");

export function useSchedule(path: string, start: Date, days: number, enabled = true) {
  const qs = `start=${ymd(start)}&days=${days}&tz=${encodeURIComponent(localTz())}`;
  return useQuery({
    queryKey: ["medicine-schedule", path, ymd(start), days],
    queryFn: () => apiGet<SchedulePayload>(`${path}?${qs}`),
    refetchInterval: 30_000,
    enabled,
  });
}

export const STATUS_LABEL: Record<DoseStatus, string> = {
  taken: "Taken", skipped: "Skipped", missed: "Missed", missed_unconfirmed: "Missed — unconfirmed", due: "Due now", upcoming: "Upcoming",
};
