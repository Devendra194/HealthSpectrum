"""Generate schedules from prescriptions and build the shared schedule payload for both portals."""
from __future__ import annotations

import re
import uuid
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models import User
from models.medication_schedule import DoseLog, MedicationSchedule, ReminderPreference
from models.prescription import Prescription

TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

_FREQ = [
    (r"\b(qid|four times|4 ?x|every 6 ?h)", ["08:00", "12:00", "16:00", "20:00"]),
    (r"\b(tid|tds|three times|3 ?x|every 8 ?h)", ["08:00", "14:00", "20:00"]),
    (r"\b(bid|bd|twice|two times|2 ?x|every 12 ?h)", ["08:00", "20:00"]),
    (r"\b(bedtime|night|nightly|hs|evening)", ["21:00"]),
]


def default_times(rx: Prescription) -> list[str]:
    text = f"{rx.dosage or ''} {rx.instructions or ''}".lower()
    for pattern, times in _FREQ:
        if re.search(pattern, text):
            return times
    return ["08:00"]


def clean_times(times: list[str]) -> list[str]:
    out = sorted({t.strip() for t in times})
    if not out or any(not TIME_RE.match(t) for t in out):
        raise ValueError("Times must be HH:MM (24h) and at least one is required")
    return out


def times_for(s: MedicationSchedule, d: date) -> list[str]:
    """Timings in effect on day d (later changes never rewrite earlier days)."""
    current = s.times
    for entry in sorted(s.time_history or [], key=lambda e: e["from"], reverse=True):
        if d.isoformat() >= entry["from"]:
            return entry["times"]
        current = entry["times"]
    return current if s.time_history else s.times


async def sync_schedule(db: AsyncSession, rx: Prescription, actor: User | None, times: list[str] | None = None,
                        rederive: bool = False) -> MedicationSchedule:
    """Create or update the schedule for a prescription. Only called from prescription create/update."""
    sched = await db.scalar(select(MedicationSchedule).where(MedicationSchedule.prescription_id == rx.id))
    if sched is None:
        sched = MedicationSchedule(id=uuid.uuid4(), prescription_id=rx.id, patient_id=rx.patient_id,
                                   times=times or default_times(rx), start_date=rx.start_date or date.today())
        db.add(sched)
    else:
        new = times or (default_times(rx) if rederive else None)
        if new and new != sched.times:
            hist = list(sched.time_history or [{"from": sched.start_date.isoformat(), "times": sched.times}])
            today = date.today().isoformat()
            hist = [e for e in hist if e["from"] < today] + [{"from": today, "times": new}]
            sched.time_history = hist
            sched.times = new
    sched.end_date = rx.end_date
    sched.status = "active" if rx.status == "active" else "inactive"
    sched.updated_by = actor.id if actor else None
    return sched


async def ensure_schedules(db: AsyncSession, patient_id: uuid.UUID) -> None:
    """Backfill schedules for active prescriptions issued before schedules existed."""
    rxs = (await db.scalars(select(Prescription).where(Prescription.patient_id == patient_id))).all()
    existing = set((await db.scalars(
        select(MedicationSchedule.prescription_id).where(MedicationSchedule.patient_id == patient_id))).all())
    missing = [rx for rx in rxs if rx.id not in existing and rx.status == "active"]
    for rx in missing:
        await sync_schedule(db, rx, None)
    if missing:
        await db.commit()


async def get_prefs(db: AsyncSession, patient_id: uuid.UUID) -> ReminderPreference:
    pref = await db.get(ReminderPreference, patient_id)
    return pref or ReminderPreference(patient_id=patient_id, enabled=True, lead_minutes=30, missed_window_minutes=120)


