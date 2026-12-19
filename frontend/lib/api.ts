import {
  ImageMetadata,
  AnalysisResponse,
  HistoryItem,
  DashboardStats,
  SamplePreset,
  LoadSampleResponse,
  SystemStatus,
  StacSearchResponse,
  StacImportResponse,
  StacJobStatusResponse,
  AppSettings,
  IntegrationStatusItem,
  ApiKeyItem,
  ApiKeyCreatedResponse,
  IndianCity,
  MemoryTimeline
} from "@/types";

const API_BASE = "/api";

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("satquery-token");
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }
  const res = await fetch(input, { ...init, headers });
  if (res.status === 401 && typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
    localStorage.removeItem("satquery-token");
    localStorage.removeItem("satquery-user");
    localStorage.removeItem("satquery-auth");
    window.location.href = "/login";
  }
  if (res.status === 403) {
    throw new Error("Access denied: your role does not have permission for this action.");
  }
  return res;
}

export async function loginUser(
  username: string,
  password: string
): Promise<{ access_token: string; token_type: string; role: string; username: string }> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Invalid username or password." }));
    throw new Error(err.detail || "Invalid username or password.");
  }
  return res.json();
}

export async function uploadImage(file: File, modality = "OPTICAL"): Promise<{ image: ImageMetadata; message: string }> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("modality", modality);

  const res = await apiFetch(`${API_BASE}/upload`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Upload failed" }));
    throw new Error(err.detail || "Failed to upload image.");
  }
  return res.json();
}


export async function fetchSamplePresets(): Promise<SamplePreset[]> {
  const res = await apiFetch(`${API_BASE}/samples`);
  if (!res.ok) throw new Error("Failed to load sample presets.");
  const data = await res.json();
  return data.presets;
}

export async function loadSamplePreset(key: string): Promise<LoadSampleResponse> {
  const res = await apiFetch(`${API_BASE}/samples/load/${key}`, {
    method: "POST",
  });
  if (!res.ok) throw new Error(`Failed to load preset '${key}'.`);
  return res.json();
}


