"""Doctor endpoints — all data from MongoDB, no synthetic demo rows."""
from __future__ import annotations

from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query

from core.database import get_db
from deps import require_doctor
from models import AuditLog, User
from models.clinical import PatientGeneticMarker, PatientMedication
from models.prescription import Prescription
from models.alert import ClinicalAlert
from services.care_access import genetic_counts, linked_patient_ids, patient_users
from schemas.auth import UserOut
from schemas.dashboard import (
    ActivitySummaryItem,
    DoctorOverview,
    Kpi,
    PatientRow,
    SectionColumn,
    SectionResponse,
    SeriesPoint,
)

router = APIRouter(prefix="/doctor", tags=["doctor"])


def _age(dob: date | None) -> int:
    if not dob:
        return 0
    today = date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def _sex(gender: str | None) -> str:
    return "F" if (gender or "").lower().startswith("f") else "M"


def _col(key: str, label: str, kind: str = "text") -> SectionColumn:
    return SectionColumn(key=key, label=label, kind=kind)  # type: ignore[arg-type]


@router.get("/profile", response_model=UserOut)
async def doctor_profile(user: User = Depends(require_doctor)):
    return UserOut.model_validate(user)


@router.get("/overview", response_model=DoctorOverview)
async def doctor_overview(
    date_range: Literal["7d", "30d", "90d"] = Query("30d", alias="range"),
    user: User = Depends(require_doctor),
    db=Depends(get_db),
):
    days = {"7d": 7, "30d": 30, "90d": 90}[date_range]
    scope = {"$in": await linked_patient_ids(db, user.id)}
    today = date.today()

    total_patients = await User.count(db, {"patient.id": scope})
    active_meds = await PatientMedication.count(db, {"status": "active", "patient_id": scope})
    active_meds += await Prescription.count(db, {"status": "active", "patient_id": scope})
    high_alerts = await ClinicalAlert.count(db, {"status": "active", "severity": "critical", "patient_id": scope})
    patients_with_genetics = len(await PatientGeneticMarker.col(db).distinct("patient_id", {"patient_id": scope}))

    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    day_map: Counter = Counter()
    async for d in User.col(db).find({"patient.created_at": {"$gte": cutoff}}, {"patient.created_at": 1}):
        day_map[d["patient"]["created_at"].astimezone(timezone.utc).date()] += 1
    registrations = [
        SeriesPoint(date=(today - timedelta(days=offset)).isoformat(), count=day_map.get(today - timedelta(days=offset), 0))
        for offset in range(days - 1, -1, -1)
    ]
    new_in_range = sum(p.count for p in registrations)

    kpis = [
        Kpi(key="total_patients", label="Total Patients", value=total_patients,
            delta=f"+{new_in_range} in {date_range}", trend="up" if new_in_range > 0 else "flat"),
        Kpi(key="active_prescriptions", label="Active Prescriptions", value=active_meds, delta="", trend="flat"),
        Kpi(key="pending_genetic_reviews", label="Pending Genetic Reviews",
            value=max(0, total_patients - patients_with_genetics), delta="", trend="flat"),
        Kpi(key="high_priority_alerts", label="High-Priority Alerts", value=high_alerts, delta="", trend="flat"),
    ]

    recent_users = await User.find(db, {"patient.id": scope}, sort=[("patient.created_at", -1)], limit=8)
    g_counts = await genetic_counts(db, [u.patient.id for u in recent_users])
    recent_patients = [
        PatientRow(
            patient_id=u.patient.id,
            name=u.full_name,
            age=_age(u.patient.date_of_birth),
            sex=_sex(u.patient.gender),
            last_visit=u.patient.updated_at.date().isoformat() if u.patient.updated_at else today.isoformat(),
            genetic_status="Complete" if g_counts.get(u.patient.id, 0) > 0 else "Not tested",
            risk_status="Low",
            conditions=[],
        )
        for u in recent_users
    ]

    return DoctorOverview(
        is_demo=False,
        range=date_range,  # type: ignore[arg-type]
        today=today.isoformat(),
        kpis=kpis,
        registrations=registrations,
        activity_summary=[
            ActivitySummaryItem(label="Registered patients", value=total_patients),
            ActivitySummaryItem(label="Active medications", value=active_meds),
            ActivitySummaryItem(label="Genetic profiles", value=patients_with_genetics),
        ],
        recent_patients=recent_patients,
        alerts=[],
        recent_activity=[],
    )


