from typing import List, Dict, Any, Optional, Literal
from uuid import UUID
from pydantic import BaseModel, Field, ConfigDict, field_validator
from datetime import datetime

class ImageMetadata(BaseModel):
    id: str
    filename: str
    width: int
    height: int
    channels: int
    file_size_bytes: int
    modality: str = "OPTICAL"
    url: str
    source: Optional[str] = "upload"
    raster_path: Optional[str] = None
    crs: Optional[str] = None
    bounds: Optional[List[float]] = None
    band_names: Optional[List[str]] = None
    gsd_m: Optional[float] = None
    acquired_at: Optional[datetime] = None
    cloud_cover: Optional[float] = None
    stac_item_id: Optional[str] = None
    stac_collection: Optional[str] = None


class StacSearchRequest(BaseModel):
    bbox: List[float] = Field(..., min_length=4, max_length=4, description="[west, south, east, north] in EPSG:4326")
    start: str = Field(..., description="Start date YYYY-MM-DD")
    end: str = Field(..., description="End date YYYY-MM-DD")
    collection: str = Field("sentinel-2-l2a", description="sentinel-2-l2a or sentinel-1-rtc")
    cloud_max: float = Field(30.0, ge=0.0, le=100.0)
    limit: int = Field(10, ge=1, le=25)


class StacSceneItem(BaseModel):
    item_id: str
    datetime: Optional[str] = None
    cloud_cover: Optional[float] = None
    thumbnail_url: Optional[str] = None
    collection: str
    available_bands: List[str] = []
    bbox: Optional[List[float]] = None


class StacSearchResponse(BaseModel):
    scenes: List[StacSceneItem]
    collection: str
    cached: bool = False


class StacImportRequest(BaseModel):
    item_id: str
    collection: str = "sentinel-2-l2a"
    bbox: List[float] = Field(..., min_length=4, max_length=4)
    bands: Optional[List[str]] = None


class StacImportResponse(BaseModel):
    status: str  # completed | processing
    job_id: str
    image: Optional[ImageMetadata] = None
    message: str


class StacJobStatusResponse(BaseModel):
    job_id: str
    status: str  # processing | completed | failed
    image: Optional[ImageMetadata] = None
    error: Optional[str] = None


class AppSettingsPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    language: Optional[Literal["en", "hi", "te"]] = None
    theme: Optional[Literal["light", "dark", "auto"]] = None
    default_cloud_max: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    default_aoi_km: Optional[float] = Field(default=None, ge=1.0, le=15.0)
    enabled_sources: Optional[
        List[Literal["sentinel-2-l2a", "sentinel-1-rtc", "landsat-c2-l2", "nasa-gibs", "copernicus-cdse"]]
    ] = None


class AppSettingsResponse(BaseModel):
    display_name: str
    language: str
    theme: str
    default_cloud_max: float
    default_aoi_km: float
    enabled_sources: List[str]
    updated_at: Optional[datetime] = None


class IntegrationStatusItem(BaseModel):
    name: str
    provider: str
    status: Literal["ok", "degraded", "down"]
    latency_ms: int
    checked_at: datetime


class ApiKeyCreateRequest(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)


class ApiKeyItem(BaseModel):
    id: str
    label: str
    prefix: str
    created_at: datetime
    last_used_at: Optional[datetime] = None
    revoked: bool


class ApiKeyCreatedResponse(BaseModel):
    id: str
    label: str
    prefix: str
    api_key: str
    created_at: datetime


class CrossSensorRequest(BaseModel):
    bbox: List[float] = Field(..., min_length=4, max_length=4, description="[west, south, east, north] in EPSG:4326")
    target_date: str = Field(..., description="Target date YYYY-MM-DD")
    max_gap_days: int = Field(3, ge=1, le=30)
    cloud_max: float = Field(30.0, ge=0.0, le=100.0)


class MemoryTimelineCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    bbox: List[float] = Field(..., min_length=4, max_length=4)
    years: Optional[List[int]] = None
    season_start_month: int = Field(2, ge=1, le=12)
    season_end_month: int = Field(4, ge=1, le=12)


