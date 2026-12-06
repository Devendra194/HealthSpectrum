"""Central settings, read once from environment variables (backend/.env)."""
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")


def _required(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


class Settings:
    APP_ENV: str = os.environ.get("APP_ENV", "production").lower()
    DATABASE_URL: str = _required("DATABASE_URL")
    JWT_SECRET: str = _required("JWT_SECRET")
    JWT_ALGORITHM: str = os.environ.get("JWT_ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.environ.get("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))
    REMEMBER_ME_EXPIRE_DAYS: int = int(os.environ.get("REMEMBER_ME_EXPIRE_DAYS", "7"))
    PASSWORD_RESET_EXPIRE_MINUTES: int = int(os.environ.get("PASSWORD_RESET_EXPIRE_MINUTES", "30"))
    COOKIE_SECURE: bool = os.environ.get("COOKIE_SECURE", "true").lower() == "true"
    COOKIE_NAME: str = "qhs_access_token"
    CORS_ORIGINS: list[str] = [
        o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip() and o.strip() != "*"
    ]
    # Public URL of the frontend, used to build password-reset links in emails.
    APP_URL: str = os.environ.get("APP_URL", "").rstrip("/")
    EMERGENT_EMAIL_KEY: str | None = os.environ.get("EMERGENT_EMAIL_KEY")
    EMAIL_FROM_NAME: str = os.environ.get("EMAIL_FROM_NAME", "Quick Health Spectrum")

    @property
    def is_development(self) -> bool:
        return self.APP_ENV == "development"


settings = Settings()
