import os
import secrets
from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent
DATA_DIR = BASE_DIR / "data"
UPLOADS_DIR = DATA_DIR / "uploads"
OUTPUTS_DIR = DATA_DIR / "outputs"
SAMPLES_DIR = DATA_DIR / "samples"
STAC_RASTERS_DIR = DATA_DIR / "stac_rasters"
MEMORY_DIR = DATA_DIR / "memory"
REPORTS_DIR = BASE_DIR / "reports"

for path in [UPLOADS_DIR, OUTPUTS_DIR, SAMPLES_DIR, STAC_RASTERS_DIR, MEMORY_DIR, REPORTS_DIR]:
    path.mkdir(parents=True, exist_ok=True)

class Settings(BaseSettings):
    PROJECT_NAME: str = "SatQuery AI"
    VERSION: str = "1.0.0"
    API_V1_PREFIX: str = "/api"
    
    # Storage settings
    BASE_DIR: Path = BASE_DIR
    DATA_DIR: Path = DATA_DIR
    UPLOADS_DIR: Path = UPLOADS_DIR
    OUTPUTS_DIR: Path = OUTPUTS_DIR
    SAMPLES_DIR: Path = SAMPLES_DIR
    STAC_RASTERS_DIR: Path = STAC_RASTERS_DIR
    MEMORY_DIR: Path = MEMORY_DIR
    REPORTS_DIR: Path = REPORTS_DIR
    
    # SQLite Database
    DATABASE_URL: str = f"sqlite:///{BASE_DIR / 'satquery.db'}"
    
    # Security & Upload constraints
    MAX_UPLOAD_SIZE_MB: int = 50
    ALLOWED_EXTENSIONS: set = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".geotiff"}
    ENFORCE_API_KEY: bool = False

    # JWT & Demo User Seed (read from .env)
    SECRET_KEY: str = Field(default_factory=lambda: secrets.token_urlsafe(32))
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 120
    DEMO_ANALYST_PASSWORD: str = ""
    DEMO_ADMIN_PASSWORD: str = ""

    # Rate limits
    RATE_LIMIT_LOGIN: str = "5/minute"
    RATE_LIMIT_UPLOAD: str = "10/minute"
    RATE_LIMIT_ANALYZE: str = "20/minute"

    # CORS (configured via .env, no wildcard "*")
    CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ]

    # Copernicus Data Space Ecosystem (CDSE) credentials & endpoints (optional)
    CDSE_CLIENT_ID: str = ""
    CDSE_CLIENT_SECRET: str = ""
    CDSE_TOKEN_URL: str = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
    CDSE_STAC_URL: str = "https://stac.dataspace.copernicus.eu/v1"
    CDSE_PROCESS_URL: str = "https://sh.dataspace.copernicus.eu/api/v1/process"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

settings = Settings()