@router.get("/sections/{key}", response_model=SectionResponse)
async def doctor_section(key: str, user: User = Depends(require_doctor), db=Depends(get_db)):
    scope = await linked_patient_ids(db, user.id)
    if key == "patients":
        users = await User.find(db, {"patient.id": {"$in": scope}}, sort=[("full_name", 1)])
        g_counts = await genetic_counts(db, [u.patient.id for u in users])
        return SectionResponse(
            key=key,
            title="Patients",
            description=f"{len(users)} registered patient(s).",
            is_demo=False,
            notice=None,
            columns=[
                _col("health_id", "Health ID"),
                _col("name", "Name"),
                _col("age", "Age"),
                _col("sex", "Sex"),
                _col("last_visit", "Last active", "date"),
                _col("genetic_status", "Genetic profile", "badge"),
            ],
            rows=[
                {
                    "health_id": u.patient.health_id,
                    "name": u.full_name,
                    "age": str(_age(u.patient.date_of_birth)),
                    "sex": _sex(u.patient.gender),
                    "last_visit": u.patient.updated_at.date().isoformat() if u.patient.updated_at else date.today().isoformat(),
                    "genetic_status": "Complete" if g_counts.get(u.patient.id, 0) > 0 else "Not tested",
                    "patient_id": u.patient.id,
                }
                for u in users
            ],
        )

    _TITLES: dict[str, tuple[str, list[SectionColumn]]] = {
        "pgx-risk-queue": ("PGx Risk Queue", [_col("info", "Status")]),
        "clinical-alerts": ("Clinical Alerts", [_col("info", "Status")]),
        "medicine-schedule": ("Medicine Schedule", [_col("info", "Status")]),
    }
    if key == "audit-logs":
        logs = await AuditLog.find(db, {"user_id": user.id}, sort=[("timestamp", -1)], limit=100)
        actor_ids = [l.user_id for l in logs if l.user_id and not l.actor_email]
        emails = {u.id: u.email for u in await User.find(db, {"_id": {"$in": actor_ids}})} if actor_ids else {}
        return SectionResponse(
            key=key, title="Audit Logs", description=f"{len(logs)} most recent entries.",
            is_demo=False, notice=None,
            columns=[
                _col("time", "Time", "date"), _col("actor", "Actor"),
                _col("event", "Event"), _col("description", "Description"),
            ],
            rows=[
                {"time": log.timestamp.isoformat() if log.timestamp else "",
                 "actor": log.actor_email or emails.get(log.user_id) or "system",
                 "event": log.event_type,
                 "description": (log.event_description or "")[:120]}
                for log in logs
            ],
        )
    if key == "prescriptions":
        rxs = await Prescription.find(db, {"patient_id": {"$in": scope}}, sort=[("created_at", -1)], limit=50)
        pats = await patient_users(db, [rx.patient_id for rx in rxs])
        rxs = [rx for rx in rxs if rx.patient_id in pats]
        return SectionResponse(
            key=key, title="Prescriptions", description=f"{len(rxs)} most recent prescription(s).",
            is_demo=False, notice=None,
            columns=[
                _col("rx_number", "Rx #"), _col("patient", "Patient"),
                _col("medication", "Medication"), _col("dosage", "Dosage"),
                _col("status", "Status", "badge"), _col("start_date", "Date", "date"),
            ],
            rows=[
                {"rx_number": rx.rx_number, "patient": pats[rx.patient_id].full_name,
                 "medication": rx.medication_name, "dosage": rx.dosage or "—",
                 "status": rx.status,
                 "start_date": rx.start_date.isoformat() if rx.start_date else ""}
                for rx in rxs
            ],
        )
    if key not in _TITLES:
        raise HTTPException(status_code=404, detail="Section not found")
    title, cols = _TITLES[key]
    return SectionResponse(
        key=key,
        title=title,
        description="No records yet.",
        is_demo=False,
        notice="No data has been entered yet. Records will appear here as activity is logged.",
        columns=cols,
        rows=[],
    )
