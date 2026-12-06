"""Role-protected dashboard endpoints.

Every route depends on require_role(...), so a patient can never reach doctor data and vice versa.
Data comes from services/demo_data.py (SYNTHETIC, `is_demo: true`) until the real modules exist.
"""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query

from deps import require_role
from models.user import User, UserRole
from schemas.dashboard import DashboardResponse, DoctorOverview, ModuleInfo, PatientOverview, SectionResponse
from services import demo_data

router = APIRouter(tags=["dashboard"])

require_doctor = require_role(UserRole.doctor)
require_patient = require_role(UserRole.patient)

DOCTOR_MODULES = [
    ModuleInfo(key="patient_management", title="Patient Management", description="Manage patient records, visits and care plans.", status="coming_soon"),
    ModuleInfo(key="genetic_analysis", title="Genetic Analysis", description="Review genomic reports and variant interpretations.", status="coming_soon"),
    ModuleInfo(key="prescriptions", title="Prescriptions", description="Create and track e-prescriptions.", status="coming_soon"),
    ModuleInfo(key="clinical_decision_support", title="Clinical Decision Support", description="Evidence-based guidance at the point of care.", status="coming_soon"),
]

PATIENT_MODULES = [
    ModuleInfo(key="genetic_analysis", title="My Genetic Insights", description="View your genetic reports shared by your doctor.", status="coming_soon"),
    ModuleInfo(key="prescriptions", title="My Prescriptions", description="See current and past prescriptions.", status="coming_soon"),
    ModuleInfo(key="medicine_reminders", title="Medicine Reminders", description="Never miss a dose with smart reminders.", status="coming_soon"),
]


@router.get("/doctor/dashboard", response_model=DashboardResponse)
async def doctor_dashboard(user: User = Depends(require_doctor)):
    return DashboardResponse(role="doctor", greeting=f"Welcome, Dr. {user.full_name.split()[0]}", modules=DOCTOR_MODULES)


@router.get("/patient/dashboard", response_model=DashboardResponse)
async def patient_dashboard(user: User = Depends(require_patient)):
    return DashboardResponse(role="patient", greeting=f"Welcome, {user.full_name.split()[0]}", modules=PATIENT_MODULES)


@router.get("/doctor/overview", response_model=DoctorOverview)
async def doctor_overview(
    range: Literal["7d", "30d", "90d"] = Query("30d"),
    user: User = Depends(require_doctor),
):
    return demo_data.doctor_overview(range)


@router.get("/doctor/sections/{key}", response_model=SectionResponse)
async def doctor_section(key: str, user: User = Depends(require_doctor)):
    section = demo_data.doctor_section(key)
    if section is None:
        raise HTTPException(status_code=404, detail="Section not found")
    return section


@router.get("/patient/overview", response_model=PatientOverview)
async def patient_overview(user: User = Depends(require_patient)):
    # Scoped to the signed-in patient only; profile completion reads their real account fields.
    return demo_data.patient_overview(user.full_name, user.email, user.phone)


@router.get("/patient/sections/{key}", response_model=SectionResponse)
async def patient_section(key: str, user: User = Depends(require_patient)):
    section = demo_data.patient_section(key)
    if section is None:
        raise HTTPException(status_code=404, detail="Section not found")
    return section