def resolve_tz(tz: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(tz or "UTC")
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("UTC")


def _prefs_out(p: ReminderPreference) -> dict:
    return {"enabled": p.enabled, "lead_minutes": p.lead_minutes, "missed_window_minutes": p.missed_window_minutes}


async def build_payload(db: AsyncSession, patient_id: uuid.UUID, start: date, days: int, tz: str | None) -> dict:
    await ensure_schedules(db, patient_id)
    zone = resolve_tz(tz)
    now = datetime.now(zone)
    prefs = await get_prefs(db, patient_id)
    window = timedelta(minutes=prefs.missed_window_minutes)
    end = start + timedelta(days=days - 1)

    rows = (await db.execute(
        select(MedicationSchedule, Prescription).join(Prescription, Prescription.id == MedicationSchedule.prescription_id)
        .where(MedicationSchedule.patient_id == patient_id).order_by(Prescription.medication_name)
    )).all()
    rx_by_sched = {s.id: rx for s, rx in rows}
    logs = (await db.scalars(select(DoseLog).where(
        DoseLog.patient_id == patient_id, DoseLog.dose_date >= start, DoseLog.dose_date <= end))).all()
    log_map = {(l.schedule_id, l.dose_date, l.dose_time): l for l in logs}
    marker_ids = {l.marked_by for l in logs if l.marked_by}
    roles = {u.id: u.role.value for u in (await db.scalars(select(User).where(User.id.in_(marker_ids)))).all()} if marker_ids else {}

    def dose(s: MedicationSchedule, d: date, t: str, log: DoseLog | None) -> dict:
        rx = rx_by_sched[s.id]
        slot = datetime.combine(d, datetime.strptime(t, "%H:%M").time(), tzinfo=zone)
        if log:
            status = log.status
        elif now > slot + window:
            status = "missed_unconfirmed"
        elif now >= slot:
            status = "due"
        else:
            status = "upcoming"
        return {"schedule_id": str(s.id), "prescription_id": str(rx.id), "rx_number": rx.rx_number,
                "medication_name": rx.medication_name, "dosage": rx.dosage, "instructions": rx.instructions,
                "date": d.isoformat(), "time": t, "scheduled_at": slot.isoformat(), "status": status,
                "marked_at": log.marked_at.isoformat() if log else None,
                "marked_by_role": roles.get(log.marked_by) if log else None}

    def slots(days_list: list[date]) -> list[dict]:
        out = []
        for d in days_list:
            for s, _rx in rows:
                if s.status != "active" or d < s.start_date or (s.end_date and d > s.end_date):
                    continue
                for t in times_for(s, d):
                    out.append(dose(s, d, t, log_map.get((s.id, d, t))))
        return out

    doses = slots([start + timedelta(days=i) for i in range(days)])
    seen = {(x["schedule_id"], x["date"], x["time"]) for x in doses}
    for key, log in log_map.items():
        if (str(key[0]), key[1].isoformat(), key[2]) not in seen and key[0] in rx_by_sched:
            doses.append(dose(next(s for s, _ in rows if s.id == key[0]), key[1], key[2], log))
    doses.sort(key=lambda x: (x["date"], x["time"], x["medication_name"]))

    past = [x for x in doses if x["status"] not in ("upcoming", "due")]
    counts = {k: sum(1 for x in past if x["status"] == k) for k in ("taken", "skipped", "missed", "missed_unconfirmed")}
    adherence = round(100 * counts["taken"] / len(past)) if past else None

    hist_logs = (await db.scalars(select(DoseLog).where(DoseLog.patient_id == patient_id)
                                  .order_by(DoseLog.marked_at.desc()).limit(50))).all()
    history = [{"medication_name": rx_by_sched[l.schedule_id].medication_name if l.schedule_id in rx_by_sched else "—",
                "date": l.dose_date.isoformat(), "time": l.dose_time, "status": l.status,
                "marked_at": l.marked_at.isoformat()} for l in hist_logs]

    today_local = now.date()
    up_days = [today_local, today_local + timedelta(days=1)]
    up_logs = (await db.scalars(select(DoseLog).where(
        DoseLog.patient_id == patient_id, DoseLog.dose_date.in_(up_days)))).all()
    log_map.update({(l.schedule_id, l.dose_date, l.dose_time): l for l in up_logs})
    upcoming = sorted([x for x in slots(up_days) if x["status"] in ("upcoming", "due")
                       and datetime.fromisoformat(x["scheduled_at"]) <= now + timedelta(hours=24)],
                      key=lambda x: x["scheduled_at"])[:10]
    return {
        "patient_id": str(patient_id), "start": start.isoformat(), "days": days, "timezone": str(zone),
        "now": now.isoformat(),
        "schedules": [{"schedule_id": str(s.id), "prescription_id": str(rx.id), "rx_number": rx.rx_number,
                       "medication_name": rx.medication_name, "dosage": rx.dosage, "instructions": rx.instructions,
                       "times": s.times, "start_date": s.start_date.isoformat(),
                       "end_date": s.end_date.isoformat() if s.end_date else None, "status": s.status,
                       "updated_at": s.updated_at.isoformat() if s.updated_at else None} for s, rx in rows],
        "doses": doses, "upcoming": upcoming, "history": history,
        "summary": {**counts, "adherence_percent": adherence, "total_past": len(past)},
        "preferences": _prefs_out(prefs),
    }
