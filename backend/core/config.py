"""Central settings, read once from environment variables (backend/.env)."""
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    APP_ENV: str = "production"
    MONGO_URL: str
    DB_NAME: str
    SEED_DEMO_PASSWORD: str = ""
    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    SESSION_REFRESH_HOURS: int = 12
    ADMIN_SESSION_HOURS: int = 8
    REQUIRE_ADMIN_MFA: bool | None = None
    PASSWORD_RESET_EXPIRE_MINUTES: int = 30
    REGISTRATION_LIMIT_PER_HOUR: int = 20
    FRONTEND_URL: str
    CORS_ORIGINS: str = ""
    COOKIE_SECURE: bool = True
    SMTP_HOST: str = ""
    SMTP_PORT: int | None = None
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_USE_TLS: bool = True

    REFRESH_COOKIE: str = "qhs_refresh"
    CSRF_COOKIE: str = "qhs_csrf"

    @field_validator("SMTP_PORT", mode="before")
    @classmethod
    def _blank_port(cls, v):
        return None if v in ("", None) else v

    @field_validator("JWT_SECRET_KEY")
    @classmethod
    def _secret_len(cls, v: str) -> str:
        if len(v) < 32:
            raise ValueError("JWT_SECRET_KEY must be at least 32 characters")
        return v

    @property
    def is_development(self) -> bool:
        return self.APP_ENV.lower() == "development"

    @property
    def admin_mfa_required(self) -> bool:
        return (not self.is_development) if self.REQUIRE_ADMIN_MFA is None else self.REQUIRE_ADMIN_MFA

    @property
    def cors_origins(self) -> list[str]:
        items = [o.strip().rstrip("/") for o in self.CORS_ORIGINS.split(",") if o.strip() and o.strip() != "*"]
        return list(dict.fromkeys([self.FRONTEND_URL.rstrip("/"), *items]))

    @property
    def smtp_configured(self) -> bool:
        return bool(self.SMTP_HOST and self.SMTP_PORT and self.SMTP_FROM_EMAIL)


settings = Settings()
