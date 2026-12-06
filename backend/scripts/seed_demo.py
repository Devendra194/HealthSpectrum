"""DEVELOPMENT ONLY: create a fictional verified demo doctor and a demo patient.

  APP_ENV=development  SEED_DEMO_PASSWORD='<choose one>'  python scripts/seed_demo.py

If SEED_DEMO_PASSWORD is unset a random password is generated and printed once. Refuses to run unless APP_ENV=development.
"""
import asyncio
import os
import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import select  # noqa: E402

from core.config import settings  # noqa: E402
from core.database import SessionLocal, engine  # noqa: E402
from core.security import hash_password  # noqa: E402
from models import AccountStatus, Doctor, Patient, User, UserRole, VerificationStatus  # noqa: E402
from schemas.auth import validate_password_strength  # noqa: E402
from services.health_id_service import next_health_id  # noqa: E402

DOCTOR_EMAIL = "demo.doctor@qhs.example"
PATIENT_EMAIL = "demo.patient@qhs.example"


async def main() -> None:
    if not settings.is_development:
        sys.exit("Refusing to seed: APP_ENV must be 'development'.")
    password = os.environ.get("SEED_DEMO_PASSWORD") or f"Qhs-{secrets.token_urlsafe(9)}1a"
    validate_password_strength(password)
    async with SessionLocal() as db:
        created = []
        if not await db.scalar(select(User.id).where(User.email == DOCTOR_EMAIL)):
            doc = User(full_name="Asha Verma", email=DOCTOR_EMAIL, phone_number="+15550100001", role=UserRole.doctor,
                       password_hash=hash_password(password), account_status=AccountStatus.active)
            db.add(doc)
            await db.flush()
            db.add(Doctor(user_id=doc.id, medical_registration_number="DEMO-0001", medical_council="Demo Medical Council",
                          qualification="MBBS, MD", specialization="Clinical Pharmacology", hospital_name="QHS Demo Hospital",
                          years_of_experience=9, city="Springfield", state="Demo State",
                          verification_status=VerificationStatus.verified, verification_notes="Seeded demo account (development only)"))
            created.append(DOCTOR_EMAIL)
        if not await db.scalar(select(User.id).where(User.email == PATIENT_EMAIL)):
            pat = User(full_name="Rahul Demo", email=PATIENT_EMAIL, phone_number="+15550100002", role=UserRole.patient,
                       password_hash=hash_password(password), account_status=AccountStatus.active)
            db.add(pat)
            await db.flush()
            db.add(Patient(user_id=pat.id, health_id=await next_health_id(db), blood_group="O+", city="Springfield", state="Demo State"))
            created.append(PATIENT_EMAIL)
        await db.commit()
    await engine.dispose()
    if created:
        print("Created:", ", ".join(created))
        print("Password:", password if not os.environ.get("SEED_DEMO_PASSWORD") else "(value of SEED_DEMO_PASSWORD)")
    else:
        print("Demo accounts already exist; nothing changed.")


if __name__ == "__main__":
    asyncio.run(main())
