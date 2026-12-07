"""MongoDB (Motor) client, database handle, dependency and index setup."""
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING

from core.config import settings

client = AsyncIOMotorClient(settings.MONGO_URL, tz_aware=True)
db: AsyncIOMotorDatabase = client[settings.DB_NAME]


async def get_db() -> AsyncIOMotorDatabase:
    return db


async def init_indexes() -> None:
    await db.users.create_index("email", unique=True)
    await db.users.create_index([("role", ASCENDING), ("created_at", DESCENDING)])
    await db.users.create_index("patient.id", unique=True, partialFilterExpression={"patient.id": {"$type": "string"}})
    await db.users.create_index("patient.health_id", unique=True,
                                partialFilterExpression={"patient.health_id": {"$type": "string"}})
    await db.refresh_sessions.create_index("refresh_token_hash", unique=True)
    await db.refresh_sessions.create_index("family_id")
    await db.refresh_sessions.create_index("user_id")
    await db.password_reset_tokens.create_index("token_hash", unique=True)
    await db.audit_logs.create_index([("timestamp", DESCENDING)])
    await db.pgx_rules.create_index("pair_number")
    for name in ("patient_genetic_markers", "patient_allergies", "patient_medications", "prescriptions",
                 "clinical_alerts", "medication_schedules", "dose_logs"):
        await db[name].create_index("patient_id")
    await db.prescriptions.create_index("rx_number", unique=True)
    await db.clinical_alerts.create_index("dedup_key", unique=True)
    await db.care_links.create_index([("doctor_id", ASCENDING), ("patient_id", ASCENDING)], unique=True)
    await db.medication_schedules.create_index("prescription_id", unique=True)
    await db.dose_logs.create_index([("schedule_id", ASCENDING), ("dose_date", ASCENDING), ("dose_time", ASCENDING)], unique=True)
