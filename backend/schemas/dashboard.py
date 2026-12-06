"""Dashboard schemas. Mirrored by hand in frontend/src/lib/types.ts."""
from typing import Literal

from pydantic import BaseModel


# ---- legacy summary endpoints (kept for compatibility) ----
class ModuleInfo(BaseModel):
    key: str
    title: str
    description: str
    status: Literal["coming_soon", "available"]


class DashboardResponse(BaseModel):
    role: Literal["doctor", "patient"]
    greeting: str
    modules: list[ModuleInfo]


# ---- shared ----
class Kpi(BaseModel):
    key: str
    label: str
    value: int
    delta: str
    trend: Literal["up", "down", "flat"]


class SeriesPoint(BaseModel):
    date: str  # YYYY-MM-DD
    count: int


class ActivityItem(BaseModel):
    id: str
    kind: str
    title: str
    detail: str
    time: str  # ISO datetime


# ---- doctor ----
class PatientRow(BaseModel):
    patient_id: str
    name: str
    age: int
    sex: Literal["F", "M"]
    last_visit: str  # YYYY-MM-DD
    genetic_status: Literal["Complete", "Pending review", "In progress", "Not tested"]
    risk_status: Literal["High", "Moderate", "Low"]
    conditions: list[str]


class ClinicalAlert(BaseModel):
    id: str
    severity: Literal["critical", "warning", "info"]
    title: str
    detail: str
    patient_id: str
    time: str


class ActivitySummaryItem(BaseModel):
    label: str
    value: int


class DoctorOverview(BaseModel):
    is_demo: bool
    range: Literal["7d", "30d", "90d"]
    today: str
    kpis: list[Kpi]
    registrations: list[SeriesPoint]
    activity_summary: list[ActivitySummaryItem]
    recent_patients: list[PatientRow]
    alerts: list[ClinicalAlert]
    recent_activity: list[ActivityItem]


# ---- patient ----
class ProfileCompletion(BaseModel):
    percent: int
    completed: list[str]
    missing: list[str]


class MedicineDose(BaseModel):
    id: str
    time: str  # HH:MM
    medicine: str
    instructions: str
    status: Literal["taken", "skipped", "pending"]


class GeneticMarker(BaseModel):
    gene: str
    result: str


class GeneticReportSummary(BaseModel):
    available: bool
    title: str
    lab: str
    last_updated: str
    markers: list[GeneticMarker]


class PatientPrescription(BaseModel):
    id: str
    medication: str
    doctor: str
    date: str
    status: Literal["Active", "Completed"]
    notes: str


class Reminder(BaseModel):
    id: str
    title: str
    when: str  # ISO datetime


class PatientOverview(BaseModel):
    is_demo: bool
    today: str
    profile_completion: ProfileCompletion
    genetic_status: str
    active_prescriptions: int
    upcoming_medicines: int
    allergies: list[str]
    schedule_today: list[MedicineDose]
    genetic_report: GeneticReportSummary
    prescriptions: list[PatientPrescription]
    reminders: list[Reminder]
    recent_activity: list[ActivityItem]


# ---- generic demo list pages ----
class SectionColumn(BaseModel):
    key: str
    label: str
    kind: Literal["text", "badge", "date"] = "text"


class SectionResponse(BaseModel):
    key: str
    title: str
    description: str
    is_demo: bool
    notice: str | None = None
    columns: list[SectionColumn]
    rows: list[dict[str, str]]
