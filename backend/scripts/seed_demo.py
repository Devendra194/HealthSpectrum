"""DEVELOPMENT ONLY: create the fictional demo doctor + patient (with sample clinical records).

  APP_ENV=development  SEED_DEMO_PASSWORD='<choose one>'  python scripts/seed_demo.py

Refuses to run unless APP_ENV=development and SEED_DEMO_PASSWORD is set. Safe to re-run.
"""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from core.config import settings  # noqa: E402
from core.database import db  # noqa: E402
from schemas.auth import validate_password_strength  # noqa: E402
from services.seed import seed_demo_data  # noqa: E402


async def main() -> None:
    if not settings.is_development or not settings.SEED_DEMO_PASSWORD:
        sys.exit("Refusing to seed: APP_ENV must be 'development' and SEED_DEMO_PASSWORD must be set.")
    validate_password_strength(settings.SEED_DEMO_PASSWORD)
    await seed_demo_data(db)
    print("Demo accounts ensured.")


if __name__ == "__main__":
    asyncio.run(main())
