export interface ImageMetadata {
  id: string;
  filename: string;
  width: number;
  height: number;
  channels: number;
  file_size_bytes: number;
  modality: 'OPTICAL' | 'SAR' | 'MULTISPECTRAL';
  url: string;
  source?: 'upload' | 'sample' | 'stac' | string;
  raster_path?: string | null;
  crs?: string | null;
  bounds?: number[] | null;
  band_names?: string[] | null;
  gsd_m?: number | null;
  acquired_at?: string | null;
  cloud_cover?: number | null;
  stac_item_id?: string | null;
  stac_collection?: string | null;
}

export interface StacSceneItem {
  item_id: string;
  datetime?: string | null;
  cloud_cover?: number | null;
  thumbnail_url?: string | null;
  collection: string;
  available_bands: string[];
  bbox?: number[] | null;
}

export interface StacSearchResponse {
  scenes: StacSceneItem[];
  collection: string;
  cached: boolean;
}

export interface StacImportResponse {
  status: 'completed' | 'processing' | 'failed';
  job_id: string;
  image?: ImageMetadata | null;
  message: string;
}

export interface StacJobStatusResponse {
  job_id: string;
  status: 'processing' | 'completed' | 'failed';
  image?: ImageMetadata | null;
  error?: string | null;
}

export interface AppSettings {
  display_name: string;
  language: 'en' | 'hi' | 'te';
  theme: 'light' | 'dark' | 'auto';
  default_cloud_max: number;
  default_aoi_km: number;
  enabled_sources: string[];
  updated_at?: string | null;
}

export interface IntegrationStatusItem {
  name: string;
  provider: string;
  status: 'ok' | 'degraded' | 'down';
  latency_ms: number;
  checked_at: string;
}

export interface ApiKeyItem {
  id: string;
  label: string;
  prefix: string;
  created_at: string;
  last_used_at?: string | null;
  revoked: boolean;
}

export interface ApiKeyCreatedResponse {
  id: string;
  label: string;
  prefix: string;
  api_key: string;
  created_at: string;
}

export interface IndianCity {
  name: string;
  state: string;
  lat: number;
  lon: number;
}

export interface MemoryFrame {
  id: string;
  year: number;
  status: 'pending' | 'processing' | 'ready' | 'no_data' | 'failed' | string;
  preview_url?: string | null;
  raster_path?: string | null;
  n_scenes: number;
  valid_pct: number;
  metrics: Record<string, any>;
  provenance: Record<string, any>;
}

export interface MemoryTimeline {
  id: string;
  name: string;
  bbox: number[];
  center: number[];
  years: number[];
  season_start_month: number;
  season_end_month: number;
  status: 'processing' | 'completed' | 'failed' | string;
  progress: Record<string, string>;
  summary: Record<string, any>;
  frames: MemoryFrame[];
  created_at: string;
}

export interface VisualEvidenceItem {
  title: string;
  description: string;
  image_url: string;
  layer_type: 'overlay' | 'difference_map' | 'mask' | 'heatmap' | 'contours' | 'false_color' | 'edges' | 'histogram' | 'bounding_boxes' | 'ndvi_delta' | 'ndwi_delta';
  metadata?: Record<string, any>;
}

export interface BoundingBox {
  label: string;
  confidence?: number;
  box: [number, number, number, number]; // [xmin, ymin, xmax, ymax]
  area_pixels?: number;
}

export interface ExecutionSummary {
  task: string;
  tools_invoked: string[];
  parameters: Record<string, any>;
  execution_time_seconds: number;
  is_demo_mode: boolean;
  hardware_accelerator: string;
}

export interface AnalysisResponse {
  id: string;
  task_type: string;
  user_query?: string;
  natural_language_answer: string;
  confidence?: number;
  confidence_label: string;
  confidence_rationale: string;
  is_baseline: boolean;
  key_findings: string[];
  visual_evidences: VisualEvidenceItem[];
  bounding_boxes?: BoundingBox[];
  statistics: Record<string, any>;
  provenance?: Record<string, any>;
  execution_summary: ExecutionSummary;
  primary_image: ImageMetadata;
  secondary_image?: ImageMetadata;
  report_url?: string;
  created_at: string;
}

export interface HistoryItem {
  id: string;
  task_type: string;
  user_query?: string;
  natural_language_answer: string;
  confidence?: number;
  is_baseline: boolean;
  created_at: string;
  execution_time_seconds: number;
  primary_image_id: string;
  primary_image_filename: string;
}

export interface DashboardStats {
  total_analyses: number;
  images_processed: number;
  change_detections: number;
  optical_sar_fusions: number;
  vqa_queries: number;
  avg_processing_time: number;
  recent_analyses: HistoryItem[];
  supported_tasks: string[];
}

export interface SamplePreset {
  key: string;
  title: string;
  task: string;
  description: string;
  sample_query: string;
  requires_secondary: boolean;
  badge?: string;
}

export interface LoadSampleResponse {
  sample_key: string;
  sample_query: string;
  task: string;
  primary_image: ImageMetadata | null;
  secondary_image?: ImageMetadata | null;
}

export interface SystemStatus {
  status: string;
  version: string;
  backend_url: string;
  database: string;
  database_records: {
    images: number;
    analyses: number;
  };
  hardware_engine: string;
  model_adapters: {
    active: string;
    ready_for_weights: string[];
  };
}
