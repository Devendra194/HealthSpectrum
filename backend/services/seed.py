"""Startup seeding: PGx reference rules (always) and fictional demo accounts with sample clinical data (development only)."""
import logging
from datetime import date, timedelta

from core.config import settings
from core.security import hash_password
from models import (
    AccountStatus,
    CareLink,
    Doctor,
    Patient,
    PatientAllergy,
    PatientGeneticMarker,
    PgxRule,
    Prescription,
    User,
    UserRole,
    VerificationStatus,
)
from scripts.seed_pgx import seed_pgx_rules
from services.health_id_service import next_health_id
from services.schedule_service import sync_schedule

logger = logging.getLogger(__name__)

DOCTOR_EMAIL = "demo.doctor@qhs.example"
PATIENT_EMAIL = "demo.patient@qhs.example"


async def _sample_records(db, doctor: User, patient: Patient) -> None:
    await CareLink(doctor_id=doctor.id, patient_id=patient.id, status="approved").insert(db)
    await PatientGeneticMarker(patient_id=patient.id, gene="CYP2C19", variant="*2/*2", phenotype="Poor metabolizer",
                               confirmed_by=doctor.id).insert(db)
    await PatientGeneticMarker(patient_id=patient.id, gene="SLCO1B1", variant="521T>C (*5/*5)",
                               phenotype="Decreased function", confirmed_by=doctor.id).insert(db)
    await PatientAllergy(patient_id=patient.id, allergen="Penicillin", severity="severe", reaction="Hives and swelling",
                         confirmed_by=doctor.id).insert(db)
    year = date.today().year
    for i, (med, dosage, instr) in enumerate([
        ("Clopidogrel", "75 mg once daily", "Take in the morning with water"),
        ("Atorvastatin", "20 mg at bedtime", "Take at night"),
    ], start=1):
        rx = Prescription(rx_number=f"QHS-RX-{year}-{i:04d}", patient_id=patient.id, doctor_id=doctor.id,
                          medication_name=med, dosage=dosage, instructions=instr,
                          start_date=date.today() - timedelta(days=3), refills_allowed=2, refills_remaining=2)
        await rx.insert(db)
        await sync_schedule(db, rx, doctor)


async def seed_demo_data(db) -> None:
    if not settings.is_development or not settings.SEED_DEMO_PASSWORD:
        return
    if await User.col(db).find_one({"email": {"$in": [DOCTOR_EMAIL, PATIENT_EMAIL]}}, {"_id": 1}):
        return
    pw = hash_password(settings.SEED_DEMO_PASSWORD)
    doc = User(full_name="Asha Verma", email=DOCTOR_EMAIL, phone_number="+15550100001", role=UserRole.doctor,
               password_hash=pw, account_status=AccountStatus.active)
    doc.doctor = Doctor(user_id=doc.id, medical_registration_number="DEMO-0001", medical_council="Demo Medical Council",
                        qualification="MBBS, MD", specialization="Clinical Pharmacology", hospital_name="QHS Demo Hospital",
                        years_of_experience=9, city="Springfield", state="Demo State",
                        verification_status=VerificationStatus.verified, verification_notes="Seeded demo account (development only)")
    pat = User(full_name="Rahul Demo", email=PATIENT_EMAIL, phone_number="+15550100002", role=UserRole.patient,
               password_hash=pw, account_status=AccountStatus.active)
    pat.patient = Patient(user_id=pat.id, health_id=await next_health_id(db), date_of_birth=date(1988, 4, 12),
                          gender="male", blood_group="O+", city="Springfield", state="Demo State")
    await doc.insert(db)
    await pat.insert(db)
    await _sample_records(db, doc, pat.patient)
    logger.info("Seeded demo doctor/patient with sample clinical records")


async def seed_all(db) -> None:
    if not await PgxRule.count(db):
        await seed_pgx_rules(db)
    await seed_demo_data(db)
