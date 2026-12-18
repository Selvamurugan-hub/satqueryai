import logging
import os
import uuid
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi.errors import RateLimitExceeded

from backend.app.core.config import settings
from backend.app.core.database import engine, Base, SessionLocal, ensure_schema_migrations
from backend.app.core.limiter import limiter
from backend.app.api.auth import router as auth_router, seed_demo_users
from backend.app.api.audit import router as audit_router
from backend.app.api.endpoints import router as api_router
from backend.app.api.stac import router as stac_router
from backend.app.api.settings_api import router as settings_router
from backend.app.api.intelligence import router as intelligence_router
from backend.app.api.memory import router as memory_router
from backend.app.utils.sample_generator import generate_sample_datasets

# Initialize DB tables & apply lightweight schema migrations
Base.metadata.create_all(bind=engine)
ensure_schema_migrations(engine)

# Seed demo users from .env if configured
try:
    _seed_db = SessionLocal()
    try:
        seed_demo_users(_seed_db)
    finally:
        _seed_db.close()
except Exception as e:
    print(f"User seed notice: {e}")

# Pre-generate sample datasets
try:
    generate_sample_datasets()
except Exception as e:
    print(f"Sample generation notice: {e}")

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Interactive Vision-Language Assistant for Multimodal Remote Sensing Image Analysis",
    docs_url="/docs",
    redoc_url="/redoc"
)

logger = logging.getLogger(__name__)

app.state.limiter = limiter


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=429,
        content={"error": "Rate limit exceeded", "detail": str(exc.detail)},
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    ref_id = str(uuid.uuid4())[:8]
    logger.exception("Unhandled error reference_id=%s path=%s", ref_id, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "reference_id": ref_id},
    )

# CORS Configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Routers FIRST
app.include_router(auth_router, prefix=settings.API_V1_PREFIX)
app.include_router(audit_router, prefix=settings.API_V1_PREFIX)
app.include_router(api_router, prefix=settings.API_V1_PREFIX)
app.include_router(stac_router, prefix=settings.API_V1_PREFIX)
app.include_router(settings_router, prefix=settings.API_V1_PREFIX)
app.include_router(intelligence_router, prefix=settings.API_V1_PREFIX)
app.include_router(memory_router, prefix=settings.API_V1_PREFIX)

# Mount static file endpoints for direct visual preview
app.mount("/static/uploads", StaticFiles(directory=str(settings.UPLOADS_DIR)), name="uploads")
app.mount("/static/outputs", StaticFiles(directory=str(settings.OUTPUTS_DIR)), name="outputs")
app.mount("/static/samples", StaticFiles(directory=str(settings.SAMPLES_DIR)), name="samples")
app.mount("/static/memory", StaticFiles(directory=str(settings.MEMORY_DIR)), name="memory")
app.mount("/reports", StaticFiles(directory=str(settings.REPORTS_DIR)), name="reports")

@app.get("/")
def root():
    return {
        "name": settings.PROJECT_NAME,
        "tagline": "Ask. Analyze. Understand Earth from Space.",
        "description": "Interactive Vision-Language Assistant for Multimodal Remote Sensing Image Analysis",
        "docs": "/docs",
        "health": "/api/health"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=8000, reload=True)
