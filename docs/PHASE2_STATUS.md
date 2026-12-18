# SatQuery AI — Phase 2 Status Report (HackWithAditya 2026)

Generated from live verification on branch `Hack-with-Aditya-2026`.

## Requirement-by-Requirement Status

| ID | Requirement | Status | Evidence | Notes / Remaining |
|---|---|---|---|---|
| **R1.1** | Select Sentinel-2 image & ask questions | `DONE-VERIFIED` | `backend/app/services/stac_service.py`, `backend/app/api/stac.py`, `backend/tests/test_stac.py`, live analysis `9dcadc9f-b188-4765-8fd7-7df6e0face96` | Verified on `pulicat_lake.tif` |
| **R1.2** | Answers highlight regions on Leaflet map | `DONE-VERIFIED` | `frontend/components/analyze/ResultMapOverlay.tsx`, `backend/tests/test_r1_phase2.py::test_history_save_reopen_and_highlight_payload_shape` | `bounds` & `bounding_boxes` returned on analyze and history reopen |
| **R1.3** | Area shown in hectares | `DONE-VERIFIED` | `backend/app/utils/geo.py`, `backend/app/analysis/single_image.py`, `backend/tests/test_r1_phase2.py::test_pixels_to_hectares_and_pixel_area` | Computed from raster pixel area |
| **R1.4** | Per-user query history saved & reopenable | `DONE-VERIFIED` | `backend/app/models/analysis.py` (`user_id`), `backend/app/api/endpoints.py`, `backend/tests/test_auth_rbac.py::test_per_user_history_isolation_and_audit_on_delete` | Analysts see own records; admin sees all |
| **R2.1** | Land-cover, building & water pipelines | `DONE-VERIFIED` | `backend/app/analysis/single_image.py`, `localization.py`, `change_detection.py`, `cross_sensor.py`, `backend/tests/test_backend.py` | All pipelines registered & tested |
| **R2.2** | EuroSAT accuracy & water IoU >= 0.6 | `DONE-VERIFIED` | `backend/scripts/eval_metrics.py`, `backend/scripts/metrics_report.json` | EuroSAT accuracy: `72.6% (n=500)`; Water Mean IoU: `0.9732 (n=30 tiles)` |
| **R2.3** | Router accuracy >= 90% on 30 questions | `DONE-VERIFIED` | `backend/tests/test_router.py`, `backend/scripts/eval_metrics.py` | `30/30 (100.0%)` + held-out `15/15 (100.0%)` |
| **R2.4** | Unanswerable questions refused clearly | `DONE-VERIFIED` | `backend/app/agents/classifier.py` (`UNSUPPORTED`), `backend/app/agents/controller.py`, `backend/tests/test_router.py::test_agent_controller_returns_refusal_message` | Returns explicit scope refusal |
| **R3.1** | Two-date comparison & change highlights | `DONE-VERIFIED` | `backend/app/analysis/change_detection.py`, `backend/tests/test_backend.py::test_load_sample_and_change_detection` | Supports PNG/JPG and GeoTIFF pairs |
| **R3.2** | NDVI and NDWI computed via rasterio | `DONE-VERIFIED` | `backend/app/analysis/change_detection.py` (`_compute_bi_temporal_indices`), `backend/tests/test_r3_change_detection.py` | Mean NDVI/NDWI, delta, vegetation loss & water change ha |
| **R3.3** | Export changes as valid GeoJSON | `DONE-VERIFIED` | `GET /api/analyses/{id}/geojson`, `docs/sample_output.geojson` (5 Polygon features, EPSG:4326 `[80.229815, 13.55985, 80.290174, 13.620245]`, `shapely`-validated), `backend/tests/test_auth_rbac.py` | Verified on live analysis `9dcadc9f-b188-4765-8fd7-7df6e0face96` |
| **R3.4** | PDF report with maps & areas | `DONE-VERIFIED` | `backend/app/services/pdf_report.py`, `GET /api/analyses/{id}/report`, `backend/tests/test_e2e.py` | XML-escaped, returns `application/pdf` |
| **R4.1** | Login with analyst/admin roles; 403 on wrong role | `DONE-VERIFIED` | `POST /api/auth/login`, `backend/app/core/security.py`, live check (`analyst audit -> 403`), `backend/tests/test_auth_rbac.py` | JWT + RBAC verified |
| **R4.2** | Validation, rate limiting (429), safe error handling | `DONE-VERIFIED` | `backend/app/core/limiter.py`, `backend/app/api/endpoints.py`, live burst `[401, 401, 429, 429, 429, 429]`, `backend/tests/test_auth_rbac.py` | Limits configured via `.env` |
| **R4.3** | Bcrypt hashing, `.env` secrets, no leaks | `DONE-VERIFIED` | `backend/app/core/security.py`, `backend/app/core/config.py`, `.env.example`, `backend/tests/test_auth_rbac.py` | No `password_hash` or secrets in responses |
| **R4.4** | Admin-viewable audit log | `DONE-VERIFIED` | `backend/app/models/analysis.py` (`AuditLog`), `GET /api/audit-logs`, `frontend/app/audit/page.tsx`, live check (`admin audit -> 200, 5 rows`) | Logs login, upload, analyze, delete, export |
| **R5.1** | `en` / `hi` / `te` UI with language switch | `DONE-VERIFIED` | `frontend/lib/i18n.tsx`, `backend/tests/test_i18n.py::test_i18n_en_hi_te_keys_complete`, `npm run build` (18/18 pages) | All dictionary keys aligned across `en`, `hi`, `te` |
| **R5.2** | Alerts with icons, colours, Web Audio & voice cue | `DONE-VERIFIED` | `frontend/lib/alerts.ts`, `frontend/components/analyze/AIInsightsPanel.tsx` | `te-IN` / `hi-IN` / `en-IN` speech + Web Audio tones |
| **R5.3** | 360px mobile layout & Lighthouse accessibility >= 90 | `PARTIAL` | `frontend/components/layout/Navbar.tsx`, `Sidebar.tsx`, `tsc --noEmit` + `npm run build` pass | Responsive UI & ARIA labels implemented; live Lighthouse mobile run blocked because Chrome `DevToolsActivePort` was not running |
| **R5.4** | Replayable onboarding (<= 5 steps) | `DONE-VERIFIED` | `frontend/components/layout/OnboardingModal.tsx`, `Navbar.tsx` (`Replay tour`) | 5-step keyboard-accessible tour in `en`/`hi`/`te` |
| **NFR.1** | Query latency < 15s | `DONE-VERIFIED` | `scripts/perf_check.py --runs 10` | Avg `0.159s`, P95 `0.205s`, Max `0.220s` |
| **NFR.2** | Automated tests >= 60% coverage | `DONE-VERIFIED` | `pytest backend/tests -v --cov=backend/app` | `41 passed`, `83%` coverage (`3120` stmts) |
| **NFR.3** | End-to-end user flow test | `DONE-VERIFIED` | `backend/tests/test_e2e.py::test_full_end_to_end_user_flow` | Covers login -> sample -> analyze -> history -> geojson -> report -> 403/429 |
| **NFR.4** | One-command setup & README | `PARTIAL` | `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, `.dockerignore`, `start.ps1`, `start.sh`, `README.md` | Files ready; `docker compose up --build` could not be executed because Docker Desktop daemon (`dockerDesktopLinuxEngine`) was not running |

## Score Summary (Counting Only `DONE-VERIFIED` Items)

| Category | Max Points | Verified Items | Earned Points |
|---|---:|---|---|
| **R1** | 10.00 | 4 / 4 | **10.00** |
| **R2** | 9.00 | 4 / 4 | **9.00** |
| **R3** | 7.00 | 4 / 4 | **7.00** |
| **R4** | 7.00 | 4 / 4 | **7.00** |
| **R5** | 5.00 | 3 / 4 (`R5.3` `PARTIAL`) | **3.75** |
| **NFR** | 4.00 | 3 / 4 (`NFR.4` `PARTIAL`) | **3.00** |
| **Total** | **42.00** | **22 / 24** | **39.75 / 42.00** |
