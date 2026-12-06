"""QHS Health IDs (QHS-00184) from a PostgreSQL sequence; uniqueness is also enforced by a DB constraint."""
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def next_health_id(db: AsyncSession) -> str:
    n = await db.scalar(text("SELECT nextval('patient_health_id_seq')"))
    return f"QHS-{int(n):05d}"
