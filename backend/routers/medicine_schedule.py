"""Medicine schedule endpoints. Patients act only on their own records; doctors read linked patients' schedules."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from core.database import get_db
from deps import require_doctor, require_patient
from models import Patient, User
from models.medication_schedule import DoseLog, MedicationSchedule, ReminderPreference
from services.care_access import is_linked
from services.schedule_service import build_payload, get_prefs, resolve_tz, times_for

router = APIRouter(prefix="/medicine-schedule", tags=["medicine-schedule"])


class MarkDose(BaseModel):
    schedule_id: str
    date: date
    time: str
    status: Literal["taken", "skipped", "missed"]


class PrefsIn(BaseModel):
    enabled: bool
    lead_minutes: int = Field(ge=0, le=240)
    missed_window_minutes: int = Field(ge=15, le=720)


def _own_patient(user: User) -> Patient:
    if user.patient is None:
        raise HTTPException(status_code=404, detail="Patient profile not found")
    return user.patient


def _start(start: date | None) -> date:
    return start or date.today()


@router.get("/me")
async def my_schedule(start: date | None = None, days: int = Query(7, ge=1, le=31), tz: str | None = None,
                      db=Depends(get_db), user: User = Depends(require_patient)):
    return await build_payload(db, _own_patient(user).id, _start(start), days, tz)


@router.post("/me/doses")
async def mark_dose(body: MarkDose, tz: str | None = None, db=Depends(get_db), user: User = Depends(require_patient)):
    pat = _own_patient(user)
    sched = await MedicationSchedule.find_one(db, {"_id": body.schedule_id, "patient_id": pat.id})
    if not sched:
        raise HTTPException(status_code=404, detail="Schedule not found")
    if sched.status != "active" or body.time not in times_for(sched, body.date) or body.date < sched.start_date \
            or (sched.end_date and body.date > sched.end_date):
        raise HTTPException(status_code=400, detail="This dose is not part of your current schedule")
    zone = resolve_tz(tz)
    slot = datetime.combine(body.date, datetime.strptime(body.time, "%H:%M").time(), tzinfo=zone)
    if slot - datetime.now(zone) > timedelta(hours=1):
        raise HTTPException(status_code=400, detail="You can only mark doses due within the next hour or earlier")
    log = await DoseLog.find_one(db, {"schedule_id": sched.id, "dose_date": body.date.isoformat(), "dose_time": body.time})
    if log is None:
        log = DoseLog(schedule_id=sched.id, patient_id=pat.id, dose_date=body.date, dose_time=body.time, status=body.status)
    log.status = body.status
    log.marked_at = datetime.now(timezone.utc)
    log.marked_by = user.id
    await log.save(db)
    return {"status": log.status, "marked_at": log.marked_at.isoformat()}


@router.get("/me/preferences")
async def my_prefs(db=Depends(get_db), user: User = Depends(require_patient)):
    p = await get_prefs(db, _own_patient(user).id)
    return {"enabled": p.enabled, "lead_minutes": p.lead_minutes, "missed_window_minutes": p.missed_window_minutes}


@router.put("/me/preferences")
async def save_prefs(body: PrefsIn, db=Depends(get_db), user: User = Depends(require_patient)):
    pid = _own_patient(user).id
    await ReminderPreference(id=pid, patient_id=pid, **body.model_dump()).save(db)
    return body.model_dump()


@router.get("/patients/{patient_id}")
async def patient_schedule(patient_id: str, start: date | None = None, days: int = Query(7, ge=1, le=31),
                           tz: str | None = None, db=Depends(get_db), doctor: User = Depends(require_doctor)):
    if not await is_linked(db, doctor.id, patient_id):
        raise HTTPException(status_code=404, detail="Patient not found")
    return await build_payload(db, patient_id, _start(start), days, tz)
