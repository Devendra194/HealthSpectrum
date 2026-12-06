import { Link } from "react-router-dom";
import { BellRing } from "lucide-react";
import { useSchedule } from "@/lib/medSchedule";

export function ReminderBanner() {
  const today = new Date();
  const q = useSchedule("/medicine-schedule/me", today, 1);
  const p = q.data?.preferences;
  if (!q.data || !p?.enabled) return null;
  const now = Date.now();
  const soon = q.data.doses.filter((d) => d.status === "due" || (d.status === "upcoming" && new Date(d.scheduled_at).getTime() - now <= p.lead_minutes * 60_000));
  if (!soon.length) return null;
  return (
    <div data-testid="reminder-banner" className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-teal/30 bg-light-teal px-4 py-3 text-sm text-navy">
      <BellRing className="size-4 text-teal" />
      <span className="flex-1">
        <b>Medicine reminder:</b> {soon.map((d) => `${d.medication_name} at ${d.time}`).join(", ")}
        <span className="block text-xs text-muted-ink">In-app reminder only — shown while QHS is open. No push notification was sent.</span>
      </span>
      <Link to="/patient/medicine-schedule" data-testid="reminder-banner-link" className="rounded-lg bg-teal px-3 py-1.5 text-xs font-semibold text-white">Open schedule</Link>
    </div>
  );
}
