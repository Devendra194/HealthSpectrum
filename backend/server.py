import logging

from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware

from core.config import settings
from core.database import client, db, init_indexes
from core.security_headers import SecurityHeadersMiddleware
from routers import admin as admin_router
from routers import auth as auth_router
from routers import clinical as clinical_router
from routers import doctors as doctors_router
from routers import patients as patients_router
from routers import prescriptions as prescriptions_router
from routers import alerts as alerts_router
from routers import medicine_schedule as medicine_schedule_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Quick Health Spectrum (QHS) API",
    version="1.0.0",
    description="Authentication, registration and role-based access. Send `Authorization: Bearer <access_token>`; "
                "the refresh token lives in an HttpOnly cookie used by POST /api/auth/refresh.",
    docs_url="/api/docs" if settings.is_development else None,
    redoc_url="/api/redoc" if settings.is_development else None,
    openapi_url="/api/openapi.json" if settings.is_development else None,
)


@app.on_event("startup")
async def _startup() -> None:
    from services.seed import seed_all
    await init_indexes()
    await seed_all(db)


@app.on_event("shutdown")
async def _shutdown() -> None:
    client.close()


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


api_router = APIRouter(prefix="/api")


@api_router.get("/health", tags=["health"])
async def health():
    try:
        await db.command("ping")
        db_ok = True
    except Exception:  # noqa: BLE001
        db_ok = False
    body = {"status": "ok" if db_ok else "degraded", "database": "connected" if db_ok else "unavailable",
            "smtp_configured": settings.smtp_configured}
    return JSONResponse(status_code=200 if db_ok else 503, content=body)


api_router.include_router(auth_router.router)
api_router.include_router(patients_router.router)
api_router.include_router(doctors_router.router)
api_router.include_router(clinical_router.router)
api_router.include_router(admin_router.router)
api_router.include_router(prescriptions_router.router)
api_router.include_router(alerts_router.router)
api_router.include_router(medicine_schedule_router.router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PATCH", "PUT", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-CSRF-Token"],
)
app.add_middleware(SecurityHeadersMiddleware)

app.include_router(api_router)
