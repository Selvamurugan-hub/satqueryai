from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field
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
    query: str
    primary_image_id: str
    secondary_image_id: Optional[str] = None
    task_override: Optional[str] = None
    parameters: Optional[Dict[str, Any]] = None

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
