"""Doctor endpoints — all data from PostgreSQL, no synthetic demo rows."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from deps import require_doctor
from models import AuditLog, Patient, User
from models.clinical import PatientGeneticMarker, PatientMedication
from models.prescription import Prescription
from models.alert import ClinicalAlert
from services.care_access import linked_patient_ids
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


def _col(key: str, label: str, kind: str = "text") -> SectionColumn:
    return SectionColumn(key=key, label=label, kind=kind)  # type: ignore[arg-type]


# ── Profile ────────────────────────────────────────────────────────────────

@router.get("/profile", response_model=UserOut)
async def doctor_profile(user: User = Depends(require_doctor)):
    return UserOut.model_validate(user)


# ── Overview (dashboard) ───────────────────────────────────────────────────

@router.get("/overview", response_model=DoctorOverview)
async def doctor_overview(
    date_range: Literal["7d", "30d", "90d"] = Query("30d", alias="range"),
    user: User = Depends(require_doctor),
    db: AsyncSession = Depends(get_db),
):
    days = {"7d": 7, "30d": 30, "90d": 90}[date_range]
    scope = linked_patient_ids(user.id)
    today = date.today()

    # Real counts
    total_patients = await db.scalar(select(func.count()).select_from(Patient).where(Patient.id.in_(scope))) or 0
    active_meds = await db.scalar(
        select(func.count()).select_from(PatientMedication).where(PatientMedication.status == "active", PatientMedication.patient_id.in_(scope))
    ) or 0
    active_meds += await db.scalar(
        select(func.count()).select_from(Prescription).where(Prescription.status == "active", Prescription.patient_id.in_(scope))
    ) or 0
    high_alerts = await db.scalar(
        select(func.count()).select_from(ClinicalAlert).where(
            ClinicalAlert.status == "active", ClinicalAlert.severity == "critical", ClinicalAlert.patient_id.in_(scope))
    ) or 0
    patients_with_genetics = await db.scalar(
        select(func.count(func.distinct(PatientGeneticMarker.patient_id))).where(PatientGeneticMarker.patient_id.in_(scope))
    ) or 0

    # Registrations per day for the chart (single query)
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    reg_rows = (await db.execute(
        select(
            func.date_trunc("day", Patient.created_at).label("day"),
            func.count().label("cnt"),
        )
        .where(Patient.created_at >= cutoff)
        .group_by("day")
        .order_by("day")
    )).all()
    day_map = {r.day.date(): r.cnt for r in reg_rows}
    registrations = [
        SeriesPoint(
            date=(today - timedelta(days=offset)).isoformat(),
            count=day_map.get(today - timedelta(days=offset), 0),
        )
        for offset in range(days - 1, -1, -1)
    ]
    new_in_range = sum(p.count for p in registrations)

    kpis = [
        Kpi(key="total_patients", label="Total Patients", value=total_patients,
            delta=f"+{new_in_range} in {date_range}", trend="up" if new_in_range > 0 else "flat"),
        Kpi(key="active_prescriptions", label="Active Prescriptions", value=active_meds,
            delta="", trend="flat"),
        Kpi(key="pending_genetic_reviews", label="Pending Genetic Reviews",
            value=max(0, total_patients - patients_with_genetics), delta="", trend="flat"),
        Kpi(key="high_priority_alerts", label="High-Priority Alerts", value=high_alerts, delta="", trend="flat"),
    ]

    # Recent patients (most recently registered)
    recent_rows = (await db.execute(
        select(Patient, User)
        .join(User, User.id == Patient.user_id)
        .where(Patient.id.in_(scope))
        .order_by(Patient.created_at.desc())
        .limit(8)
    )).all()

    recent_patients: list[PatientRow] = []
    for pat, usr in recent_rows:
        g_count = await db.scalar(
            select(func.count()).select_from(PatientGeneticMarker)
            .where(PatientGeneticMarker.patient_id == pat.id)
        ) or 0
        gender_raw = (pat.gender or "").lower()
        recent_patients.append(PatientRow(
            patient_id=str(pat.id),
            name=usr.full_name,
            age=_age(pat.date_of_birth),
            sex="F" if gender_raw.startswith("f") else "M",
            last_visit=pat.updated_at.date().isoformat() if pat.updated_at else today.isoformat(),
            genetic_status="Complete" if g_count > 0 else "Not tested",
            risk_status="Low",
            conditions=[],
        ))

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


# ── Section pages ───────────────────────────────────────────────────────────

@router.get("/sections/{key}", response_model=SectionResponse)
async def doctor_section(
    key: str,
    user: User = Depends(require_doctor),
    db: AsyncSession = Depends(get_db),
):
    if key == "patients":
        rows = (await db.execute(
            select(Patient, User)
            .join(User, User.id == Patient.user_id)
            .order_by(User.full_name)
        )).all()
        g_counts: dict[uuid.UUID, int] = {}
        for pat, _ in rows:
            g_counts[pat.id] = await db.scalar(
                select(func.count()).select_from(PatientGeneticMarker)
                .where(PatientGeneticMarker.patient_id == pat.id)
            ) or 0

        def to_sex(g: str | None) -> str:
            return "F" if (g or "").lower().startswith("f") else "M"

        return SectionResponse(
            key=key,
            title="Patients",
            description=f"{len(rows)} registered patient(s).",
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
                    "health_id": pat.health_id,
                    "name": usr.full_name,
                    "age": str(_age(pat.date_of_birth)),
                    "sex": to_sex(pat.gender),
                    "last_visit": pat.updated_at.date().isoformat() if pat.updated_at else date.today().isoformat(),
                    "genetic_status": "Complete" if g_counts[pat.id] > 0 else "Not tested",
                    "patient_id": str(pat.id),
                }
                for pat, usr in rows
            ],
        )

    # Other sections — no real data yet
    _TITLES: dict[str, tuple[str, list[SectionColumn]]] = {
        "pgx-risk-queue": ("PGx Risk Queue", [_col("info", "Status")]),
        "clinical-alerts": ("Clinical Alerts", [_col("info", "Status")]),
        "medicine-schedule": ("Medicine Schedule", [_col("info", "Status")]),
    }
    if key == "audit-logs":
        rows_raw = (await db.execute(
            select(AuditLog, User)
            .outerjoin(User, User.id == AuditLog.user_id)
            .order_by(AuditLog.timestamp.desc())
            .limit(100)
        )).all()
        return SectionResponse(
            key=key, title="Audit Logs", description=f"{len(rows_raw)} most recent entries.",
            is_demo=False, notice=None,
            columns=[
                _col("time", "Time", "date"), _col("actor", "Actor"),
                _col("event", "Event"), _col("description", "Description"),
            ],
            rows=[
                {"time": log.timestamp.isoformat() if log.timestamp else "",
                 "actor": log.actor_email or (usr.email if usr else "system"),
                 "event": log.event_type,
                 "description": (log.event_description or "")[:120]}
                for log, usr in rows_raw
            ],
        )
    if key == "prescriptions":
        rxs = (await db.execute(
            select(Prescription, Patient, User)
            .join(Patient, Patient.id == Prescription.patient_id)
            .join(User, User.id == Patient.user_id)
            .order_by(Prescription.created_at.desc())
            .limit(50)
        )).all()
        return SectionResponse(
            key=key, title="Prescriptions", description=f"{len(rxs)} most recent prescription(s).",
            is_demo=False, notice=None,
            columns=[
                _col("rx_number", "Rx #"), _col("patient", "Patient"),
                _col("medication", "Medication"), _col("dosage", "Dosage"),
                _col("status", "Status", "badge"), _col("start_date", "Date", "date"),
            ],
            rows=[
                {"rx_number": rx.rx_number, "patient": usr.full_name,
                 "medication": rx.medication_name, "dosage": rx.dosage or "—",
                 "status": rx.status,
                 "start_date": rx.start_date.isoformat() if rx.start_date else ""}
                for rx, _pat, usr in rxs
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