class MemoryFrameResponse(BaseModel):
    id: str
    year: int
    status: str
    preview_url: Optional[str] = None
    raster_path: Optional[str] = None
    n_scenes: int = 0
    valid_pct: float = 0.0
    metrics: Dict[str, Any] = {}
    provenance: Dict[str, Any] = {}


class MemoryTimelineResponse(BaseModel):
    id: str
    name: str
    bbox: List[float]
    center: List[float]
    years: List[int]
    season_start_month: int
    season_end_month: int
    status: str
    progress: Dict[str, str] = {}
    summary: Dict[str, Any] = {}
    frames: List[MemoryFrameResponse] = []
    created_at: datetime

class UploadResponse(BaseModel):
    image: ImageMetadata
    message: str

class VisualEvidenceItem(BaseModel):
    title: str
    description: str
    image_url: str
    layer_type: str  # overlay, difference_map, mask, heatmap, contours, false_color
    metadata: Optional[Dict[str, Any]] = None

class BoundingBox(BaseModel):
    label: str
    confidence: Optional[float] = None
    box: List[int] = Field(..., description="[xmin, ymin, xmax, ymax]")
    area_pixels: Optional[int] = None

class ExecutionSummary(BaseModel):
    task: str
    tools_invoked: List[str]
    parameters: Dict[str, Any]
    execution_time_seconds: float
    is_demo_mode: bool = True
    hardware_accelerator: str = "CPU (NumPy/OpenCV Engine)"

class AnalysisRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=1000)
    primary_image_id: str
    secondary_image_id: Optional[str] = None
    task_override: Optional[
        Literal[
            "SINGLE_IMAGE_ANALYSIS",
            "CHANGE_DETECTION",
            "OPTICAL_SAR_ANALYSIS",
            "CROSS_SENSOR",
            "OBJECT_LOCALIZATION",
            "VISUAL_QUESTION_ANSWERING",
            "GENERAL_IMAGE_ANALYSIS",
        ]
    ] = None
    parameters: Optional[Dict[str, Any]] = None

    @field_validator("primary_image_id")
    @classmethod
    def validate_primary_uuid(cls, v: str) -> str:
        return str(UUID(v))

    @field_validator("secondary_image_id")
    @classmethod
    def validate_secondary_uuid(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return None
        return str(UUID(v))

class AnalysisResponse(BaseModel):
    id: str
    task_type: str
    user_query: Optional[str] = None
    natural_language_answer: str
    confidence: Optional[float] = None
    confidence_label: str
    confidence_rationale: str
    is_baseline: bool = True
    key_findings: List[str] = []
    visual_evidences: List[VisualEvidenceItem] = []
    bounding_boxes: Optional[List[BoundingBox]] = None
    statistics: Dict[str, Any] = {}
    provenance: Dict[str, Any] = {}
    execution_summary: ExecutionSummary
    primary_image: ImageMetadata
    secondary_image: Optional[ImageMetadata] = None
    report_url: Optional[str] = None
    created_at: datetime

class HistoryItem(BaseModel):
    id: str
    task_type: str
    user_query: Optional[str]
    natural_language_answer: str
    confidence: Optional[float]
    is_baseline: bool
    created_at: datetime
    execution_time_seconds: float
    primary_image_id: str
    primary_image_filename: str

class DashboardStats(BaseModel):
    total_analyses: int
    images_processed: int
    change_detections: int
    optical_sar_fusions: int
    vqa_queries: int
    avg_processing_time: float
    recent_analyses: List[HistoryItem]
    supported_tasks: List[str]


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=1, max_length=128)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    username: str


class UserMeResponse(BaseModel):
    id: str
    username: str
    role: str


class AuditLogItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: Optional[str] = None
    username: Optional[str] = None
    action: str
    resource: str
    details: Optional[str] = None
    ip: Optional[str] = None
    created_at: datetime
