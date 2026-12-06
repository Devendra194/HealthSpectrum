"""Doctor endpoints. Profile is open to any signed-in doctor; clinical data requires a VERIFIED doctor."""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query

from deps import require_doctor, require_verified_doctor
from models import User
from schemas.auth import UserOut
from schemas.dashboard import DoctorOverview, SectionResponse
from services import demo_data

router = APIRouter(prefix="/doctor", tags=["doctor"])


@router.get("/profile", response_model=UserOut)
async def doctor_profile(user: User = Depends(require_doctor)):
    return UserOut.model_validate(user)


@router.get("/overview", response_model=DoctorOverview)
async def doctor_overview(range: Literal["7d", "30d", "90d"] = Query("30d"), user: User = Depends(require_verified_doctor)):
    return demo_data.doctor_overview(range)


@router.get("/sections/{key}", response_model=SectionResponse)
async def doctor_section(key: str, user: User = Depends(require_verified_doctor)):
    section = demo_data.doctor_section(key)
    if section is None:
        raise HTTPException(status_code=404, detail="Section not found")
    return section
