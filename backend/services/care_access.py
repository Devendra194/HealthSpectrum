"""Doctor access scope (approved care links) and patient lookup helpers."""
from models.care_link import CareLink
from models.clinical import PatientGeneticMarker
from models.user import User


async def linked_patient_ids(db, doctor_id: str) -> list[str]:
    return await CareLink.col(db).distinct("patient_id", {"doctor_id": doctor_id, "status": "approved"})


async def is_linked(db, doctor_id: str, patient_id: str) -> bool:
    return bool(await CareLink.col(db).find_one(
        {"doctor_id": doctor_id, "patient_id": patient_id, "status": "approved"}, {"_id": 1}))


async def get_patient_user(db, patient_id: str) -> User | None:
    return await User.find_one(db, {"patient.id": patient_id})


async def patient_users(db, patient_ids) -> dict[str, User]:
    users = await User.find(db, {"patient.id": {"$in": list(set(patient_ids))}})
    return {u.patient.id: u for u in users}


async def genetic_counts(db, patient_ids) -> dict[str, int]:
    rows = PatientGeneticMarker.col(db).aggregate([
        {"$match": {"patient_id": {"$in": list(patient_ids)}}},
        {"$group": {"_id": "$patient_id", "n": {"$sum": 1}}},
    ])
    return {r["_id"]: r["n"] async for r in rows}
