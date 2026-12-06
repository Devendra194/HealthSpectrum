"""Patient-only endpoints. Every route resolves the patient from the access token (never from a client-supplied id)."""
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from deps import require_patient
from models import User
from models.care_link import CareLink
from models.prescription import Prescription
from services.audit_service import record_audit
from routers.clinical import _build_profile
from routers.prescriptions import _to_out
from schemas.clinical import PatientProfileOut
from schemas.prescription import PrescriptionOut
from schemas.auth import UserOut
from schemas.dashboard import PatientOverview, SectionResponse
from services import demo_data

router = APIRouter(prefix="/patient", tags=["patient"])


@router.get("/profile", response_model=UserOut)
async def patient_profile(user: User = Depends(require_patient)):
    return UserOut.model_validate(user)


@router.get("/overview", response_model=PatientOverview)
async def patient_overview(user: User = Depends(require_patient)):
    return demo_data.patient_overview(user)


def _own(user: User):
    if user.patient is None:
        raise HTTPException(status_code=404, detail="Patient profile not found")
    return user.patient


@router.get("/clinical-profile", response_model=PatientProfileOut)
async def my_clinical_profile(db: AsyncSession = Depends(get_db), user: User = Depends(require_patient)):
    return await _build_profile(db, _own(user), user)


@router.get("/prescriptions", response_model=list[PrescriptionOut])
async def my_prescriptions(db: AsyncSession = Depends(get_db), user: User = Depends(require_patient)):
    rxs = (await db.scalars(select(Prescription).where(Prescription.patient_id == _own(user).id)
                            .order_by(Prescription.created_at.desc()))).all()
    return [await _to_out(rx, db) for rx in rxs]


@router.get("/care-requests")
async def my_care_requests(db: AsyncSession = Depends(get_db), user: User = Depends(require_patient)):
    rows = (await db.execute(
        select(CareLink, User).join(User, User.id == CareLink.doctor_id)
        .where(CareLink.patient_id == _own(user).id, CareLink.status == "pending").order_by(CareLink.requested_at.desc())
    )).all()
    return [{"id": str(l.id), "doctor_name": d.full_name, "requested_at": l.requested_at.isoformat() if l.requested_at else None}
            for l, d in rows]


class CareDecision(BaseModel):
    approve: bool


@router.post("/care-requests/{link_id}")
async def respond_care_request(link_id: str, body: CareDecision, db: AsyncSession = Depends(get_db), user: User = Depends(require_patient)):
    try:
        lid = uuid.UUID(link_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Request not found")
    link = await db.scalar(select(CareLink).where(CareLink.id == lid, CareLink.patient_id == _own(user).id))
    if not link or link.status != "pending":
        raise HTTPException(status_code=404, detail="Request not found")
    link.status = "approved" if body.approve else "declined"
    link.responded_at = datetime.now(timezone.utc)
    record_audit(db, event_type=f"care_link.{link.status}", description=f"Patient {link.status} a doctor access request", actor=user)
    await db.commit()
    return {"id": str(link.id), "status": link.status}


@router.get("/sections/{key}", response_model=SectionResponse)
async def patient_section(key: str, user: User = Depends(require_patient)):
    section = demo_data.patient_section(key)
    if section is None:
        raise HTTPException(status_code=404, detail="Section not found")
    return section
