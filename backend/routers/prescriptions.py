"""Prescription CRUD endpoints."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from deps import require_doctor
from models import Patient, User
from models.prescription import Prescription
from schemas.prescription import PrescriptionCreate, PrescriptionOut, PrescriptionUpdate
from services.audit_service import record_audit
from services.care_access import linked_patient_ids
from services.schedule_service import clean_times, sync_schedule

router = APIRouter(prefix="/prescriptions", tags=["prescriptions"])


def _age_or_blank(pat: Patient) -> str:
    if not pat.date_of_birth:
        return "—"
    today = date.today()
    age = today.year - pat.date_of_birth.year - (
        (today.month, today.day) < (pat.date_of_birth.month, pat.date_of_birth.day)
    )
    return str(age)


async def _gen_rx_number(db: AsyncSession) -> str:
    year = datetime.now(timezone.utc).year
    count = await db.scalar(select(func.count()).select_from(Prescription)) or 0
    return f"QHS-RX-{year}-{count + 1:04d}"


async def _to_out(rx: Prescription, db: AsyncSession) -> PrescriptionOut:
    pat = await db.scalar(select(Patient).where(Patient.id == rx.patient_id))
    pat_user = await db.scalar(select(User).where(User.id == pat.user_id)) if pat else None
    doc_user = await db.scalar(select(User).where(User.id == rx.doctor_id))
    return PrescriptionOut(
        id=str(rx.id),
        rx_number=rx.rx_number,
        patient_id=str(rx.patient_id),
        patient_name=pat_user.full_name if pat_user else "Unknown",
        doctor_id=str(rx.doctor_id),
        doctor_name=doc_user.full_name if doc_user else "Unknown",
        medication_name=rx.medication_name,
        dosage=rx.dosage,
        instructions=rx.instructions,
        start_date=rx.start_date.isoformat() if rx.start_date else None,
        end_date=rx.end_date.isoformat() if rx.end_date else None,
        refills_allowed=rx.refills_allowed,
        refills_remaining=rx.refills_remaining,
        status=rx.status,
        notes=rx.notes,
        created_at=rx.created_at.isoformat(),
    )


# ── All prescriptions (doctor view) ──────────────────────────────────────────

@router.get("", response_model=list[PrescriptionOut])
async def list_all_prescriptions(
    status: str | None = None,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    q = select(Prescription).where(Prescription.patient_id.in_(linked_patient_ids(doctor.id))).order_by(Prescription.created_at.desc())
    if status:
        q = q.where(Prescription.status == status)
    rxs = (await db.scalars(q)).all()
    result = []
    for rx in rxs:
        result.append(await _to_out(rx, db))
    return result


# ── Per-patient prescriptions ─────────────────────────────────────────────────

@router.get("/patients/{patient_id}", response_model=list[PrescriptionOut])
async def list_patient_prescriptions(
    patient_id: str,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    try:
        pid = uuid.UUID(patient_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Patient not found")

    pat = await db.scalar(select(Patient).where(Patient.id == pid, Patient.id.in_(linked_patient_ids(doctor.id))))
    if not pat:
        raise HTTPException(status_code=404, detail="Patient not found")

    rxs = (await db.scalars(
        select(Prescription).where(Prescription.patient_id == pid)
        .order_by(Prescription.created_at.desc())
    )).all()
    result = []
    for rx in rxs:
        result.append(await _to_out(rx, db))
    return result


@router.post("/patients/{patient_id}", response_model=PrescriptionOut, status_code=201)
async def create_prescription(
    patient_id: str,
    body: PrescriptionCreate,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    try:
        pid = uuid.UUID(patient_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Patient not found")

    pat = await db.scalar(select(Patient).where(Patient.id == pid, Patient.id.in_(linked_patient_ids(doctor.id))))
    if not pat:
        raise HTTPException(status_code=404, detail="Patient not found")

    rx_number = await _gen_rx_number(db)
    rx = Prescription(
        id=uuid.uuid4(),
        rx_number=rx_number,
        patient_id=pid,
        doctor_id=doctor.id,
        medication_name=body.medication_name,
        dosage=body.dosage,
        instructions=body.instructions,
        start_date=body.start_date or date.today(),
        end_date=body.end_date,
        refills_allowed=body.refills_allowed,
        refills_remaining=body.refills_allowed,
        status="active",
        notes=body.notes,
    )
    db.add(rx)
    await db.flush()
    await sync_schedule(db, rx, doctor)
    record_audit(db, event_type="prescription.created", description=f"Prescription {rx_number} issued; medicine schedule generated", actor=doctor)
    await db.commit()
    await db.refresh(rx)
    return await _to_out(rx, db)


@router.patch("/{rx_id}", response_model=PrescriptionOut)
async def update_prescription(
    rx_id: str,
    body: PrescriptionUpdate,
    db: AsyncSession = Depends(get_db),
    doctor: User = Depends(require_doctor),
):
    try:
        rid = uuid.UUID(rx_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Prescription not found")

    rx = await db.scalar(select(Prescription).where(Prescription.id == rid, Prescription.patient_id.in_(linked_patient_ids(doctor.id))))
    if not rx:
        raise HTTPException(status_code=404, detail="Prescription not found")

    rederive = (body.dosage is not None and body.dosage != rx.dosage) or (body.instructions is not None and body.instructions != rx.instructions)
    if body.status is not None:
        if body.status not in ("active", "completed", "cancelled"):
            raise HTTPException(status_code=400, detail="Invalid status")
        rx.status = body.status
    if body.dosage is not None:
        rx.dosage = body.dosage
    if body.instructions is not None:
        rx.instructions = body.instructions
    if body.end_date is not None:
        rx.end_date = body.end_date
    if body.notes is not None:
        rx.notes = body.notes
    if body.refills_remaining is not None:
        rx.refills_remaining = max(0, body.refills_remaining)
    times = None
    if body.schedule_times is not None:
        try:
            times = clean_times(body.schedule_times)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    await sync_schedule(db, rx, doctor, times, rederive=rederive)
    record_audit(db, event_type="prescription.updated",
                 description=f"Prescription {rx.rx_number} updated" + (f"; schedule times set to {', '.join(times)}" if times else ""),
                 actor=doctor, new_status=rx.status)
    await db.commit()
    await db.refresh(rx)
    return await _to_out(rx, db)
