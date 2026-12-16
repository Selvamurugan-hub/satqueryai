# SatQuery AI (`SIH26167`) — Complete Guide, Architecture, Audit & Fix Roadmap

> **What this document is:** A complete, easy-to-read breakdown of the **SatQuery AI** project (`c:\Project_2.0\Hackathon_project`), created for **Smart India Hackathon (SIH) 2026 — Problem Statement `SIH26167`** (issued by **ISRO** `[Indian Space Research Organisation]`).
>
> **How to read this file:** Every technical term, acronym, library, or security concept has a simple explanation placed right beside it inside square brackets `[like this]` so anyone can understand the entire system without needing a specialized background.
>
> **Verified Test Status:** On 2026-12-16, running the 5 automated tests in `backend/tests/test_backend.py` inside a temporary isolated folder passed **5/5** (`python -m pytest`), with 12 minor deprecation warnings `[notices about older Python datetime/httpx functions]`. Frontend typecheck and build commands were not run locally because `frontend/node_modules` `[installed JavaScript libraries folder]` is not present on disk.

---

## Table of Contents

1. [Understanding the Problem & All Project Requirements](#1-understanding-the-problem--all-project-requirements)
2. [How the System Is Built (Architecture at Every Level)](#2-how-the-system-is-built-architecture-at-every-level)
3. [What Has Been Built So Far (Completed Features)](#3-what-has-been-built-so-far-completed-features)
4. [What Is Missing or Broken (Tasks That Must Be Fixed)](#4-what-is-missing-or-broken-tasks-that-must-be-fixed)
5. [Tech Stack Audit: Is Everything Used Here Ideal?](#5-tech-stack-audit-is-everything-used-here-ideal)
6. [How to Upgrade This to Impress Hackathon Judges](#6-how-to-upgrade-this-to-impress-hackathon-judges)
7. [All Security & Reliability Vulnerabilities (and Exact Fixes)](#7-all-security--reliability-vulnerabilities-and-exact-fixes)
8. [Step-by-Step Action Plan (Priority Checklist)](#8-step-by-step-action-plan-priority-checklist)

---

## 1. Understanding the Problem & All Project Requirements

### 1.1 The Real-World Problem (`SIH26167` — ISRO / Space Technology)

- **Official Title:** *SatQuery AI – An Interactive Vision-Language Assistant for Multimodal Remote Sensing Image Analysis through Text Queries.*
- **What "Remote Sensing" means:** `Remote Sensing` `[studying Earth from space using satellite cameras and radar sensors]` produces huge satellite photos every day from missions such as **Cartosat-2S**, **Resourcesat**, **RISAT** `[Indian ISRO satellites]`, **Sentinel-1/2**, and **Landsat** `[European and US Earth-monitoring satellites]`.
- **Why it is hard today:** Regular people—like disaster rescue teams, city planners, or agriculture officers—cannot easily analyze raw satellite files. Today, doing so requires complex desktop **GIS** `[Geographic Information System — specialized mapping software like QGIS or ArcGIS]` skills, manual **radiometric calibration** `[adjusting raw sensor brightness values so measurements are physically accurate]`, **band math** `[formulas combining invisible light colors to measure plants or water]`, and **co-registration** `[lining up two photos taken on different days so the exact same building sits on the exact same pixel]`.
- **What SatQuery AI must do:** Let a user upload satellite images—**Optical** `[normal visible-light photos]`, **Multispectral** `[photos with extra invisible color layers like infrared]`, and **SAR** `[Synthetic Aperture Radar — microwave radar that sees through clouds and at night]`—ask a question in plain English, and receive **verified, visual, zero-hallucination** `[the AI never invents or guesses fake facts]` answers backed by highlighted maps and downloadable reports.

---

### 1.2 Functional Requirements `[What the Software Must Do]`

| ID | Requirement Area | Plain-English Meaning & Technical Goal |
|---|---|---|
| **FR-1** | **Multimodal File Upload** | Accept Optical **RGB** `[Red, Green, Blue color photos]`, Multispectral images with **NIR / SWIR / RedEdge** `[invisible infrared light layers showing crop health, water, and moisture]`, and **SAR** `[radar]` files (`PNG`, `JPG`, `TIFF` `[standard picture formats]`, `GeoTIFF` `[a satellite photo that also stores real-world GPS map coordinates inside the file]`). Must preserve **CRS / EPSG** `[map projection rulebook]`, **affine transform** `[math mapping pixels to map coordinates]`, and **GSD** `[Ground Sample Distance — how many real meters each pixel covers]`. |
| **FR-2** | **Smart Query Routing (`Agentic`)** | Automatically read the user's question + uploaded image types and pick the right tool (`CHANGE_DETECTION`, `OPTICAL_SAR_ANALYSIS`, `SINGLE_IMAGE_ANALYSIS`, `OBJECT_LOCALIZATION`, `VISUAL_QUESTION_ANSWERING`, or `GENERAL_IMAGE_ANALYSIS`), while supporting manual override `[letting the user force a specific tool]`. |
| **FR-3** | **Vision-Language Q&A (`VQA`)** | Answer open-ended questions (e.g., *"How many ships are near the north dock?"*) using a **VLM** `[Vision-Language Model — an AI that understands both images and text]` grounded in real image data. |
| **FR-4** | **Object Finding (`Visual Grounding`)** | Find objects (buildings, ships, roads, rivers, crops, flood zones) requested in text, draw **bounding boxes** `[coordinate rectangles (xmin, ymin, xmax, ymax) around detected items]` and **segmentation masks** `[pixel-by-pixel color highlights covering each object]`, with confidence scores. |
| **FR-5** | **Before/After Change Detection** | Take two **bi-temporal** `[taken on two different dates]` images, align them spatially, filter sensor noise, highlight what changed (new buildings, cut forests, flooded farms), and provide an interactive split comparison slider. |
| **FR-6** | **Optical + Radar (`SAR`) Fusion** | Clean radar **speckle noise** `[grainy salt-and-pepper static in radar photos]` using radar filters (`Lee / Frost` `[specialized radar noise-smoothing math]`), separate smooth water from metal/concrete via **backscatter** `[how strongly radar waves bounce back]`, and merge radar texture with optical colors. |
| **FR-7** | **Scientific & Map Measurements** | Compute real **spectral indices** `[plant/water formulas: NDVI, NDWI, NDBI, VARI, GLI]` and convert pixel counts into physical map units (**hectares**, **km²**, and **Lat/Lon** `[latitude/longitude GPS points]`). |
| **FR-8** | **Zero-Hallucination & Audit Proof** | Clearly label whether results came from simple math rules (`BASELINE / DEMO MODE`) or neural AI (`is_baseline = False`), display **confidence rationale** `[why the system trusts the score]`, and log which tools ran and how fast. |
| **FR-9** | **Studio Dashboard & Exports** | Provide an interactive canvas (zoom, pan, slider, layer toggles), searchable history, analytics charts, downloadable **PDF** `[printable intelligence dossier]`, and **GeoJSON** `[map vector files that open directly in QGIS/ArcGIS]`. |

---

### 1.3 Non-Functional Requirements `[Quality, Speed & Safety Rules]`

- **NFR-1 — Speed & Scale:** Heavy satellite files or AI models must run in an **async worker queue** `[background job line so the website stays responsive while computing]`; database queries must use **indexes** `[fast lookup tables]` and avoid **N+1 queries** `[slow loops that hit the database 50 times instead of once]`.
- **NFR-2 — Security & Access Control:** Check actual file contents (`magic bytes` `[the true file signature inside the file header]`), stop **decompression bombs** `[tiny compressed files that expand into gigabytes of RAM]`, clean user text before building PDFs, protect delete/admin **endpoints** `[server URLs]` with logins, and run containers as a **non-root user** `[limited-permission account]`.
- **NFR-3 — Clean Plug-and-Play Design:** Keep the modular `AnalysisTool` plugin interface so real deep-learning models (`ChangeFormer_V2`, `CLIP-RS`, `SAM-RS` `[AI models for satellite change detection, text-image matching, and object cutting]`) can be plugged in cleanly, package with **Docker Compose** `[one-command container launcher]` with persistent storage, and maintain automated tests.

---

## 2. How the System Is Built (Architecture at Every Level)

### 2.1 End-to-End Request Flow

```mermaid
flowchart TB
    User["User Browser (Analyst / Judge)"] -->|"HTTP Port 3000"| Next["Frontend: Next.js 14 Studio<br/>(frontend/app/* & components/*)"]
    Next -->|"Proxy Rewrite via next.config.js<br/>/api/*, /static/*, /reports/*"| FastAPI["Backend API Gateway: FastAPI Port 8000<br/>(backend/app/main.py & endpoints.py)"]

    FastAPI -->|"Save & Read Records"| DB[("SQLite Database: satquery.db<br/>Tables: ImageAsset, AnalysisRecord")]
    FastAPI -->|"Save & Read Files"| Disk[("Local Folders<br/>data/uploads, data/outputs, data/samples, reports")]
    FastAPI -->|"POST /api/analyze"| Controller["AgentController<br/>(backend/app/agents/controller.py)"]

    Controller -->|"Step 1: Pick Task Type"| Classifier["TaskClassifier<br/>(backend/app/agents/classifier.py)"]
    Controller -->|"Step 2: Pick Registered Tool"| Registry["ToolRegistry<br/>(backend/app/analysis/base.py)"]

    Registry --> T1["SingleImageAnalyzer"]
    Registry --> T2["ChangeDetectionAnalyzer"]
    Registry --> T3["OpticalSARAnalyzer"]
    Registry --> T4["ObjectLocalizationAnalyzer"]
    Registry --> T5["VQAAnalyzer"]

    T1 & T2 & T3 & T4 & T5 -->|"Write Overlay & Heatmap PNGs"| Disk
    FastAPI -->|"GET /api/analyses/:id/report"| PDF["ReportLab PDF Engine<br/>(backend/app/services/pdf_report.py)"]
    PDF --> Disk
```

---

### 2.2 Layer-by-Layer Architecture Explained

1. **Frontend Layer (`frontend/`) — What the User Sees**
   - Built with **Next.js `14.2.5`** (locked `14.2.35`) `[React web framework using App Router page folders]`, **React `18.3.1`**, **TypeScript `5.5.4`** `[JavaScript with strict type checking]`, **Tailwind CSS `3.4.7`** `[utility-class styling toolkit]`, **Recharts `2.12.7`** `[charting library]`, and **Lucide React** `[icon pack]`.
   - **Pages:**
     - `/` (`frontend/app/page.tsx`): Home dashboard with **KPI** `[Key Performance Indicator]` cards, sample presets, embedded Analysis Studio, recent activity table, and task distribution bar chart.
     - `/analyze` (`frontend/app/analyze/page.tsx`): Full Studio workspace; opens saved runs via `?id=...` or sample presets via `?preset=...`.
     - `/history` (`frontend/app/history/page.tsx`): Searchable, filterable table of past analyses with Open, Download PDF, and Delete actions.
     - `/reports` (`frontend/app/reports/page.tsx`): Card grid to search and download generated PDF reports.
     - `/settings` (`frontend/app/settings/page.tsx`): Light/Dark theme switcher, backend health/telemetry viewer, and "Clear All History" button.
     - `/about` (`frontend/app/about/page.tsx`): Visual overview of the `SIH26167` architecture and tech stack.
   - **API Proxy (`frontend/next.config.js`):** Rewrites `/api/*`, `/static/*`, and `/reports/*` requests to `NEXT_PUBLIC_BACKEND_URL` (defaults to `http://127.0.0.1:8000` locally, or `http://backend:8000` inside Docker).

2. **Backend API Layer (`backend/app/main.py` & `backend/app/api/endpoints.py`) — The Server Doorway**
   - On startup, automatically creates database tables (`Base.metadata.create_all`) and generates 5 synthetic `[computer-drawn]` sample image sets (`generate_sample_datasets()`).
   - Exposes **11 REST endpoints** `[web routes accepting and returning JSON data or files]` for uploading images, loading samples, running analyses, listing/fetching/deleting history, downloading PDFs, dashboard metrics, health checks, and system status.
   - Serves uploaded images, generated heatmaps/overlays, sample images, and PDF files directly via FastAPI `StaticFiles` `[direct file-serving mounts]` at `/static/uploads`, `/static/outputs`, `/static/samples`, and `/reports`.

3. **Agentic Orchestration Layer (`backend/app/agents/`) — The Decision Maker**
   - `TaskClassifier.classify()` (`classifier.py`): Inspects the query text and whether 1 or 2 images (or SAR modality) are provided, routing to one of 6 task categories.
   - `AgentController.process_query()` (`controller.py`): Confirms image files exist on disk, gracefully falls back if a 2-image task was requested with only 1 image, looks up the matching tool from `tool_registry` `[the central list of active tools]`, measures runtime, and attaches `execution_summary` telemetry `[data showing which tools ran and how long they took]`.

4. **Analysis Plugin Layer (`backend/app/analysis/`) — The Image Processors**
   - `AnalysisTool` **ABC** `[Abstract Base Class — a Python blueprint requiring every tool to implement can_handle() and execute()]` and `ToolRegistry` (`base.py`).
   - Five baseline **CV** `[Computer Vision — mathematical image processing]` classes register themselves automatically into `tool_registry` when imported.

5. **Database & Reporting Layer (`backend/app/models/`, `backend/app/services/`)**
   - **SQLite (`satquery.db`)** `[a single-file local database]` via **SQLAlchemy ORM** `[Object-Relational Mapper — connects Python classes to database tables]` with two tables:
     - `ImageAsset`: Stores uploaded file ID, original filename, disk path, file format, byte size, width, height, channels, and modality (`OPTICAL`, `SAR`, `MULTISPECTRAL`).
     - `AnalysisRecord`: Stores analysis ID, task type, user query, primary/secondary image IDs, status, answer text, bullet findings, confidence score + rationale, `is_baseline` flag, `visual_evidence` **JSON** `[JavaScript Object Notation — structured text data]`, `execution_summary` JSON, `statistics` JSON, and `report_path`.
   - **ReportLab Engine (`pdf_report.py`):** Builds letter-sized PDF intelligence dossiers containing metadata, executive summary, bullet findings, visual evidence images, and execution telemetry.

6. **Container Setup (`docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`)**
   - Defines 2 **Docker containers** `[isolated software boxes]`: `satquery-backend` (Python `3.10-slim`, port `8000`) and `satquery-frontend` (Node `20-alpine` **multi-stage build** `[two-step build that shrinks the final container]`, port `3000`).
   - Mounts host `./data` and `./reports` folders into `/app/data` and `/app/reports` inside the backend container.

---

## 3. What Has Been Built So Far (Completed Features)

### 3.1 Backend Features Already Working
- **Image Upload & Profiling (`POST /api/upload`):** Checks file extension & byte limit, saves file with a **UUID** `[long random unique ID]` to `data/uploads/`, reads width/height/channel count via OpenCV/PIL, and saves an `ImageAsset` row.
- **5 Built-In Synthetic Sample Datasets (`backend/app/utils/sample_generator.py`):** Generates **deterministic** `[identical repeatable]` `600×600` demo images for:
  1. `urban_expansion` (2020 green land + river vs. 2024 highway + industrial buildings)
  2. `agriculture_canopy` (grid crop parcels + circular irrigation pivot)
  3. `coastal_harbor_sar` (optical harbor with ships + simulated speckle-noisy SAR radar image)
  4. `deforestation` (rainforest canopy vs. fishbone logging roads & cleared plots)
  5. `disaster_flood` (normal river basin vs. widespread muddy flood inundation)
- **5 Baseline Mathematical Analyzers:**
  - `SingleImageAnalyzer`: Computes RGB stats, **VARI** `[Visible Atmospherically Resistant Index — a greenness proxy using only Red/Green/Blue]`, water color mask, **Canny edge density** `[percentage of pixels along sharp outlines like roads or roofs]`, a Matplotlib band histogram PNG, a VARI overlay PNG, and a cyan edge map PNG.
  - `ChangeDetectionAnalyzer`: Resizes image B to A, runs **SSIM** `[Structural Similarity Index — compares textures between two pictures]`, Gaussian blur + **Otsu thresholding** `[automatic change cutoff]` + **morphological open/close cleanup** `[erasing tiny speckle dots and filling small holes]`, **8-connected components** `[grouping neighboring changed pixels into object clusters]` (top 15 boxes), and classifies changes into vegetation loss (red), vegetation gain (green), or structural/soil change (amber).
  - `OpticalSARAnalyzer`: Resizes SAR to optical, runs `cv2.bilateralFilter` smoothing, `log10` brightness scaling, flags low-backscatter water (`< 35`) and high-backscatter urban/metal (`> 190`), creates an **HSV fusion** `[mixing Optical colors with SAR radar roughness]`, a **Viridis** `[green-yellow-blue scientific color scale]` SAR intensity map, and an **Inferno** `[black-red-yellow heat palette]` cross-sensor difference heatmap.
  - `ObjectLocalizationAnalyzer`: Searches query keywords for 5 classes (`buildings`, `water_bodies`, `vegetation`, `roads`, `ships`), creates rule-based OpenCV/VARI masks, extracts **contours** `[outer object border lines]` + bounding boxes, and outputs annotated box + segmentation mask PNGs.
  - `VQAAnalyzer`: Checks query keywords (`water`, `building`, `vegetation`, `dominant land cover`, or fallback), inserts precomputed percentages into response templates, and blurs the matching mask into a **`COLORMAP_TURBO`** `[bright rainbow heat scale]` attention heatmap.
- **PDF Dossier Export (`GET /api/analyses/{id}/report`):** Produces downloadable PDF reports.
- **Audit & Dashboard APIs:** History list/detail/delete/clear-all, dashboard counts, `/api/health`, `/api/system/status`.
- **Automated Backend Tests (`backend/tests/test_backend.py`):** 5 `TestClient` `[simulated web client for automated testing]` integration tests covering health, sample presets, change detection + PDF, VQA, and Optical+SAR fusion.

### 3.2 Frontend Features Already Working
- **Interactive Studio (`/` and `/analyze`):** Preset cards, drag-and-drop `ImageDropzone` with modality selector, `QueryInput` with suggested prompts & task override dropdown, `VisualizerCanvas` (layer switching, zoom/pan, cursor position readout, `ComparisonSlider` draggable split bar, `SideBySideViewer`), `StatisticsPanel` (Recharts bar chart + metric tiles), and `AIInsightsPanel` (Summary, Key Findings, Metrics, Alerts tabs + Copy + PDF button).
- **Supporting Pages:** Light/Dark theme toggle (`ThemeProvider`), responsive `Navbar` + `Sidebar`, `/history` (search, task filter, delete), `/reports` (PDF card grid), `/settings` (telemetry & DB clear), and `/about` (architecture diagram).

---

## 4. What Is Missing or Broken (Tasks That Must Be Fixed)

### 4.1 Priority 0 (P0) — Critical Core Gaps & Major Bugs

#### 1. No Real Vision-Language AI or Deep Learning Models Exist Yet
- **Where:** `backend/app/agents/classifier.py:11-50`, all 5 files in `backend/app/analysis/`, `endpoints.py:575`.
- **What is wrong:** Every analyzer has `is_baseline = True` `[rule-based demo mode]`. `TaskClassifier` is purely `if "word" in query` keyword matching, and `VQAAnalyzer` fills hardcoded sentence templates. Even though `/api/system/status` and `/about` mention `ChangeFormer_V2`, `CLIP-RS`, and `SAM-RS` `[deep-learning AI satellite models]`, **zero neural network weights or VLM APIs are wired in**. Any natural question outside simple keywords falls back to a generic brightness/vegetation percentage summary (`vqa.py:111-114`).
- **What to do:** Plug real VLM/LLM routing + deep-learning vision adapters (`Qwen2.5-VL` / `GeoChat` / `Gemini API` + `RemoteCLIP` / `SAM-RS` / `ChangeFormer`) into the existing `AnalysisTool` registry, keeping the OpenCV/GIS math tools as verifiable helper tools for the AI.

#### 2. GeoTIFF & Multispectral Support Is Broken End-to-End
- **Where:** `config.py:33`, `backend/requirements.txt`, `endpoints.py:49`, `change_detection.py:30-31`, `localization.py:27`, `vqa.py:27`, `optical_sar.py:51`, `single_image.py:39`, `ImageDropzone.tsx:101,181`, `VisualizerCanvas.tsx:255`.
- **What is wrong:**
  - The UI tells users they can upload **GeoTIFF** (`PNG, JPG, TIFF, GeoTIFF`), and `config.py` allows `.tif`, `.tiff`, `.geotiff`, **but `requirements.txt` has no GIS raster library** (`rasterio`, `pyproj`, `shapely`, `geopandas` `[Python libraries built to read GPS map files and compute real-world areas]` are all missing).
  - `change_detection.py`, `localization.py`, and `vqa.py` call `cv2.imread()` **without** `cv2.IMREAD_UNCHANGED`, which crushes **16-bit (`0–65535`)** or **float32** `[high-precision decimal satellite values]` down to **8-bit (`0–255`)** `[standard screen photo shades]`.
  - `optical_sar.py:51` runs `sar_gray.astype(np.uint8)` before filtering, which wraps/corrupts 16-bit or float32 SAR radar backscatter values.
  - `single_image.py:39` slices `bgr[:, :, :3]`, throwing away channels 4+ (NIR/SWIR), making true `NDVI`/`NDWI` impossible even though `classifier.py:46` routes `"ndvi"` queries there.
  - Frontend `<img>` tags point directly to `/static/uploads/<uuid>.tif` — **web browsers cannot display `.tif` or `.geotiff` inside `<img>` tags**, resulting in broken image icons!
- **What to do:** Install `rasterio` + `pyproj` + `shapely`; extract CRS, bounds, band count, and GSD on upload; auto-generate an 8-bit PNG web preview alongside the raw raster for every `.tif`/`.geotiff` file; compute real multi-band `NDVI`/`NDWI`/`NDBI` when NIR/SWIR bands exist.

#### 3. Bounding Boxes Disappear on History Reload and Are Never Drawn on the Canvas
- **Where:** `backend/app/models/analysis.py:19-43`, `backend/app/api/endpoints.py:271-286, 407`, `frontend/components/analyze/VisualizerCanvas.tsx:34`.
- **What is wrong:**
  - `AnalysisRecord` in the database has **no `bounding_boxes` column**, so `POST /api/analyze` returns boxes once, and `GET /api/analyses/{id}` hardcodes `bounding_boxes=None`. Reloading any saved analysis from `/history` loses all detected boxes.
  - `VisualizerCanvas.tsx` accepts `boundingBoxes` in its **props** `[inputs passed from a parent screen down to a child UI block]` (`page.tsx:313` and `analyze/page.tsx:202` pass it in), **but never reads or renders `boundingBoxes` anywhere**. The user only sees static boxes baked into a PNG by `ObjectLocalizationAnalyzer`, and `ChangeDetectionAnalyzer` boxes are never drawn at all!
- **What to do:** Add `bounding_boxes = Column(JSON, default=list)` to `AnalysisRecord`, save/return them in `endpoints.py`, and render interactive clickable **SVG** `[Scalable Vector Graphics — crisp interactive shapes drawn in the browser]` boxes inside `VisualizerCanvas.tsx`.

#### 4. Misleading Scientific Claims & Computer Vision Bugs
- **Fake Co-Registration (`change_detection.py:42`, `optical_sar.py:38`, `AIInsightsPanel.tsx:328`):** The code only runs `cv2.resize()` to force identical dimensions—it never aligns shifted, rotated, or offset images (`ORB`/`AKAZE`/`ECC` **homography** `[feature-matching math that rotates, shifts, and stretches two photos so they line up]` or georeferenced overlap). Yet `AIInsightsPanel.tsx` prints `"Sensor Co-Registration Validated"` on every single analysis, even single-image runs!
- **Otsu Noise-Floor Bug (`change_detection.py:63`):** Pure Otsu thresholding always splits an image into two brightness groups. On two nearly identical images with tiny camera/compression noise, Otsu can falsely mark **30–50% of pure noise pixels as "changed"** because there is no minimum difference floor (`max(otsu, min_floor)`).
- **Inverted Confidence Formula (`change_detection.py:198`):** `confidence = round(0.85 + min(0.10, score * 0.1), 2)` bases confidence on global `SSIM` similarity (`score`), giving identical unchanged images `0.95` and heavily changed scenes lower confidence.
- **Fake Lee Filter (`optical_sar.py:51`):** Runs `cv2.bilateralFilter` (an additive photo smoother) and labels it a radar `Lee-Proxy` speckle filter (true Lee filtering models multiplicative radar noise variance).
- **Sobel Label Mismatch (`single_image.py:85, 190`):** Claims `"SobelEdgeAnalyzer"` in `tools_invoked` while only executing `cv2.Canny`.
- **Dim VQA Attention Map (`vqa.py:124-125`):** Blurring thin 1-pixel Canny edges with a `21×21` **Gaussian blur** `[smoothly averaging nearby pixels]` dilutes pixel brightness before applying `COLORMAP_TURBO`, washing out the heatmap unless normalized back to `0–255`.

---

### 4.2 Priority 1 (P1) — Functional Bugs, Dead UI & Broken Docker Setup

1. **Docker Build & Data Persistence Bugs:**
   - `backend/Dockerfile:8` installs `libgl1-mesa-glx`, which was removed in modern Debian (`python:3.10-slim` uses `libgl1`, and `opencv-python-headless` does not even need **OpenGL** `[desktop 3D graphics library]`).
   - `backend/Dockerfile:17-18` copies local `data/` and `reports/` directly inside the image (`COPY data`, `COPY reports`), baking test clutter into builds.
   - `docker-compose.yml` mounts `./data` and `./reports` on the host, **but does not mount a volume for `satquery.db`**. Rebuilding or recreating the `backend` container wipes the SQLite database while leaving orphaned files on disk!
   - `frontend/Dockerfile:7` runs `npm install` instead of deterministic **`npm ci`** `[clean exact install from package-lock.json]`, and both Dockerfiles run processes as `root` `[unrestricted admin user]`.

2. **PDF Report Omissions & Distortion (`pdf_report.py` & `endpoints.py:452-487`):**
   - `endpoints.py:462-475` never passes `record.statistics` or `bounding_boxes` into `generate_pdf_report()`.
   - `pdf_report.py:164` slices `evidence_images[:4]`. When an analysis has 2 input images + 3 output overlays (5 images total), the 3rd overlay is silently dropped from the PDF.
   - `pdf_report.py:166` forces all images into `3.2*inch × 2.2*inch` without `preserveAspectRatio=True` `[setting that stops images from getting stretched or squashed]`, distorting square `600×600` satellite images.
   - `AnalysisRecord.report_path` (`models/analysis.py:42`) is never populated; every click re-builds the PDF from scratch.

3. **Frontend Dead Code, Unwired Widgets & UX Bugs:**
   - `frontend/components/analyze/ExecutionTelemetry.tsx` (181 lines) is completely unused **dead code** `[leftover file never imported anywhere]`.
   - `framer-motion` (`^14.0.0` in `frontend/package.json:13`) `[UI animation library]` is listed as a dependency and advertised on `/about` (`about/page.tsx:178`) but is never imported anywhere.
   - `Navbar.tsx:117-122` shows `(Ctrl+K)` / `⌘K`, but has no keyboard shortcut listener attached.
   - `Navbar.tsx:39-42` shows fake **hardcoded** `[fixed/static sample text]` notifications (`"5m ago"`), and `Navbar.tsx:168-172` shows a green `"Engine Online"` dot even if the backend server is offline.
   - `Sidebar.tsx:206-214` hardcodes `~0.45s` latency instead of fetching `/api/dashboard`.
   - `AIInsightsPanel.tsx:78` computes `urbanPct` and never uses it.
   - `analyze/page.tsx:51-59` fails to clear `analysisResult` or `taskOverride` when switching `?preset=...` from the sidebar, leaving old answers on screen next to new images.
   - `page.tsx` and `analyze/page.tsx` copy-paste ~170 lines of identical Studio code instead of sharing one `<StudioWorkspace />` component.
   - `ComparisonSlider.tsx:88` only starts dragging if you grab the 2px-wide vertical line (not anywhere on the image) and has no `onTouchEnd` handler.
   - `VisualizerCanvas.tsx:65-70` displays `cursorPos` as raw CSS box pixels instead of true satellite pixel coordinates `(X, Y)` adjusted for pan, zoom, and **letterboxing** `[empty dark bars around an image inside a differently shaped box]`.
   - `endpoints.py:255-257` silently turns a nonexistent `secondary_image_id` into `None` instead of returning HTTP `404` `[Not Found error]`.
   - `endpoints.py:188-215` (`POST /api/samples/load/{sample_key}`) writes a brand-new UUID copy of sample PNGs into `data/uploads/` on every click (already causing 23 duplicate PNGs in `data/uploads/`).
   - `endpoints.py:519` calculates `avg_processing_time` from only the most recent 6 records instead of using **`SQL AVG()`** `[asking the database to average all rows directly]`.

---

### 4.3 Priority 2 (P2) — Code Cleanup & Modernization

- Replace deprecated `datetime.datetime.utcnow()` (`models/analysis.py:17,43`, `endpoints.py:335`, `pdf_report.py:100`) with timezone-aware `datetime.datetime.now(datetime.timezone.utc)`.
- Prevent the light-to-dark **FOUC** `[Flash of Unstyled Content — brief bright flicker before saved Dark Mode loads]` caused by reading `localStorage` `[small saved browser settings]` inside `useEffect` `[React code that runs after page display]` in `frontend/lib/theme.tsx`.
- Replace blocking browser popups (`window.confirm()` / `window.alert()` in `history/page.tsx` and `settings/page.tsx`) with clean React confirmation modals and toast banners.
- Remove committed generated files (`data/uploads/*`, `data/outputs/*`, `reports/*.pdf`) from git history/tracking and list them in `.gitignore` `[files Git should ignore]`.

---

## 5. Tech Stack Audit: Is Everything Used Here Ideal?

| Technology Layer | What You Have Now | Honest Verdict | What Should Be Changed & Why |
|---|---|---|---|
| **AI & Vision-Language Brain** | Keyword `TaskClassifier` + 5 rule-based OpenCV scripts | **Not Ready for Judges** | **Must upgrade.** Misses the core `SIH26167` requirement ("Vision-Language Assistant"). Add an **LLM** `[Large Language Model]` router + real **VLM** (`Qwen2.5-VL` / `GeoChat` / `Gemini API`) backed by pretrained RS vision adapters (`RemoteCLIP`, `SAM-RS`, `ChangeFormer`). |
| **Web Frontend** | Next.js 14 App Router + TypeScript + Tailwind + Recharts | **Strong Choice** | Keep this stack! Remove unused `framer-motion` (or use it for transitions), extract a shared `<StudioWorkspace />` component, and keep unoptimized image rendering only where needed for custom canvases. |
| **Satellite Map Canvas** | `<img>` tags + CSS `transform` (`VisualizerCanvas`) | **Too Basic for GIS** | Keep `ComparisonSlider` for quick pixel inspection, **plus add a real interactive map viewer** (`Leaflet` or `MapLibre GL` + `GeoRasterLayer` `[web map tools like Google Maps that overlay GeoTIFFs]`) to show real GeoTIFF footprints, GPS grids, and clickable GeoJSON shapes. |
| **Backend Web Server** | FastAPI + Pydantic v2 + Uvicorn | **Excellent Choice** | Keep FastAPI. Add a background job queue (**FastAPI `BackgroundTasks`**, or **Redis + ARQ/Celery** `[task queue preventing browser timeouts]`) for slow AI/GeoTIFF jobs, **SSE** `[Server-Sent Events — live step-by-step progress streaming]`, and `slowapi` `[request rate limiter]`. |
| **Geospatial Image Processing** | OpenCV + NumPy + Scikit-Image + PIL | **Missing GIS Core** | **Must add `rasterio`, `pyproj`, `shapely`, `geopandas`** `[Python libraries built for real map projections and coordinates]`. OpenCV handles 8-bit CV fast, but cannot read multi-band GeoTIFF projections, CRS, or float32 radar backscatter natively. |
| **Database** | SQLite (`satquery.db`) + SQLAlchemy | **OK for Demo, Weak at Scale** | Enable SQLite **WAL mode** `[Write-Ahead Logging — allows simultaneous reads/writes without locking]`, add `ForeignKey` links and indexes; offer **PostgreSQL + PostGIS** `[scalable database supporting GPS polygon search]` in `docker-compose.yml` for production scale. |
| **PDF Reporting** | ReportLab | **Good, Needs Fixes** | Keep ReportLab (fast, pure Python). Fix XML text escaping, image aspect ratios, include statistics & bounding boxes, and add **GeoJSON** + **CSV** `[spreadsheet file]` exports. |
| **Containers (`Docker`)** | Multi-stage Next.js + Python 3.10-slim | **Needs Fixes** | Fix `libgl1-mesa-glx`, add **`.dockerignore`** `[list of folders Docker skips when building]`, mount a volume for SQLite DB, use `npm ci`, run as non-root `USER`, and add an optional GPU profile for PyTorch AI models. |

---

## 6. How to Upgrade This to Impress Hackathon Judges

To transform SatQuery AI from a *"clean UI with basic OpenCV scripts"* into an **ISRO / SIH Grand Finale winner**, focus on these 6 high-impact upgrades:

1. **Neuro-Symbolic Agent Architecture (`VLM Brain + Verifiable GIS Tools`):**
   - `Neuro-Symbolic` `[combining flexible AI language reasoning ("neuro") with strict, verifiable math tools ("symbolic")]`: Instead of an LLM guessing answers from thin air (causing hallucinations) *or* rigid `if/else` templates, let an LLM/VLM **Planner** read the question, call deterministic Python/PyTorch tools (`compute_ndvi`, `run_changeformer`, `sar_lee_filter`, `sam_segment`), and write the final answer **strictly from the verified numbers returned by those tools**.
   - Stream a live **"Agent Thought & Tool Trace"** in the UI (e.g., `1. Parsed intent → 2. Loaded 10m Sentinel-2 bands B4/B8 → 3. Computed NDVI delta → 4. Grounded 12 clusters`).

2. **Real GeoTIFF Coordinates & Physical Area Units (Hectares / km² / GPS):**
   - Demonstrate with real **Sentinel-2 (12-band optical)** and **Sentinel-1 (SAR)** GeoTIFF samples. Using `rasterio` + `pyproj`, convert pixel masks into real-world measurements:  
     *"Forest loss detected across **42.6 hectares (0.43 km²)** centered at **19.124° N, 73.018° E**."*
   - Add a **Download GeoJSON** button so any GIS analyst can drag detected polygons straight into QGIS.

3. **Interactive Band Composer (For True Multispectral Satellites):**
   - Let users toggle live spectral views on multi-band GeoTIFFs: **True Color (B4-B3-B2)**, **False-Color Infrared (B8-B4-B3)**, **NDVI** `[Vegetation Health]`, **NDWI** `[Water Mapping]`, and **NDBI** `[Urban Built-up Index]`—complete with a live threshold slider!

4. **Live Satellite Catalog Integration (`STAC AOI Search`):**
   - Add an interactive map where judges can draw an **AOI** `[Area of Interest — a box drawn on the map]` over **any location in India** (e.g., Wayanad, Joshimath, Chennai coast), pick two dates, and pull real public **Sentinel-1/2 Cloud-Optimized GeoTIFFs** (`COG` `[map files streamed quickly piece-by-piece over the internet]`) via public **STAC** `[SpatioTemporal Asset Catalog — searchable online satellite archive]` APIs (e.g., Earth Search / Microsoft Planetary Computer), then ask natural-language questions about them!

5. **Multi-Turn Chat & Clickable Bounding Boxes:**
   - Allow follow-up questions in the same workspace (*"Now zoom into the top-right cluster and check its SAR backscatter"*).
   - Make bounding boxes clickable on the canvas: hovering or clicking `"Ship #2"` highlights the box, zooms in, and displays its length/width in meters and GPS center.

6. **Quantitative Benchmark Page (`/benchmarks`):**
   - Add a dedicated evaluation tab showing measured accuracy scores (`mIoU` `[mask overlap score]`, `F1` `[detection accuracy]`, **Confusion Matrix** `[accuracy scorecard table]`, latency) on official `SIH26167` datasets (**RSVQA**, **VRSBench**, **CDVQA**, **BigEarthNet**), comparing `Baseline OpenCV` vs. `Fine-Tuned VLM / Neural Adapters`.

---

## 7. All Security & Reliability Vulnerabilities (and Exact Fixes)

Below are all **11 vulnerabilities** identified in the codebase, ordered from highest risk (`CRITICAL`) to lowest (`LOW-MEDIUM`), with plain-English explanations and exact fixes.

---

### Vulnerability 1 — `CRITICAL`: Insecure CORS Wildcard with Credentials
- **Where:** `backend/app/core/config.py:36-42`, `backend/app/main.py:30-36`
- **In plain English:** **CORS** `[Cross-Origin Resource Sharing]` tells the browser which websites are allowed to talk to your backend server. Setting `CORS_ORIGINS = [..., "*"]` (meaning *"allow EVERY website on the internet"*) together with `allow_credentials=True` (`allow cookies/logins`) breaks browser security rules and allows malicious external pages to interact with your API if authentication is added.
- **How to fix:**
  1. Remove `"*"` from `CORS_ORIGINS` in `config.py`.
  2. Load allowed frontend domains from `.env` (e.g., `["http://localhost:3000", "http://127.0.0.1:3000"]`).
  3. Restrict `allow_methods` to `["GET", "POST", "DELETE", "OPTIONS"]` instead of `["*"]`.

---

### Vulnerability 2 — `CRITICAL`: Unauthenticated Destructive & Expensive Endpoints
- **Where:** `backend/app/api/endpoints.py:77, 169, 242, 434, 445`
- **In plain English:** Anyone on the network can call `DELETE /api/analyses` (`endpoints.py:445-450`) and wipe out the entire database history in 1 second—with no login, password, or API key. Anyone can also spam `POST /api/upload`, `POST /api/samples/load/{key}` (which writes duplicate PNG files on every click), or `POST /api/analyze` to fill the hard drive and freeze the CPU (**DoS** `[Denial of Service — crashing or slowing a server so real users cannot use it]`).
- **How to fix:**
  1. Add authentication (**JWT** `[JSON Web Token user login]` or `X-API-Key` header check) on all write/delete endpoints, especially `DELETE /api/analyses` and `DELETE /api/analyses/{id}`.
  2. Add rate limiting using `slowapi` (e.g., max 10 uploads/min and 20 analyses/min per IP).
  3. In `POST /api/samples/load/{sample_key}`, reuse an existing `ImageAsset` record if that sample was already loaded instead of copying PNG files onto disk every time.

---

### Vulnerability 3 — `HIGH`: PDF Markup / XML Injection & Server Crash (`500 Error`)
- **Where:** `backend/app/services/pdf_report.py:111, 129, 136`
- **In plain English:** ReportLab builds PDF text using `Paragraph(...)`, which parses **XML tags** `[special formatting code like <b>, <i>, <font>, or &]`. Currently, `user_query`, `nl_answer`, and `findings` are inserted directly without cleaning (`f"<i>\"{query_text}\"</i>"`). If a user types `"Check water < 10% & forest > 50%"`, ReportLab's parser sees broken `< 10% &` XML and **crashes with a 500 Internal Server Error**, or lets an attacker inject `<font>` / `<a href="...">` tags into official PDF reports.
- **How to fix:** Escape every dynamic/user string with `xml.sax.saxutils.escape` `[Python safety helper that turns <, >, and & into harmless plain text]` before passing it to `Paragraph()`:
  ```python
  from xml.sax.saxutils import escape
  safe_query = escape(str(query_text))
  ```

---

### Vulnerability 4 — `HIGH`: Upload Validation Bypass, Memory Exhaustion (`OOM`) & Decompression Bombs
- **Where:** `backend/app/api/endpoints.py:25-86`
- **In plain English:** There are 4 flaws in the upload handler:
  1. **Extension-only check (`endpoints.py:26`):** It only checks if the filename *ends* with `.png`/`.tif`. An attacker can rename an HTML/JavaScript file to `evil.png` and upload it; FastAPI then serves it under `/static/uploads/`.
  2. **Null filename crash (`endpoints.py:86`):** If `file.filename` is missing (`None`), `Path(None)` throws a `TypeError` crash.
  3. **RAM overflow (`endpoints.py:85`):** `content = await file.read()` loads the **entire** uploaded file into RAM *before* checking `MAX_UPLOAD_SIZE_MB`! A few simultaneous 1 GB uploads will crash the server (**OOM** `[Out of Memory]`).
  4. **Decompression Bomb:** Neither PIL nor OpenCV caps image dimensions. A tiny 2 MB compressed PNG claiming to be `100,000 × 100,000` pixels tries to allocate ~30 GB of RAM when decoded, freezing or crashing the server.
- **How to fix:**
  1. Validate `file.filename` is non-empty.
  2. Read uploads in small chunks (`64 KB` at a time), stopping immediately with **HTTP `413 Payload Too Large`** `[standard web error for oversized uploads]` once total bytes exceed `MAX_UPLOAD_SIZE_MB`.
  3. Verify **magic bytes** `[actual binary file header signature]` using `PIL.Image.open(...).verify()`, `rasterio.open(...)`, or `python-magic`—never trust the file extension alone.
  4. Set `Image.MAX_IMAGE_PIXELS = 40_000_000` (or reject dimensions above e.g. `8192 × 8192` unless using windowed GeoTIFF tiling), and serve static files with header **`X-Content-Type-Options: nosniff`** `[stops disguised files from running as web scripts]`.

---

### Vulnerability 5 — `HIGH`: Thread-Safety Bug in Matplotlib (`pyplot`) Under Concurrent Requests
- **Where:** `backend/app/analysis/single_image.py:8-10, 129-145`
- **In plain English:** FastAPI runs synchronous (`def`) routes inside a **multi-threaded worker pool** `[multiple requests running simultaneously in the same Python process]`. `SingleImageAnalyzer` uses `matplotlib.pyplot` (`plt.subplots`, `plt.savefig`, `plt.close`), which relies on a **single shared global chart state**. If two users run single-image analysis at the exact same moment, their histogram charts can mix together, leak memory, or crash!
- **How to fix:** Switch from `pyplot` to Matplotlib's thread-safe object-oriented canvas API:
  ```python
  from matplotlib.figure import Figure
  from matplotlib.backends.backend_agg import FigureCanvasAgg

  fig = Figure(figsize=(6, 3.5), facecolor="#0B132B")
  FigureCanvasAgg(fig)
  ax = fig.add_subplot(111)
  # ... draw on ax ...
  fig.savefig(str(hist_path), dpi=150, facecolor=fig.get_facecolor())
  ```

---

### Vulnerability 6 — `MEDIUM-HIGH`: Unbounded Disk Growth, Report Overwrite Race & Unprotected Static Files
- **Where:** `endpoints.py:434-451`, `pdf_report.py:19-20`, `main.py:42-45`
- **In plain English:**
  1. Deleting an analysis (`DELETE /api/analyses/{id}` or `DELETE /api/analyses`) removes the database row **but leaves all PNGs in `data/outputs/`, uploads in `data/uploads/`, and PDFs in `reports/` on disk forever**, eventually filling the server disk.
  2. Two simultaneous clicks on `GET /api/analyses/{id}/report` write over the exact same `SatQuery_Report_<id>.pdf` file at the same time while `FileResponse` is reading it (**race condition** `[two operations colliding on the same file]`), risking corrupted PDFs.
  3. Every uploaded image, overlay, and PDF is served publicly under `/static/*` and `/reports/*` without access checks.
- **How to fix:** Delete associated output/report files (and unreferenced uploads) on record deletion; write PDFs to a temporary file and atomically swap via **`os.replace()`** `[an instant file swap so nobody reads a half-written file]` (or cache `report_path` with a per-ID lock); gate static/report downloads behind auth when multi-user mode is enabled.

---

### Vulnerability 7 — `MEDIUM`: Raw Internal Error & Folder Path Leakage
- **Where:** `backend/app/api/endpoints.py:103, 340`
- **In plain English:** Returning `f"Analysis pipeline error: {str(e)}"` directly in HTTP `500` responses exposes internal server paths (like `C:\Project_2.0\...`), database details, and Python library errors to outsiders, helping attackers map your system internals.
- **How to fix:** Log the detailed error privately on the server (`logger.exception(...)` `[saves full crash details only in private server logs]`) and return a clean generic message to the client (e.g., `"Internal analysis error. Reference ID: <uuid>"`).

---

### Vulnerability 8 — `MEDIUM`: Database Slowdowns (`N+1 Queries`), Missing Constraints & SQLite Locks
- **Where:** `endpoints.py:356-357, 501-502`, `models/analysis.py:25-26`, `core/database.py:5-8`
- **In plain English:**
  1. Listing 50 history rows runs 1 query for `AnalysisRecord` + **50 extra queries** inside a Python loop for `ImageAsset` (**N+1 query bottleneck**).
  2. `primary_image_id` and `secondary_image_id` have no **Foreign Key** `[database link ensuring the referenced image actually exists]`, and `created_at` has no **index** `[fast sorting lookup]` even though every page sorts by newest first.
  3. Default SQLite locks the whole file during writes, causing `"database is locked"` errors under concurrent requests.
- **How to fix:** Add `ForeignKey("image_assets.id")` + SQLAlchemy `relationship()` with **`joinedload()`** `[fetches linked records in 1 combined query instead of 50 separate ones]`, add `index=True` on `created_at`, enable SQLite `PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;` on connection, and migrate to PostgreSQL/PostGIS for production.

---

### Vulnerability 9 — `MEDIUM`: Missing Path Containment Check in PDF Image Resolver
- **Where:** `backend/app/services/pdf_report.py:155-160`
- **In plain English:** The PDF builder extracts the filename from `image_url` (`url.split("/outputs/")[-1]`) and joins it onto `settings.OUTPUTS_DIR`. If database data is ever tampered with to contain `../../secret`, there is no check confirming the resolved path stays inside `OUTPUTS_DIR` (**Path Traversal** `[escaping out of a safe folder using ..]` risk).
- **How to fix:** Always verify containment using **`is_relative_to(...)`** `[Python check confirming the final path stays inside the allowed directory]` before reading:
  ```python
  full_p = (settings.OUTPUTS_DIR / fname).resolve()
  if full_p.is_relative_to(settings.OUTPUTS_DIR.resolve()) and full_p.is_file():
      ...
  ```

---

### Vulnerability 10 — `MEDIUM`: Broken / Insecure Docker Configuration
- **Where:** `backend/Dockerfile:8, 17-18`, `frontend/Dockerfile:7`, `docker-compose.yml`
- **In plain English:**
  1. `backend/Dockerfile` tries to install `libgl1-mesa-glx` (removed from newer Debian Linux, which can break builds), and copies local test folders (`COPY data`, `COPY reports`) directly into the image.
  2. Both containers run as `root` `[if an attacker breaks into the app, they get full admin rights inside the container]`.
  3. `frontend/Dockerfile` uses `npm install` (which can shift package versions) instead of `npm ci` (exact lockfile install).
  4. `docker-compose.yml` does not save `satquery.db` to a persistent volume, wiping analysis history on container rebuild.
- **How to fix:** Remove `libgl1-mesa-glx`, create a `.dockerignore` excluding `data/`, `reports/`, `*.db`, and `.git`, add a non-root `USER` in both Dockerfiles, switch to `npm ci`, and store `satquery.db` inside a mounted Docker volume.

---

### Vulnerability 11 — `LOW-MEDIUM`: Algorithmic False Positives & Silent Backend Fallbacks
- **Where:** `change_detection.py:42, 63, 198`, `optical_sar.py:51`, `endpoints.py:257`
- **In plain English:**
  1. Passing a wrong `secondary_image_id` in `/api/analyze` silently treats it as `None` instead of telling the user `"404 Secondary image not found"`.
  2. Unregistered `cv2.resize()` + unfloored Otsu thresholding causes massive false-change alarms on slightly shifted or noisy images.
  3. Casting SAR pixels to `uint8` breaks 16-bit/float32 SAR files.
- **How to fix:** Return `404` for invalid `secondary_image_id`, preserve floating-point/16-bit precision until final display scaling, add a minimum radiometric change floor before Otsu, use ORB/ECC spatial registration, and compute confidence from **signal-to-noise separation** `[how clearly real changes stand out from background noise]` rather than raw similarity.

---

## 8. Step-by-Step Action Plan (Priority Checklist)

### Phase 1 — Fix Bugs, Security & Plumbing (Days 1–2)
- [ ] **Security Fixes:** Remove `"*"` from CORS (`config.py`), escape ReportLab `Paragraph` inputs (`pdf_report.py`), stream-check upload size + magic bytes + max pixels (`endpoints.py`), hide raw exceptions in HTTP 500s, use thread-safe Matplotlib `FigureCanvasAgg` (`single_image.py`), and return `404` if `secondary_image_id` is invalid.
- [ ] **Database & Cleanup Fixes:** Add `bounding_boxes` column, `ForeignKey`, and `created_at` index (`models/analysis.py`); fix N+1 loops & SQL average latency (`endpoints.py`); reuse sample assets instead of duplicating files; delete orphaned PNG/PDF files on record deletion.
- [ ] **Frontend Wiring Fixes:** Draw clickable SVG `boundingBoxes` inside `VisualizerCanvas.tsx`; reset `analysisResult` & `taskOverride` on `?preset=` change (`analyze/page.tsx`); merge duplicated Studio code into `<StudioWorkspace />`; wire `Ctrl+K`, live `/api/health`, and live Sidebar latency; fix `ComparisonSlider` full-area drag + `onTouchEnd`; remove dead `ExecutionTelemetry.tsx` and unused `framer-motion`.
- [ ] **Docker & Test Fixes:** Fix `backend/Dockerfile`, add `.dockerignore`, run containers as non-root `USER`, mount persistent DB volume in `docker-compose.yml`, replace `datetime.utcnow()`, and add security/error/GeoTIFF tests to `backend/tests/test_backend.py`.

### Phase 2 — Real Geospatial & Vision-Language AI Core (Days 3–5)
- [ ] **Real GIS Engine (`rasterio` + `pyproj` + `shapely`):** Read multi-band 16-bit/float32 GeoTIFFs, generate PNG web previews, compute real `NDVI` / `NDWI` / `NDBI`, report physical areas in **hectares / km² + Lat/Lon**, and add `GET /api/analyses/{id}/geojson`.
- [ ] **Real VLM & Neural Adapters:** Replace keyword `TaskClassifier` with an LLM tool-calling router; connect a multimodal VLM (`Qwen2.5-VL` / `GeoChat` / `Gemini API`) + RS vision models (`RemoteCLIP`, `SAM-RS`, `ChangeFormer`) behind `AnalysisTool`, flipping `is_baseline = False` when active.
- [ ] **True Alignment & Radar Filtering:** Add ORB/ECC spatial co-registration in `ChangeDetectionAnalyzer` and true local-variance Lee speckle filtering in `OpticalSARAnalyzer`.

### Phase 3 — Judge-Winning Features (Days 6–7)
- [ ] **Interactive GIS Map View:** Add `Leaflet` or `MapLibre GL` with basemap toggle, GeoTIFF bounds, scale bar, and clickable GeoJSON detections.
- [ ] **Multi-Turn Chat + Live Streaming Trace (`SSE`):** Let users ask follow-up questions while watching the agent pick tools step-by-step in real time.
- [ ] **Live STAC Satellite Search + Benchmark Tab:** Fetch real Sentinel-1/2 imagery over any Indian AOI and display measured benchmark metrics (`RSVQA`, `CDVQA`, `BigEarthNet`).