export async function analyzeQuery(payload: {
  query: string;
  primary_image_id: string;
  secondary_image_id?: string;
  task_override?: string;
  parameters?: Record<string, any>;
}): Promise<AnalysisResponse> {
  const res = await apiFetch(`${API_BASE}/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Analysis failed" }));
    throw new Error(err.detail || "Analysis request failed.");
  }
  return res.json();
}


export async function fetchAnalyses(limit = 50, taskType?: string): Promise<HistoryItem[]> {
  const url = new URL(`${window.location.origin}${API_BASE}/analyses`);
  url.searchParams.append("limit", String(limit));
  if (taskType) url.searchParams.append("task_type", taskType);

  const res = await apiFetch(url.toString());
  if (!res.ok) throw new Error("Failed to fetch analysis history.");
  return res.json();
}


export async function fetchAnalysisDetail(id: string): Promise<AnalysisResponse> {
  const res = await apiFetch(`${API_BASE}/analyses/${id}`);
  if (!res.ok) throw new Error(`Failed to fetch analysis detail for ID ${id}.`);
  return res.json();
}


export async function deleteAnalysis(id: string): Promise<{ status: string; message: string }> {
  const res = await apiFetch(`${API_BASE}/analyses/${id}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete analysis.");
  return res.json();
}


export async function clearAllAnalyses(): Promise<{ status: string; message: string }> {
  const res = await apiFetch(`${API_BASE}/analyses`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to clear analysis history.");
  return res.json();
}


export async function fetchDashboardMetrics(): Promise<DashboardStats> {
  const res = await apiFetch(`${API_BASE}/dashboard`);
  if (!res.ok) throw new Error("Failed to fetch dashboard metrics.");
  return res.json();
}


export async function fetchSystemStatus(): Promise<SystemStatus> {
  const res = await apiFetch(`${API_BASE}/system/status`);
  if (!res.ok) throw new Error("Failed to fetch system status.");
  return res.json();
}


export function getReportDownloadUrl(analysisId: string): string {
  return `${API_BASE}/analyses/${analysisId}/report`;
}

export async function fetchAssetDetail(assetId: string): Promise<ImageMetadata> {
  const res = await apiFetch(`${API_BASE}/assets/${assetId}`);
  if (!res.ok) throw new Error(`Failed to fetch image asset ${assetId}.`);
  return res.json();
}


export async function searchStacScenes(payload: {
  bbox: [number, number, number, number];
  start: string;
  end: string;
  collection: "sentinel-2-l2a" | "sentinel-1-rtc";
  cloud_max: number;
  limit?: number;
}): Promise<StacSearchResponse> {
  const res = await apiFetch(`${API_BASE}/stac/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "STAC search failed." }));
    const error = new Error(err.detail || "STAC search failed.") as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  return res.json();
}


export async function importStacScene(payload: {
  item_id: string;
  collection: "sentinel-2-l2a" | "sentinel-1-rtc";
  bbox: [number, number, number, number];
  bands?: string[];
}): Promise<StacImportResponse> {
  const res = await apiFetch(`${API_BASE}/stac/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok && res.status !== 202) {
    const err = await res.json().catch(() => ({ detail: "STAC import failed." }));
    throw new Error(err.detail || "Failed to import STAC scene.");
  }
  return res.json();
}


export async function getStacJobStatus(jobId: string): Promise<StacJobStatusResponse> {
  const res = await apiFetch(`${API_BASE}/stac/jobs/${jobId}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Failed to check STAC job status." }));
    throw new Error(err.detail || "Failed to check STAC job status.");
  }
  return res.json();
}


export async function fetchAppSettings(): Promise<AppSettings> {
  const res = await apiFetch(`${API_BASE}/settings`);
  if (!res.ok) throw new Error("Failed to load application settings.");
  return res.json();
}


export async function updateAppSettings(payload: Partial<AppSettings>): Promise<AppSettings> {
  const res = await apiFetch(`${API_BASE}/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Failed to save settings." }));
    throw new Error(err.detail || "Failed to save settings.");
  }
  return res.json();
}


export async function fetchIntegrationsStatus(refresh = false): Promise<IntegrationStatusItem[]> {
  const res = await apiFetch(`${API_BASE}/integrations/status${refresh ? "?refresh=true" : ""}`);
  if (!res.ok) throw new Error("Failed to fetch integrations status.");
  return res.json();
}


export interface CdseStatusResponse {
  configured: boolean;
  ok: boolean;
  message: string;
}


export async function testCdseConnection(): Promise<CdseStatusResponse> {
  const res = await apiFetch(`${API_BASE}/integrations/cdse/status`);
  if (res.status === 403) {
    return { configured: true, ok: false, message: "Admin access required" };
  }
  if (!res.ok) {
    return { configured: false, ok: false, message: "Auth failed" };
  }
  return res.json();
}


export async function downloadAnalysisGeoJson(analysisId: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/analyses/${analysisId}/geojson`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "GeoJSON export unavailable for this analysis." }));
    throw new Error(err.detail || "GeoJSON export failed.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `SatQuery_${analysisId.slice(0, 8)}.geojson`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}


export async function fetchApiKeys(): Promise<ApiKeyItem[]> {
  const res = await apiFetch(`${API_BASE}/keys`);
  if (!res.ok) throw new Error("Failed to fetch API keys.");
  return res.json();
}


export async function createApiKey(label: string): Promise<ApiKeyCreatedResponse> {
  const res = await apiFetch(`${API_BASE}/keys`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ label }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Failed to create API key." }));
    throw new Error(err.detail || "Failed to create API key.");
  }
  return res.json();
}


export async function revokeApiKey(id: string): Promise<{ status: string; id: string }> {
  const res = await apiFetch(`${API_BASE}/keys/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Failed to revoke API key." }));
    throw new Error(err.detail || "Failed to revoke API key.");
  }
  return res.json();
}


export async function runCrossSensorIntelligence(payload: {
  bbox: [number, number, number, number];
  target_date: string;
  max_gap_days?: number;
  cloud_max?: number;
}): Promise<AnalysisResponse> {
  const res = await apiFetch(`${API_BASE}/intelligence/cross-sensor`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Cross-sensor analysis failed." }));
    throw new Error(err.detail || "Cross-sensor analysis failed.");
  }
  return res.json();
}


export async function fetchIndianCities(): Promise<IndianCity[]> {
  const res = await apiFetch(`${API_BASE}/memory/cities`);
  if (!res.ok) throw new Error("Failed to load Indian cities.");
  const data = await res.json();
  return data.cities;
}

export async function createMemoryTimeline(payload: {
  name: string;
  bbox: [number, number, number, number];
  years?: number[];
  season_start_month?: number;
  season_end_month?: number;
}): Promise<MemoryTimeline> {
  const res = await apiFetch(`${API_BASE}/memory/timelines`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Failed to build timeline." }));
    throw new Error(err.detail || "Failed to build Earth Memory timeline.");
  }
  return res.json();
}

export async function listMemoryTimelines(): Promise<MemoryTimeline[]> {
  const res = await apiFetch(`${API_BASE}/memory/timelines`);
  if (!res.ok) throw new Error("Failed to load saved timelines.");
  return res.json();
}

export async function getMemoryTimeline(id: string): Promise<MemoryTimeline> {
  const res = await apiFetch(`${API_BASE}/memory/timelines/${id}`);
  if (!res.ok) throw new Error("Failed to fetch Earth Memory timeline.");
  return res.json();
}

export function getMemoryTimelineCsvUrl(id: string): string {
  return `${API_BASE}/memory/timelines/${id}/csv`;
}
