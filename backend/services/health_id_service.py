"""QHS Health IDs (QHS-00100, ...) from an atomic MongoDB counter; uniqueness is also enforced by an index."""
from pymongo import ReturnDocument


async def next_health_id(db) -> str:
    row = await db.counters.find_one_and_update(
        {"_id": "patient_health_id"}, {"$inc": {"seq": 1}}, upsert=True, return_document=ReturnDocument.AFTER)
    return f"QHS-{99 + int(row['seq']):05d}"
