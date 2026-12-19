"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AoiBBox,
  AoiMapPicker,
  measureAoiBbox,
} from "@/components/stac/AoiMapPicker";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Cloud,
  Compass,
  Loader2,
  MapPin,
  Radar,
  Satellite,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { StacSceneItem } from "@/types";
import { getStacJobStatus, importStacScene, searchStacScenes } from "@/lib/api";
import {
  applySlotAction,
  loadRasterSlots,
  RasterSlot,
  RasterSlotState,
  resolveTargetSlot,
  saveRasterSlots,
} from "@/lib/rasterStore";
import { useLanguage } from "@/lib/i18n";

type BBox = AoiBBox;

const measureBbox = measureAoiBbox;

function defaultDateRange() {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 30);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

export function StacSearchPanel() {
  const { t } = useLanguage();
  const router = useRouter();
  const initialDates = useMemo(() => defaultDateRange(), []);

  const [slotState, setSlotState] = useState<RasterSlotState>({ primary: null, secondary: null });
  const [pendingReplace, setPendingReplace] = useState<{ scene: StacSceneItem; requestedSlot?: RasterSlot } | null>(null);

  useEffect(() => {
    setSlotState(loadRasterSlots());
  }, []);

  const [bbox, setBbox] = useState<BBox | null>(null);
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lon: number; zoom: number; nonce: number } | null>(null);
  const [startDate, setStartDate] = useState<string>(initialDates.start);
  const [endDate, setEndDate] = useState<string>(initialDates.end);
  const [collection, setCollection] = useState<"sentinel-2-l2a" | "sentinel-1-rtc">("sentinel-2-l2a");
  const [cloudMax, setCloudMax] = useState<number>(30);

  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [scenes, setScenes] = useState<StacSceneItem[]>([]);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [wasCached, setWasCached] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const metrics = useMemo(() => (bbox ? measureBbox(bbox) : null), [bbox]);

  const handleJumpCoimbatore = () => {
    const sampleBox: BBox = [76.92, 10.98, 76.98, 11.04];
    setBbox(sampleBox);
    setFlyTarget({ lat: 11.01, lon: 76.95, zoom: 12, nonce: Date.now() });
    setErrorMessage(null);
  };

  const handleSearch = async () => {
    if (!bbox) {
      setErrorMessage("Draw a rectangle AOI on the map first (or click Coimbatore Sample AOI).");
      return;
    }
    if (metrics && !metrics.isValid) {
      setErrorMessage(
        !metrics.insideIndia
          ? "Selected AOI lies outside India bounds [68, 6, 98, 37]."
          : `AOI (${metrics.widthKm.toFixed(1)} × ${metrics.heightKm.toFixed(1)} km) exceeds the 15 km × 15 km limit.`
      );
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setIsSearching(true);
    setHasSearched(true);

    try {
      const res = await searchStacScenes({
        bbox,
        start: startDate,
        end: endDate,
        collection,
        cloud_max: cloudMax,
        limit: 10,
      });
      setScenes(res.scenes);
      setWasCached(res.cached);
    } catch (err: any) {
      setScenes([]);
      setErrorMessage(err.message || "Failed to search STAC catalog.");
    } finally {
      setIsSearching(false);
    }
  };

  const handleImport = async (scene: StacSceneItem, explicitSlot?: RasterSlot, confirmedReplace = false) => {
    if (!bbox || importingId) return;

    const current = loadRasterSlots();
    if (!confirmedReplace) {
      if (explicitSlot && current[explicitSlot]) {
        setPendingReplace({ scene, requestedSlot: explicitSlot });
        return;
      }
      const decision = resolveTargetSlot(current, explicitSlot);
      if (decision === "confirm_replace") {
        setPendingReplace({ scene, requestedSlot: explicitSlot });
        return;
      }
      explicitSlot = decision;
    }

    const targetSlot: RasterSlot = explicitSlot || resolveTargetSlot(current) as RasterSlot;
    setPendingReplace(null);
    setErrorMessage(null);
    setImportingId(`${scene.item_id}:${targetSlot}`);
    setStatusMessage(`Fetching AOI GeoTIFF window for ${scene.item_id} (${targetSlot === "primary" ? "Date 1" : "Date 2"})...`);

    try {
      const res = await importStacScene({
        item_id: scene.item_id,
        collection: scene.collection as "sentinel-2-l2a" | "sentinel-1-rtc",
        bbox,
      });

      let importedImage = res.image;
      if (res.status === "processing" && !importedImage) {
        setStatusMessage("Large window queued in background — polling import status...");
        for (let attempt = 0; attempt < 30; attempt++) {
          await new Promise((r) => setTimeout(r, 1500));
          const job = await getStacJobStatus(res.job_id);
          if (job.status === "completed" && job.image) {
            importedImage = job.image;
            break;
          }
          if (job.status === "failed") {
            throw new Error(job.error || "Background STAC import failed.");
          }
        }
      }

      if (!importedImage) {
        throw new Error("Timed out waiting for STAC window import.");
      }

      const nextState = applySlotAction(current, {
        type: "SET_SLOT",
        slot: targetSlot,
        image: importedImage,
      });
      saveRasterSlots(nextState);
      setSlotState(nextState);

      const label = targetSlot === "primary" ? "Date 1 (Primary)" : "Date 2 (Secondary)";
      if (nextState.primary && nextState.secondary) {
        setStatusMessage(`Imported ${scene.item_id} as ${label}. Both dates are loaded — click Go to Analysis.`);
      } else {
        setStatusMessage(`Imported ${scene.item_id} as ${label}. Search again to add the second date.`);
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to import STAC scene.");
      setStatusMessage(null);
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Loaded Slot Banner */}
      {(slotState.primary || slotState.secondary) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-foreground">
          <div className="space-y-0.5 min-w-0">
            {slotState.primary && !slotState.secondary && (
              <p className="font-medium">
                Date 1 loaded: {(slotState.primary.acquired_at || "").slice(0, 10) || "unknown date"} ({slotState.primary.stac_item_id || slotState.primary.filename}). Search again to add Date 2.
              </p>
            )}
            {!slotState.primary && slotState.secondary && (
              <p className="font-medium">
                Date 2 loaded: {(slotState.secondary.acquired_at || "").slice(0, 10) || "unknown date"} ({slotState.secondary.stac_item_id || slotState.secondary.filename}). Search again to add Date 1.
              </p>
            )}
            {slotState.primary && slotState.secondary && (
              <p className="font-medium">
                Date 1 ({(slotState.primary.acquired_at || "").slice(0, 10) || "T1"}) and Date 2 ({(slotState.secondary.acquired_at || "").slice(0, 10) || "T2"}) loaded — ready to compare.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => router.push("/analyze")}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 flex-shrink-0"
          >
            {t("explore.go_to_analysis")}
          </button>
        </div>
      )}

      {/* Confirm Replace Dialog (when target slot or both slots are occupied) */}
      {pendingReplace && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground">
          <p className="font-medium">
            Slot already occupied. Replace a slot with <strong>{pendingReplace.scene.item_id}</strong>?
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleImport(pendingReplace.scene, "primary", true)}
              className="rounded-lg border border-amber-500/50 bg-card px-2.5 py-1 text-[11px] font-bold hover:bg-amber-500/20"
            >
              {t("explore.replace_primary")}
            </button>
            <button
              type="button"
              onClick={() => handleImport(pendingReplace.scene, "secondary", true)}
              className="rounded-lg border border-amber-500/50 bg-card px-2.5 py-1 text-[11px] font-bold hover:bg-amber-500/20"
            >
              {t("explore.replace_secondary")}
            </button>
            <button
              type="button"
              onClick={() => setPendingReplace(null)}
              className="rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] hover:bg-secondary"
            >
              {t("explore.cancel")}
            </button>
          </div>
        </div>
      )}

      {/* Inline Status / Error Notifications */}
      {errorMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {statusMessage && !errorMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-700 dark:text-cyan-300">
          <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Controls & Results (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-border bg-card p-4 space-y-4 shadow-soft">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Satellite className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                <h2 className="text-sm font-bold text-foreground">AOI &amp; Sensor Parameters</h2>
              </div>
              <button
                type="button"
                onClick={handleJumpCoimbatore}
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 transition-colors"
              >
                <MapPin className="h-3 w-3" />
                <span>Coimbatore (~11°N, 77°E)</span>
              </button>
            </div>

            <p className="rounded-lg border border-border bg-secondary/40 px-3 py-2 text-[11px] text-muted-foreground">
              Near-real-time Sentinel imagery (hours to ~1 day latency, ~5-day Sentinel-2 revisit — not live).
            </p>

            {/* Sensor Toggle */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-foreground block">Satellite Sensor</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCollection("sentinel-2-l2a")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-all ${
                    collection === "sentinel-2-l2a"
                      ? "border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"
                      : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Sentinel-2 Optical</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCollection("sentinel-1-rtc")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-all ${
                    collection === "sentinel-1-rtc"
                      ? "border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"
                      : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Radar className="h-3.5 w-3.5" />
                  <span>Sentinel-1 SAR</span>
                </button>
              </div>
            </div>

            {/* Date Range */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-muted-foreground" />
                  Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5 text-xs text-foreground focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-muted-foreground" />
                  End Date
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5 text-xs text-foreground focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Cloud Cover Slider (S2 only) */}
            {collection === "sentinel-2-l2a" ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-foreground flex items-center gap-1">
                    <Cloud className="h-3.5 w-3.5 text-muted-foreground" />
                    Max Cloud Cover
                  </span>
                  <span className="font-mono font-bold text-cyan-600 dark:text-cyan-400">{cloudMax}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={cloudMax}
                  onChange={(e) => setCloudMax(Number(e.target.value))}
                  className="w-full accent-cyan-600"
                />
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground font-mono">
                SAR radar penetrates cloud cover — cloud filter disabled.
              </p>
            )}

            {/* Live AOI Size Readout */}
            <div className="rounded-lg border border-border bg-secondary/30 p-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase text-muted-foreground flex items-center gap-1">
                  <Compass className="h-3 w-3" />
                  Selected AOI Window
                </span>
                {bbox && (
                  <button
                    type="button"
                    onClick={() => setBbox(null)}
                    className="text-[10px] text-muted-foreground hover:text-rose-500 flex items-center gap-0.5"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear
                  </button>
                )}
              </div>
              {bbox && metrics ? (
                <>
                  <p className="font-mono text-[11px] text-foreground">
                    [{bbox.map((v) => v.toFixed(4)).join(", ")}]
                  </p>
                  <p
                    className={`font-mono text-[11px] font-bold ${
                      metrics.isValid ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
                    }`}
                  >
                    {metrics.widthKm.toFixed(2)} km × {metrics.heightKm.toFixed(2)} km{" "}
                    {!metrics.insideIndia
                      ? "(Outside India [68, 6, 98, 37])"
                      : !metrics.sizeOk
                      ? "(Exceeds 15 km × 15 km max)"
                      : "(Valid AOI)"}
                  </p>
                </>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  Use the rectangle tool (top-right of map) to draw an AOI up to 15 km × 15 km inside India.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleSearch}
              disabled={isSearching || !bbox || Boolean(metrics && !metrics.isValid)}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:from-teal-700 hover:to-cyan-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              {isSearching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Searching STAC Catalog...</span>
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  <span>Search Satellite Scenes</span>
                </>
              )}
            </button>
          </div>

          {/* Search Results List */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-soft">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-foreground">
                Matching Scenes ({scenes.length})
              </h3>
              {wasCached && scenes.length > 0 && (
                <span className="rounded bg-secondary px-2 py-0.5 text-[10px] font-mono text-muted-foreground">
                  Cached
                </span>
              )}
            </div>

            {isSearching ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-cyan-600" />
                <span>Querying Earth Search / Planetary Computer...</span>
              </div>
            ) : scenes.length > 0 ? (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {scenes.map((scene) => (
                  <div
                    key={scene.item_id}
                    className="rounded-xl border border-border bg-secondary/20 p-3 flex items-center justify-between gap-3 hover:border-cyan-500/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {scene.thumbnail_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={scene.thumbnail_url}
                          alt={scene.item_id}
                          className="h-12 w-12 rounded-lg object-cover border border-border bg-slate-900 flex-shrink-0"
                        />
                      ) : (
                        <div className="h-12 w-12 rounded-lg border border-border bg-slate-900 flex items-center justify-center flex-shrink-0">
                          <Satellite className="h-5 w-5 text-cyan-400" />
                        </div>
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-bold text-foreground truncate">{scene.item_id}</p>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-muted-foreground">
                          <span>{scene.datetime ? scene.datetime.slice(0, 16).replace("T", " ") : "Unknown date"}</span>
                          {scene.cloud_cover !== null && scene.cloud_cover !== undefined && (
                            <span className="text-cyan-600 dark:text-cyan-400 font-semibold">
                              {scene.cloud_cover}% cloud
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground truncate">
                          Bands: {scene.available_bands.join(", ")}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => handleImport(scene, "primary")}
                        disabled={Boolean(importingId)}
                        className={`rounded-lg px-2.5 py-1.5 text-[10px] font-bold disabled:opacity-50 flex items-center justify-center gap-1 ${
                          !slotState.primary
                            ? "bg-cyan-600 text-white hover:bg-cyan-700"
                            : "border border-border bg-background text-foreground hover:border-cyan-500/60"
                        }`}
                      >
                        {importingId === `${scene.item_id}:primary` && <Loader2 className="h-3 w-3 animate-spin" />}
                        <span>{t("explore.import_primary")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleImport(scene, "secondary")}
                        disabled={Boolean(importingId)}
                        className={`rounded-lg px-2.5 py-1.5 text-[10px] font-bold disabled:opacity-50 flex items-center justify-center gap-1 ${
                          slotState.primary && !slotState.secondary
                            ? "bg-cyan-600 text-white hover:bg-cyan-700"
                            : "border border-border bg-background text-foreground hover:border-cyan-500/60"
                        }`}
                      >
                        {importingId === `${scene.item_id}:secondary` && <Loader2 className="h-3 w-3 animate-spin" />}
                        <span>{t("explore.import_secondary")}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-muted-foreground">
                {hasSearched
                  ? "No scenes found — try widening the date range, raising cloud cover %, or switching to Sentinel-1 SAR."
                  : "Draw an AOI on the map and click Search Satellite Scenes to browse real Sentinel passes."}
              </div>
            )}
          </div>
        </div>

        {/* Right: Interactive Leaflet Map (7 cols) */}
        <div className="lg:col-span-7">
          <AoiMapPicker
            bbox={bbox}
            onBboxChange={setBbox}
            flyTarget={flyTarget}
            heightClassName="h-[620px]"
          />
        </div>
      </div>
    </div>
  );
}
