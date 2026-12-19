"use client";

import React, { useCallback, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Layers,
  Loader2,
  Maximize2,
  Target,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";
import { AnalysisResponse, ImageMetadata } from "@/types";
import {
  DIFFERENCE_MAP_TOOLTIP,
  formatEvidenceChipLabel,
  formatEvidenceTitle,
  isDifferenceMapEvidence,
} from "@/lib/utils";
import { CanvasRegion, CanvasViewMode, WorkspaceMetrics } from "./types";
import { MetricsRow } from "./MetricsRow";

const EMPTY_PRESETS = [
  {
    key: "disaster_flood",
    title: "Flood mapping",
    subtitle: "Inundation extent & water mask",
  },
  {
    key: "deforestation",
    title: "Deforestation",
    subtitle: "Canopy loss & clearing boxes",
  },
  {
    key: "urban_expansion",
    title: "Urban growth",
    subtitle: "Built-up expansion T1 vs T2",
  },
];

interface SwipeCanvasProps {
  primaryRaster: ImageMetadata | null;
  secondaryRaster: ImageMetadata | null;
  analysisResult: AnalysisResponse | null;
  activeView: CanvasViewMode;
  onActiveViewChange: (view: CanvasViewMode) => void;
  overlayOpacity: number;
  onOverlayOpacityChange: (val: number) => void;
  regions: CanvasRegion[];
  metrics: WorkspaceMetrics;
  showBoxes: boolean;
  onToggleBoxes: () => void;
  onPresetRun: (presetKey: string) => Promise<void>;
  loadingPresetKey: string | null;
  regionsFocused?: boolean;
}

function formatDateBadge(raster: ImageMetadata | null, fallback: string): string {
  if (!raster?.acquired_at) return fallback;
  const d = new Date(raster.acquired_at);
  if (Number.isNaN(d.getTime())) return fallback;
  return String(d.getFullYear());
}

export function SwipeCanvas({
  primaryRaster,
  secondaryRaster,
  analysisResult,
  activeView,
  onActiveViewChange,
  overlayOpacity,
  onOverlayOpacityChange,
  regions,
  metrics,
  showBoxes,
  onToggleBoxes,
  onPresetRun,
  loadingPresetKey,
}: SwipeCanvasProps) {
  const [sliderPos, setSliderPos] = useState(50);
  const [isDragging, setIsDragging] = useState(false);
  const [activeLayerIdx, setActiveLayerIdx] = useState(0);
  const [hoveredRegionId, setHoveredRegionId] = useState<number | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<CanvasRegion | null>(null);
  const [showAllRegions, setShowAllRegions] = useState(false);

  // Linked pan & zoom for Side by side
  const [sbsZoom, setSbsZoom] = useState(1);
  const [sbsPan, setSbsPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0 });

  const canvasRef = useRef<HTMLDivElement>(null);

  const evidences = analysisResult?.visual_evidences || [];
  const activeEvidence = evidences[activeLayerIdx] || evidences[0] || null;
  const isActiveDifferenceMap = Boolean(
    activeEvidence &&
      isDifferenceMapEvidence(activeEvidence.title, activeEvidence.layer_type, analysisResult?.task_type)
  );

  const updateSliderFromClientX = useCallback((clientX: number) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
    const pct = Math.max(0, Math.min((x / rect.width) * 100, 100));
    setSliderPos(Math.round(pct * 10) / 10);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSliderPos((p) => Math.max(0, p - 2));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setSliderPos((p) => Math.min(100, p + 2));
    }
  };

  const sarImage =
    secondaryRaster?.modality === "SAR"
      ? secondaryRaster
      : primaryRaster?.modality === "SAR"
        ? primaryRaster
        : null;

  const studioHref = primaryRaster ? `/analyze?id=${primaryRaster.id}` : "/analyze";

  const t1Label = `T1 · ${formatDateBadge(primaryRaster, "2023")}`;
  const t2Label = `T2 · ${formatDateBadge(secondaryRaster, "2025")}`;

  const baseW = primaryRaster?.width || 1;
  const baseH = primaryRaster?.height || 1;

  const handleCycleLayer = () => {
    if (evidences.length === 0) return;
    setActiveLayerIdx((prev) => (prev + 1) % evidences.length);
  };

  const handleExportGeoTiff = () => {
    const targetUrl =
      primaryRaster?.raster_path
        ? `/api/assets/${primaryRaster.id}`
        : activeEvidence?.image_url || primaryRaster?.url;
    if (!targetUrl) return;
    const link = document.createElement("a");
    link.href = primaryRaster?.url || targetUrl;
    link.download = primaryRaster?.filename || "satquery-export.png";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const tabs: { id: CanvasViewMode; label: string }[] = [
    { id: "swipe", label: "Swipe" },
    { id: "change_map", label: "Change map" },
    { id: "side_by_side", label: "Side by side" },
    { id: "sar", label: "SAR" },
  ];

  const visibleRegions = showAllRegions ? regions : regions.slice(0, 20);

  const renderRegionBoxes = () => {
    if (!showBoxes || visibleRegions.length === 0) return null;
    return (
      <div className="pointer-events-none absolute inset-0 z-20">
        {visibleRegions.map((region) => {
          const [xmin, ymin, xmax, ymax] = region.box;
          const leftPct = Math.max(0, Math.min(100, (xmin / baseW) * 100));
          const topPct = Math.max(0, Math.min(100, (ymin / baseH) * 100));
          const widthPct = Math.max(4, Math.min(100 - leftPct, ((xmax - xmin) / baseW) * 100));
          const heightPct = Math.max(4, Math.min(100 - topPct, ((ymax - ymin) / baseH) * 100));
          const isHovered = hoveredRegionId === region.id || selectedRegion?.id === region.id;

          return (
            <div
              key={region.id}
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                width: `${widthPct}%`,
                height: `${heightPct}%`,
              }}
              className="pointer-events-auto absolute"
            >
              <button
                type="button"
                onMouseEnter={() => setHoveredRegionId(region.id)}
                onMouseLeave={() => setHoveredRegionId(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedRegion((prev) => (prev?.id === region.id ? null : region));
                }}
                aria-label={`Inspect Region ${region.id}, ${region.pct}`}
                className={`relative h-full w-full rounded-[4px] border transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isHovered
                    ? "border-2 border-red-500 bg-red-500/20"
                    : "border border-red-500 bg-red-500/10"
                }`}
              >
                <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-red-500 px-1.5 py-0.5 text-[11px] font-medium text-white">
                  Region {region.id} · {region.pct}
                </span>
              </button>
            </div>
          );
        })}

        {selectedRegion && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute right-3 bottom-12 z-30 w-52 rounded-lg border border-border bg-popover p-2.5 text-[12px] text-popover-foreground"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-foreground">
                Region {selectedRegion.id}
              </span>
              <button
                type="button"
                onClick={() => setSelectedRegion(null)}
                className="text-[11px] text-muted-foreground hover:text-foreground"
              >
                Close
              </button>
            </div>
            <div className="mt-1.5 space-y-1 text-[11px] text-muted-foreground">
              <div className="flex justify-between">
                <span>Class</span>
                <span className="font-medium text-foreground truncate max-w-[115px]">
                  {selectedRegion.label}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Area</span>
                <span className="font-medium text-foreground tabular-nums">
                  {selectedRegion.areaText}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Share</span>
                <span className="font-medium text-foreground tabular-nums">
                  {selectedRegion.pct}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2.5 h-full">
      {/* Toolbar: view tabs as pills + expand icon */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="Canvas views">
          {tabs.map((tab) => {
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onActiveViewChange(tab.id)}
                className={`flex-shrink-0 rounded-full border px-3 py-1 text-[12px] font-normal transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  active
                    ? "border-primary/50 bg-primary/10 text-primary font-medium"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <Link
          href={studioHref}
          aria-label="Open Full-screen Studio"
          className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Main Canvas (aspect ~3:2, 8px radius, 1px border) */}
      <div className="relative w-full aspect-[3/2] overflow-hidden rounded-lg border border-border bg-background">
        {!primaryRaster ? (
          /* Empty state before any analysis */
          <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card text-primary mb-2.5">
              <Layers className="h-5 w-5" />
            </div>
            <h3 className="text-[13px] font-medium text-foreground">
              Interactive Satellite Visualizer Canvas
            </h3>
            <p className="mt-1 max-w-sm text-[12px] font-normal text-muted-foreground">
              Load a demonstration scene below or drop Optical and SAR rasters to start.
            </p>

            <div className="mt-4 grid w-full max-w-md grid-cols-1 sm:grid-cols-3 gap-2">
              {EMPTY_PRESETS.map((preset) => {
                const isBusy = loadingPresetKey === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    disabled={Boolean(loadingPresetKey)}
                    onClick={() => onPresetRun(preset.key)}
                    className="flex flex-col items-start rounded-lg border border-border bg-card p-2.5 text-left hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors motion-reduce:transition-none disabled:opacity-50"
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-[12px] font-medium text-foreground">
                        {preset.title}
                      </span>
                      {isBusy && <Loader2 className="h-3 w-3 animate-spin text-primary" />}
                    </div>
                    <span className="mt-0.5 text-[11px] font-normal text-muted-foreground line-clamp-2">
                      {preset.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : activeView === "swipe" ? (
          <div
            ref={canvasRef}
            onMouseDown={(e) => {
              setIsDragging(true);
              updateSliderFromClientX(e.clientX);
            }}
            onMouseMove={(e) => {
              if (isDragging) updateSliderFromClientX(e.clientX);
            }}
            onMouseUp={() => setIsDragging(false)}
            onMouseLeave={() => setIsDragging(false)}
            onTouchStart={(e) => {
              setIsDragging(true);
              if (e.touches[0]) updateSliderFromClientX(e.touches[0].clientX);
            }}
            onTouchMove={(e) => {
              if (isDragging && e.touches[0]) updateSliderFromClientX(e.touches[0].clientX);
            }}
            onTouchEnd={() => setIsDragging(false)}
            onTouchCancel={() => setIsDragging(false)}
            onClick={() => setSelectedRegion(null)}
            className="relative h-full w-full select-none cursor-ew-resize bg-slate-950 touch-none"
          >
            {/* T2 / After / Overlay base */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={secondaryRaster?.url || primaryRaster.url}
              alt={t2Label}
              className="absolute inset-0 h-full w-full object-cover pointer-events-none"
            />
            {activeEvidence && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={activeEvidence.image_url}
                alt={activeEvidence.title}
                style={{ opacity: overlayOpacity / 100 }}
                className="absolute inset-0 h-full w-full object-cover pointer-events-none"
              />
            )}

            {/* T1 / Before clipped layer */}
            <div
              className="absolute inset-0 h-full w-full overflow-hidden pointer-events-none"
              style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={primaryRaster.url}
                alt={t1Label}
                className="absolute inset-0 h-full w-full object-cover"
              />
            </div>

            {/* T1 & T2 pill labels */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[11px] font-medium text-white border border-white/15">
              {t1Label}
            </div>
            <div className="pointer-events-none absolute top-2.5 right-2.5 z-20 rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[11px] font-medium text-white border border-white/15">
              {t2Label}
            </div>

            {renderRegionBoxes()}

            {analysisResult && evidences.length === 0 && regions.length === 0 && (
              <div
                role="status"
                className="pointer-events-none absolute top-11 left-1/2 -translate-x-1/2 z-20 rounded-full border border-border bg-card/95 px-3 py-1 text-[11px] font-medium text-foreground shadow-sm"
              >
                No regions detected
              </div>
            )}

            {/* Vertical white divider + round handle */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="Comparison swipe divider"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(sliderPos)}
              onKeyDown={handleKeyDown}
              style={{ left: `${sliderPos}%` }}
              className="absolute top-0 bottom-0 z-20 w-[2px] -translate-x-1/2 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-white text-slate-900">
                <ChevronLeft className="h-3 w-3 -mr-0.5" />
                <ChevronRight className="h-3 w-3 -ml-0.5" />
              </div>
            </div>

          </div>
        ) : activeView === "change_map" ? (
          <div className="relative h-full w-full bg-slate-950">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={primaryRaster.url}
              alt="Base raster"
              className="absolute inset-0 h-full w-full object-cover opacity-35"
            />
            {activeEvidence ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={activeEvidence.image_url}
                alt={activeEvidence.title}
                style={{ opacity: overlayOpacity / 100 }}
                className="relative h-full w-full object-cover"
              />
            ) : (
              <div className="relative z-10 flex h-full items-center justify-center p-4 text-center text-[12px] text-slate-300">
                {analysisResult ? "No regions detected" : "Run a query to generate a change overlay mask."}
              </div>
            )}
            {renderRegionBoxes()}

            {analysisResult && evidences.length === 0 && regions.length === 0 && (
              <div
                role="status"
                className="pointer-events-none absolute top-11 left-1/2 -translate-x-1/2 z-20 rounded-full border border-border bg-card/95 px-3 py-1 text-[11px] font-medium text-foreground shadow-sm"
              >
                No regions detected
              </div>
            )}
          </div>
        ) : activeView === "side_by_side" ? (
          <div
            onMouseDown={(e) => {
              setIsPanning(true);
              panStartRef.current = { x: e.clientX - sbsPan.x, y: e.clientY - sbsPan.y };
            }}
            onMouseMove={(e) => {
              if (isPanning) {
                setSbsPan({
                  x: e.clientX - panStartRef.current.x,
                  y: e.clientY - panStartRef.current.y,
                });
              }
            }}
            onMouseUp={() => setIsPanning(false)}
            onMouseLeave={() => setIsPanning(false)}
            className="relative grid h-full w-full grid-cols-2 gap-px bg-border cursor-grab active:cursor-grabbing"
          >
            <div className="relative overflow-hidden bg-slate-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={primaryRaster.url}
                alt={t1Label}
                style={{ transform: `translate(${sbsPan.x}px, ${sbsPan.y}px) scale(${sbsZoom})` }}
                className="h-full w-full object-cover pointer-events-none"
              />
              <span className="absolute top-2 left-2 rounded-full bg-slate-950/75 px-2 py-0.5 text-[11px] text-white">
                {t1Label}
              </span>
            </div>
            <div className="relative overflow-hidden bg-slate-950">
              {secondaryRaster || activeEvidence ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={secondaryRaster?.url || activeEvidence?.image_url}
                  alt={t2Label}
                  style={{ transform: `translate(${sbsPan.x}px, ${sbsPan.y}px) scale(${sbsZoom})` }}
                  className="h-full w-full object-cover pointer-events-none"
                />
              ) : (
                <div className="flex h-full items-center justify-center p-3 text-center text-[11px] text-slate-300">
                  Add a secondary raster to compare side by side.
                </div>
              )}
              <span className="absolute top-2 right-2 rounded-full bg-slate-950/75 px-2 py-0.5 text-[11px] text-white">
                {t2Label}
              </span>
            </div>

            {/* Linked zoom controls */}
            <div className="absolute bottom-2 right-2 z-20 flex items-center gap-1 rounded-lg border border-border bg-card/90 p-1">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setSbsZoom((z) => Math.max(1, z - 0.25))}
                className="rounded p-1 text-foreground hover:bg-muted"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setSbsZoom((z) => Math.min(3, z + 0.25))}
                className="rounded p-1 text-foreground hover:bg-muted"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Reset pan and zoom"
                onClick={() => {
                  setSbsZoom(1);
                  setSbsPan({ x: 0, y: 0 });
                }}
                className="rounded p-1 text-foreground hover:bg-muted"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : sarImage ? (
          <div className="relative h-full w-full bg-slate-950">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={sarImage.url}
              alt="SAR backscatter raster"
              className="h-full w-full object-cover"
            />
            <span className="absolute top-2.5 left-2.5 rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[11px] font-medium text-white border border-white/15">
              SAR · {sarImage.filename}
            </span>
          </div>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
            <p className="text-[13px] font-medium text-foreground">No SAR raster uploaded</p>
            <p className="mt-1 max-w-xs text-[12px] font-normal text-muted-foreground">
              Upload a Sentinel-1 SAR tile in the Primary or Secondary slot to inspect radar backscatter here.
            </p>
          </div>
        )}
      </div>

      {/* Overlay opacity slider row */}
      <div className="flex items-center gap-3">
        <label htmlFor="workspace-overlay-opacity" className="text-[12px] font-normal text-muted-foreground whitespace-nowrap">
          Overlay opacity
        </label>
        <input
          id="workspace-overlay-opacity"
          type="range"
          min={0}
          max={100}
          value={overlayOpacity}
          onChange={(e) => onOverlayOpacityChange(Number(e.target.value))}
          className="h-1.5 flex-1 cursor-pointer accent-primary"
        />
        <span className="w-9 text-right text-[12px] font-normal text-foreground tabular-nums">
          {overlayOpacity}%
        </span>
      </div>

      {/* 4 Metrics cards */}
      <MetricsRow metrics={metrics} />

      {/* Action chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handleCycleLayer}
          disabled={evidences.length === 0}
          title={
            isActiveDifferenceMap
              ? DIFFERENCE_MAP_TOOLTIP
              : activeEvidence
                ? formatEvidenceTitle(activeEvidence.title, activeEvidence.layer_type, analysisResult?.task_type)
                : undefined
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-[12px] font-normal text-foreground hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <Layers className="h-3.5 w-3.5 text-muted-foreground" />
          <span>
            {activeEvidence
              ? formatEvidenceChipLabel(activeEvidence.title, activeEvidence.layer_type, analysisResult?.task_type)
              : "Layers"}
            {evidences.length > 1 ? ` (${(activeLayerIdx % evidences.length) + 1}/${evidences.length})` : ""}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleBoxes}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            showBoxes
              ? "border-primary/50 bg-primary/10 text-primary"
              : "border-border bg-background text-foreground hover:border-primary/60"
          }`}
        >
          <Target className="h-3.5 w-3.5" />
          <span>Grounding boxes</span>
        </button>

        {regions.length > 20 && (
          <button
            type="button"
            onClick={() => setShowAllRegions((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[12px] font-normal text-foreground hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {showAllRegions ? "Show top 20" : `Show all (${regions.length})`}
          </button>
        )}

        <button
          type="button"
          onClick={handleExportGeoTiff}
          disabled={!primaryRaster}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-[12px] font-normal text-foreground hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5 text-muted-foreground" />
          <span>Export GeoTIFF</span>
        </button>

        <button
          type="button"
          onClick={async () => {
            if (!analysisResult?.id) return;
            try {
              const { downloadAnalysisGeoJson } = await import("@/lib/api");
              await downloadAnalysisGeoJson(analysisResult.id);
            } catch {
              // ignore when analysis has no geo bounds
            }
          }}
          disabled={!analysisResult?.id}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-[12px] font-normal text-foreground hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5 text-muted-foreground" />
          <span>Export GeoJSON</span>
        </button>

        {analysisResult && (() => {
          const st = (analysisResult.statistics || {}) as Record<string, unknown>;
          const isRealVerified =
            st.hectares_available !== false &&
            typeof st.mean_ndvi_t1 === "number" &&
            typeof st.pixel_area_m2 === "number";
          return (
            <span
              className={`ml-auto inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                isRealVerified
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              }`}
            >
              {isRealVerified ? "Real raster, hectares verified" : "Indicative only"}
            </span>
          );
        })()}
      </div>

      {/* R3 quick layer toggles + hectare class cards (cleanly below canvas) */}
      {(() => {
        const st = (analysisResult?.statistics || {}) as Record<string, unknown>;
        const ndviIdx = evidences.findIndex((e) => e.layer_type === "ndvi_delta");
        const ndwiIdx = evidences.findIndex((e) => e.layer_type === "ndwi_delta");
        const overlayIdx = evidences.findIndex((e) => e.layer_type === "overlay");
        const hasSpectral = typeof st.mean_ndvi_t1 === "number";
        if (!hasSpectral && ndviIdx < 0 && ndwiIdx < 0) return null;
        return (
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-background/80 p-2.5">
            {(overlayIdx >= 0 || ndviIdx >= 0 || ndwiIdx >= 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {overlayIdx >= 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLayerIdx(overlayIdx);
                      onActiveViewChange("change_map");
                    }}
                    className={`rounded-md border px-2 py-0.5 text-[11px] ${
                      activeLayerIdx === overlayIdx
                        ? "border-primary bg-primary/10 text-primary font-medium"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Change map
                  </button>
                )}
                {ndviIdx >= 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLayerIdx(ndviIdx);
                      onActiveViewChange("change_map");
                    }}
                    className={`rounded-md border px-2 py-0.5 text-[11px] ${
                      activeLayerIdx === ndviIdx
                        ? "border-primary bg-primary/10 text-primary font-medium"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    NDVI delta
                  </button>
                )}
                {ndwiIdx >= 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLayerIdx(ndwiIdx);
                      onActiveViewChange("change_map");
                    }}
                    className={`rounded-md border px-2 py-0.5 text-[11px] ${
                      activeLayerIdx === ndwiIdx
                        ? "border-primary bg-primary/10 text-primary font-medium"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    NDWI delta
                  </button>
                )}
              </div>
            )}
            {hasSpectral && st.hectares_available !== false && (
              <div className="flex flex-wrap gap-2 text-[11px] text-foreground">
                <span className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5">
                  <span className="h-2 w-2 rounded-sm bg-red-500" />
                  Veg loss: {String(st.vegetation_loss_hectares ?? 0)} ha
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5">
                  <span className="h-2 w-2 rounded-sm bg-emerald-500" />
                  Veg gain: {String(st.vegetation_gain_hectares ?? 0)} ha
                </span>
                {"water_gain_hectares" in st && (
                  <span className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5">
                    <span className="h-2 w-2 rounded-sm bg-blue-500" />
                    Water gain: {String(st.water_gain_hectares ?? 0)} ha
                  </span>
                )}
                {"water_loss_hectares" in st && (
                  <span className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5">
                    <span className="h-2 w-2 rounded-sm bg-amber-500" />
                    Water loss: {String(st.water_loss_hectares ?? 0)} ha
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
