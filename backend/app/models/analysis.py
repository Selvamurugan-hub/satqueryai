import datetime
from sqlalchemy import Column, String, Integer, Float, Text, DateTime, JSON, ForeignKey
from backend.app.core.database import Base

def _utc_now():
    return datetime.datetime.now(datetime.timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, index=True)
    username = Column(String(64), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="analyst")  # "analyst" | "admin"
    created_at = Column(DateTime(timezone=True), default=_utc_now)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(36), primary_key=True, index=True)
    user_id = Column(String(36), nullable=True, index=True)
    username = Column(String(64), nullable=True, index=True)
    action = Column(String(64), nullable=False, index=True)
    resource = Column(String(128), nullable=False)
    details = Column(String(255), nullable=True)
    ip = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utc_now, index=True)

class ImageAsset(Base):
    __tablename__ = "image_assets"

    id = Column(String(36), primary_key=True, index=True)
    original_filename = Column(String(255), nullable=False)
    file_path = Column(String(512), nullable=False)
    file_type = Column(String(50), nullable=False)
    file_size_bytes = Column(Integer, nullable=False)
    width = Column(Integer, nullable=True)
    height = Column(Integer, nullable=True)
    channels = Column(Integer, nullable=True)
    modality = Column(String(50), default="OPTICAL")  # OPTICAL, SAR, MULTISPECTRAL
    source = Column(String(32), nullable=True, default="upload")  # upload | sample | stac
    raster_path = Column(String(512), nullable=True)
    crs = Column(String(64), nullable=True)
    bounds = Column(JSON, nullable=True)  # EPSG:4326 [W, S, E, N]
    band_names = Column(JSON, nullable=True)
    gsd_m = Column(Float, nullable=True)
    acquired_at = Column(DateTime(timezone=True), nullable=True)
    cloud_cover = Column(Float, nullable=True)
    stac_item_id = Column(String(255), nullable=True, index=True)
    stac_collection = Column(String(100), nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utc_now)

class AnalysisRecord(Base):
    __tablename__ = "analysis_records"

    id = Column(String(36), primary_key=True, index=True)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=True, index=True)
    task_type = Column(String(50), index=True, nullable=False)
    user_query = Column(Text, nullable=True)
    primary_image_id = Column(String(36), nullable=False)
    secondary_image_id = Column(String(36), nullable=True)
    status = Column(String(50), default="COMPLETED")
    
    # Results
    summary_text = Column(Text, nullable=False)
    findings = Column(JSON, default=list)
    confidence = Column(Float, nullable=True)
    confidence_rationale = Column(String(255), nullable=True)
    is_baseline = Column(Integer, default=1)  # 1 for baseline, 0 for deep learning model
    
    # Metadata & outputs
    visual_evidence = Column(JSON, default=dict)
    bounding_boxes = Column(JSON, nullable=True)
    execution_summary = Column(JSON, default=dict)
    statistics = Column(JSON, default=dict)
    provenance = Column(JSON, default=dict)
    
    # Report
    report_path = Column(String(512), nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utc_now)


class AppSetting(Base):
    __tablename__ = "app_settings"

    key = Column(String(100), primary_key=True, index=True)
    value = Column(JSON, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=_utc_now, onupdate=_utc_now)


class ApiKey(Base):
    __tablename__ = "api_keys"

    id = Column(String(36), primary_key=True, index=True)
    label = Column(String(120), nullable=False)
    key_hash = Column(String(64), nullable=False, unique=True, index=True)
    prefix = Column(String(16), nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utc_now)
    last_used_at = Column(DateTime(timezone=True), nullable=True)
    revoked = Column(Integer, default=0)


class MemoryTimeline(Base):
    __tablename__ = "memory_timelines"

    id = Column(String(36), primary_key=True, index=True)
    name = Column(String(160), nullable=False)
    bbox = Column(JSON, nullable=False)
    center = Column(JSON, nullable=False)
    years = Column(JSON, nullable=False)
    season_start_month = Column(Integer, default=2)
    season_end_month = Column(Integer, default=4)
    status = Column(String(32), default="processing")
    progress = Column(JSON, default=dict)
    summary = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=_utc_now, index=True)


class MemoryFrame(Base):
    __tablename__ = "memory_frames"

    id = Column(String(36), primary_key=True, index=True)
    timeline_id = Column(String(36), ForeignKey("memory_timelines.id", ondelete="CASCADE"), nullable=False, index=True)
    year = Column(Integer, nullable=False)
    preview_path = Column(String(512), nullable=True)
    raster_path = Column(String(512), nullable=True)
    n_scenes = Column(Integer, default=0)
    valid_pct = Column(Float, default=0.0)
    metrics = Column(JSON, default=dict)
    provenance = Column(JSON, default=dict)
    status = Column(String(32), default="pending")
