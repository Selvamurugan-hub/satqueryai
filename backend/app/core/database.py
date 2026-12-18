from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, declarative_base
from backend.app.core.config import settings

engine = create_engine(
    settings.DATABASE_URL,
    connect_args={"check_same_thread": False}
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

_IMAGE_ASSET_MIGRATIONS = {
    "source": "VARCHAR(32) DEFAULT 'upload'",
    "raster_path": "VARCHAR(512)",
    "crs": "VARCHAR(64)",
    "bounds": "JSON",
    "band_names": "JSON",
    "gsd_m": "FLOAT",
    "acquired_at": "DATETIME",
    "cloud_cover": "FLOAT",
    "stac_item_id": "VARCHAR(255)",
    "stac_collection": "VARCHAR(100)",
}

def ensure_schema_migrations(target_engine=None):
    """Add new nullable columns to existing SQLite tables if missing."""
    eng = target_engine or engine
    inspector = inspect(eng)
    table_names = set(inspector.get_table_names())
    if "image_assets" in table_names:
        existing = {col["name"] for col in inspector.get_columns("image_assets")}
        with eng.begin() as conn:
            for col_name, col_ddl in _IMAGE_ASSET_MIGRATIONS.items():
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE image_assets ADD COLUMN {col_name} {col_ddl}"))
    if "analysis_records" in table_names:
        existing_ar = {col["name"] for col in inspector.get_columns("analysis_records")}
        with eng.begin() as conn:
            if "provenance" not in existing_ar:
                conn.execute(text("ALTER TABLE analysis_records ADD COLUMN provenance JSON"))
            if "bounding_boxes" not in existing_ar:
                conn.execute(text("ALTER TABLE analysis_records ADD COLUMN bounding_boxes JSON"))
            if "user_id" not in existing_ar:
                conn.execute(text("ALTER TABLE analysis_records ADD COLUMN user_id VARCHAR(36)"))

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
