# SatQuery AI — Multimodal Satellite Intelligence Platform

> **"Ask. Analyze. Understand Earth from Space."**

SatQuery AI lets analysts and administrators search near-real-time Sentinel-2 (optical) and Sentinel-1 (SAR) scenes over India, ask plain-language questions, inspect highlighted regions on a Leaflet map, measure areas in hectares, compare dates with `rasterio` NDVI/NDWI, and export EPSG:4326 GeoJSON and PDF reports.

---

## Architecture

```mermaid
flowchart LR
    U[User: Analyst / Admin] --> FE[Next.js 14 Studio & Dashboard]
    FE -->|JWT Bearer + /api/*| GW[FastAPI Gateway + SlowAPI Rate Limiter]
    GW --> AUTH[Auth / RBAC / AuditLog]
    GW --> CTRL[AgentController + TaskClassifier]
    CTRL --> TOOLS[Analyzers: SingleImage / ChangeDetection / CrossSensor / Localization / VQA]
    TOOLS --> STAC[STAC Service: Earth Search S2 & Planetary Computer S1]
    TOOLS --> OUT[GeoTIFF / PNG / GeoJSON / ReportLab PDF]
    AUTH --> DB[(SQLite: users, image_assets, analysis_records, audit_logs)]
```

---

## Prerequisites

- **Python** 3.10+ (tested on 3.13 in `C:\sq`)
- **Node.js** 18+ & **npm**
- *(Optional)* **Docker** & **Docker Compose**

---

## Quick Start

### Option 1: Docker Compose (One-Command Setup)
1. Copy `.env.example` to `.env` and fill in `SECRET_KEY`, `DEMO_ANALYST_PASSWORD`, and `DEMO_ADMIN_PASSWORD`.
2. Build and start both non-root containers:
   ```bash
   docker compose up --build
   ```
   - Frontend: `http://localhost:3000`
   - Backend API & Swagger: `http://127.0.0.1:8000/docs`

### Option 2: Non-Docker Local Start
- **Windows (PowerShell):**
  ```powershell
  .\start.ps1
  ```
- **Linux / macOS:**
  ```bash
  ./start.sh
  ```

---

## Environment Variables (`.env.example`)

| Variable | Description | Default | Required |
|---|---|---|---|
| `PROJECT_NAME` | Application title | `SatQuery AI` | No |
| `VERSION` | API version string | `1.0.0` | No |
| `NEXT_PUBLIC_BACKEND_URL` | Backend URL used by Next.js rewrites | `http://localhost:8000` | Yes |
| `DATABASE_URL` | SQLAlchemy database connection string | `sqlite:///satquery.db` | Yes |
| `MAX_UPLOAD_SIZE_MB` | Maximum raster upload size (MB) | `50` | No |
| `SECRET_KEY` | JWT signing secret | Ephemeral random (set in `.env`) | Yes |
| `JWT_ALGORITHM` | JWT algorithm | `HS256` | No |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | JWT token lifetime in minutes | `120` | No |
| `DEMO_ANALYST_PASSWORD` | Seed password for `analyst1` | `""` (set in `.env`) | For demo |
| `DEMO_ADMIN_PASSWORD` | Seed password for `admin1` | `""` (set in `.env`) | For demo |
| `CORS_ORIGINS` | Allowed CORS origins (JSON list) | `["http://localhost:3000",...]` | No |
| `RATE_LIMIT_LOGIN` | Rate limit on `/api/auth/login` | `5/minute` | No |
| `RATE_LIMIT_UPLOAD` | Rate limit on `/api/upload` | `10/minute` | No |
| `RATE_LIMIT_ANALYZE` | Rate limit on `/api/analyze` | `20/minute` | No |

### Demo Accounts
Passwords are configured in `.env` (see `.env.example`):
- **Analyst:** `analyst1` (role: `analyst`)
- **Admin:** `admin1` (role: `admin`)

---

## Test & Benchmark Commands

```powershell
# Backend unit, RBAC, GeoJSON & E2E tests with coverage
C:\sq\Scripts\python.exe -m pytest backend/tests -v --cov=backend/app --cov-report=term-missing

# Router (30+15 Qs), EuroSAT accuracy & Sentinel-2 Water IoU benchmark
C:\sq\Scripts\python.exe -m backend.scripts.eval_metrics

# End-to-end 10-query latency benchmark (< 15s SLA)
C:\sq\Scripts\python.exe scripts/perf_check.py

# Frontend TypeScript & production build
cd frontend
npx tsc --noEmit
npm run build
```

---

## Phase-2 Requirement-to-Feature Map

| Req | Feature | Implementation & Demo Steps |
|---|---|---|
| **R1** | STAC Sentinel-2, Leaflet region highlights, hectares, per-user history | `/explore` → draw AOI → Search → Import & analyze → ask 3 questions on `/analyze` → inspect `ResultMapOverlay` + hectares → reopen from `/history` |
| **R2** | Land-cover/building/water pipelines, EuroSAT & Water IoU, router >=90%, refusal | Run `eval_metrics.py`; ask `"Write a poem"` in Studio to verify `"UNSUPPORTED"` refusal |
| **R3** | Two-date change detection, `rasterio` NDVI/NDWI, GeoJSON, PDF | Run change detection with two rasters → click **Export GeoJSON** (`/api/analyses/{id}/geojson`) and **Download PDF** |
| **R4** | `analyst`/`admin` JWT login (`bcrypt`), `403`, `429`, validation, audit log | Sign in at `/login` → analyst gets `403` on `/audit` & `DELETE /api/analyses`; admin views `/audit`; 6 rapid logins trigger `429` |
| **R5** | English / Hindi / Telugu (`te`), voice output (`te-IN`/`hi-IN`), alerts, 5-step tour | Switch `EN / हि / తె` in Navbar → click **Speak answer** → open **Replay tour** in menu |
| **NFR** | `< 15s` latency, `>= 60%` coverage, E2E test, Docker & README | Run `perf_check.py`, `pytest --cov=backend/app`, `docker compose up --build` |
