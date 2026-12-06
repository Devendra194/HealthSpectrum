"""Patient-only endpoints. Every route resolves the patient from the access token (never from a client-supplied id)."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from deps import require_patient
from models import User
from models.prescription import Prescription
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


@router.get("/sections/{key}", response_model=SectionResponse)
async def patient_section(key: str, user: User = Depends(require_patient)):
    section = demo_data.patient_section(key)
    if section is None:
        raise HTTPException(status_code=404, detail="Section not found")
    return section
