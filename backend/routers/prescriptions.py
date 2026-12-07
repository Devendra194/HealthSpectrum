"""Prescription CRUD endpoints."""
from __future__ import annotations

from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pymongo.errors import DuplicateKeyError

from core.database import get_db
from deps import require_doctor
from models import User
from models.prescription import Prescription
from schemas.prescription import PrescriptionCreate, PrescriptionOut, PrescriptionUpdate
from services.audit_service import record_audit
from services.care_access import get_patient_user, is_linked, linked_patient_ids
from services.schedule_service import clean_times, sync_schedule

router = APIRouter(prefix="/prescriptions", tags=["prescriptions"])


async def _gen_rx_number(db) -> str:
    year = datetime.now(timezone.utc).year
    count = await Prescription.count(db)
    return f"QHS-RX-{year}-{count + 1:04d}"


async def _to_out(rx: Prescription, db) -> PrescriptionOut:
    pat_user = await get_patient_user(db, rx.patient_id)
    doc_user = await User.get(db, rx.doctor_id)
    return PrescriptionOut(
        id=rx.id,
        rx_number=rx.rx_number,
        patient_id=rx.patient_id,
        patient_name=pat_user.full_name if pat_user else "Unknown",
        doctor_id=rx.doctor_id,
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


@router.get("", response_model=list[PrescriptionOut])
async def list_all_prescriptions(status: str | None = None, db=Depends(get_db), doctor: User = Depends(require_doctor)):
    q: dict = {"patient_id": {"$in": await linked_patient_ids(db, doctor.id)}}
    if status:
        q["status"] = status
    return [await _to_out(rx, db) for rx in await Prescription.find(db, q, sort=[("created_at", -1)])]


@router.get("/patients/{patient_id}", response_model=list[PrescriptionOut])
async def list_patient_prescriptions(patient_id: str, db=Depends(get_db), doctor: User = Depends(require_doctor)):
    if not await is_linked(db, doctor.id, patient_id) or not await get_patient_user(db, patient_id):
        raise HTTPException(status_code=404, detail="Patient not found")
    rxs = await Prescription.find(db, {"patient_id": patient_id}, sort=[("created_at", -1)])
    return [await _to_out(rx, db) for rx in rxs]


@router.post("/patients/{patient_id}", response_model=PrescriptionOut, status_code=201)
async def create_prescription(patient_id: str, body: PrescriptionCreate, db=Depends(get_db),
                              doctor: User = Depends(require_doctor)):
    if not await is_linked(db, doctor.id, patient_id) or not await get_patient_user(db, patient_id):
        raise HTTPException(status_code=404, detail="Patient not found")

    for _ in range(5):  # retry on a concurrent Rx-number collision
        rx = Prescription(
            rx_number=await _gen_rx_number(db),
            patient_id=patient_id,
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
        try:
            await rx.insert(db)
            break
        except DuplicateKeyError:
            continue
    else:
        raise HTTPException(status_code=409, detail="Could not allocate a prescription number. Please retry.")
    await sync_schedule(db, rx, doctor)
    await record_audit(db, event_type="prescription.created",
                       description=f"Prescription {rx.rx_number} issued; medicine schedule generated", actor=doctor)
    return await _to_out(rx, db)


@router.patch("/{rx_id}", response_model=PrescriptionOut)
async def update_prescription(rx_id: str, body: PrescriptionUpdate, db=Depends(get_db),
                              doctor: User = Depends(require_doctor)):
    rx = await Prescription.find_one(db, {"_id": rx_id, "patient_id": {"$in": await linked_patient_ids(db, doctor.id)}})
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

    await rx.save(db)
    await sync_schedule(db, rx, doctor, times, rederive=rederive)
    await record_audit(db, event_type="prescription.updated",
                       description=f"Prescription {rx.rx_number} updated" + (f"; schedule times set to {', '.join(times)}" if times else ""),
                       actor=doctor, new_status=rx.status)
    return await _to_out(rx, db)
