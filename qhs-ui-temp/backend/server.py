import logging
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from core.config import settings  # noqa: E402
from core.database import engine  # noqa: E402
from routers import auth as auth_router  # noqa: E402
from routers import dashboard as dashboard_router  # noqa: E402
from routers import admin as admin_router  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await engine.dispose()


app = FastAPI(
    title="Quick Health Spectrum (QHS) API",
    version="0.1.0",
    description="Authentication module. Sessions use an httpOnly JWT cookie set by POST /api/auth/login.",
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


api_router = APIRouter(prefix="/api")


@api_router.get("/", tags=["health"])
async def root():
    return {"message": "QHS API", "status": "ok"}


api_router.include_router(auth_router.router)
api_router.include_router(dashboard_router.router)
api_router.include_router(admin_router.router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=settings.CORS_ORIGINS,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

# Include the router in the main app (keep last)
app.include_router(api_router)
