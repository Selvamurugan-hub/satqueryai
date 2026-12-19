"use client";

import React, { useState, useEffect, Suspense } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { 
  Layers, 
  Bot, 
  Sparkles, 
  AlertCircle, 
  RotateCcw,
  Sliders
} from "lucide-react";
import { ImageMetadata, AnalysisResponse, LoadSampleResponse } from "@/types";
import { ImageDropzone } from "@/components/analyze/ImageDropzone";
import { SamplePresets } from "@/components/analyze/SamplePresets";
import { QueryInput } from "@/components/analyze/QueryInput";
import { VisualizerCanvas } from "@/components/analyze/VisualizerCanvas";
import { AIInsightsPanel } from "@/components/analyze/AIInsightsPanel";
import { StatisticsPanel } from "@/components/analyze/StatisticsPanel";
import { analyzeQuery, fetchAnalysisDetail, fetchAssetDetail, loadSamplePreset } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import {
  applySlotAction,
  clearRasterSlots,
  computeRasterCompatibilityWarnings,
  isTooSmallForChange,
  loadRasterSlots,
  resolveTargetSlot,
  saveRasterSlots,
} from "@/lib/rasterStore";

const ResultMapOverlay = dynamic(
  () => import("@/components/stac/ResultMapOverlay"),
  { ssr: false }
);

function AnalyzeStudioContent() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const initialId = searchParams.get("id");
  const initialPreset = searchParams.get("preset");

  // Studio State
  const [primaryImage, setPrimaryImage] = useState<ImageMetadata | null>(null);
  const [secondaryImage, setSecondaryImage] = useState<ImageMetadata | null>(null);
  const [query, setQuery] = useState<string>("");
  const [taskOverride, setTaskOverride] = useState<string>("");
  
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Hydrate persisted slots from sessionStorage on mount (survives route changes & refresh)
  useEffect(() => {
    const saved = loadRasterSlots();
    if (!initialId && !initialPreset) {
      if (saved.primary) setPrimaryImage(saved.primary);
      if (saved.secondary) setSecondaryImage(saved.secondary);
    }
  }, [initialId, initialPreset]);

  const setAndPersistSlot = (slot: "primary" | "secondary", img: ImageMetadata | null) => {
    const current = loadRasterSlots();
    const next = img
      ? applySlotAction(current, { type: "SET_SLOT", slot, image: img })
      : applySlotAction(current, { type: "CLEAR_SLOT", slot });
    saveRasterSlots(next);
    setPrimaryImage(next.primary);
    setSecondaryImage(next.secondary);
  };

  const compatibilityWarnings = computeRasterCompatibilityWarnings(primaryImage, secondaryImage);

  // Load existing analysis OR imported STAC asset if ID present in URL
  useEffect(() => {
    if (initialId) {
      fetchAnalysisDetail(initialId)
        .then((data) => {
          setAnalysisResult(data);
          const next = { primary: data.primary_image, secondary: data.secondary_image || null };
          saveRasterSlots(next);
          setPrimaryImage(next.primary);
          setSecondaryImage(next.secondary);
          if (data.user_query) setQuery(data.user_query);
        })
        .catch(() => {
          fetchAssetDetail(initialId)
            .then((asset) => {
              const current = loadRasterSlots();
              const target = resolveTargetSlot(current);
              if (target === "primary" || target === "secondary") {
                const next = applySlotAction(current, { type: "SET_SLOT", slot: target, image: asset });
                saveRasterSlots(next);
                setPrimaryImage(next.primary);
                setSecondaryImage(next.secondary);
              } else {
                setPrimaryImage(current.primary);
                setSecondaryImage(current.secondary);
              }
              setAnalysisResult(null);
              setErrorMessage(null);
              if (asset.source === "stac" && asset.modality === "MULTISPECTRAL") {
                setQuery("Show vegetation health");
              }
            })
            .catch((err) => {
              console.error("Failed to load existing analysis or asset:", err);
              setErrorMessage("Could not load requested analysis or satellite asset.");
            });
        });
    } else if (initialPreset) {
      loadSamplePreset(initialPreset)
        .then((data) => {
          const next = { primary: data.primary_image, secondary: data.secondary_image || null };
          saveRasterSlots(next);
          setPrimaryImage(next.primary);
          setSecondaryImage(next.secondary);
          setQuery(data.sample_query);
          setTaskOverride("");
          setAnalysisResult(null);
          setErrorMessage(null);
        })
        .catch((err) => console.error("Could not load preset:", err));
    }
  }, [initialId, initialPreset]);

  const handleSampleLoaded = (sample: LoadSampleResponse) => {
    const next = { primary: sample.primary_image, secondary: sample.secondary_image || null };
    saveRasterSlots(next);
    setPrimaryImage(next.primary);
    setSecondaryImage(next.secondary);
    setQuery(sample.sample_query);
    setTaskOverride("");
    setAnalysisResult(null);
    setErrorMessage(null);
  };

  const handleExecute = async () => {
    if (!primaryImage) {
      setErrorMessage("Please upload or select a primary satellite raster first.");
      return;
    }
    if (!query.trim()) {
      setErrorMessage("Please enter an analysis query.");
      return;
    }
    const wantsChange =
      taskOverride === "CHANGE_DETECTION" ||
      /change|compare|before|after|urban expansion|growth|loss|difference/i.test(query);
    if (wantsChange && !secondaryImage) {
      setErrorMessage(t("explore.add_second_date"));
      return;
    }
    if (wantsChange && (isTooSmallForChange(primaryImage) || isTooSmallForChange(secondaryImage))) {
      setErrorMessage("Both rasters must be at least 64 × 64 px to run change detection.");
      return;
    }

    setErrorMessage(null);
    setAnalysisResult(null);
    setIsAnalyzing(true);

    try {
      const res = await analyzeQuery({
        query: query.trim(),
        primary_image_id: primaryImage.id,
        secondary_image_id: secondaryImage?.id,
        task_override: taskOverride || undefined,
      });
      setAnalysisResult(res);
    } catch (err: any) {
      setErrorMessage(err.message || "Analysis execution failed.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleResetAll = () => {
    clearRasterSlots();
    setPrimaryImage(null);
    setSecondaryImage(null);
    setQuery("");
    setTaskOverride("");
    setAnalysisResult(null);
    setErrorMessage(null);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Studio Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {t("studio.title")}
            </h1>
            <span className="rounded-md bg-[#071426] dark:bg-cyan-500/15 border border-[#071426] dark:border-cyan-400/30 px-2.5 py-0.5 text-[10px] font-mono font-semibold text-cyan-300 uppercase tracking-wider">
              Vision-Language Workspace
            </span>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            {t("studio.subtitle")}
          </p>
        </div>

        <button
          onClick={handleResetAll}
          disabled={isAnalyzing}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors shadow-soft"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>{t("studio.clear")}</span>
        </button>
      </div>

      {/* Error Banner */}
      {errorMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* 3-Column Studio Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* ========================================================= */}
        {/* LEFT COLUMN: Inputs & Query (4 of 12 cols)                */}
        {/* ========================================================= */}
        <div className="lg:col-span-4 space-y-4">
          <SamplePresets
            onSampleLoaded={handleSampleLoaded}
            disabled={isAnalyzing}
          />

          <div className="rounded-xl border border-border bg-card p-4 shadow-soft">
            <ImageDropzone
              label="Primary Satellite Raster (Date 1)"
              sublabel="Optical RGB or Multispectral"
              image={primaryImage}
              onImageUploaded={(img) => {
                setAndPersistSlot("primary", img);
                setErrorMessage(null);
              }}
              onImageRemoved={() => setAndPersistSlot("primary", null)}
              defaultModality="OPTICAL"
              disabled={isAnalyzing}
            />
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-soft">
            <ImageDropzone
              label="Secondary / Comparison Raster (Date 2)"
              sublabel="Temporal T2 for change or SAR for radar fusion"
              image={secondaryImage}
              onImageUploaded={(img) => {
                setAndPersistSlot("secondary", img);
                setErrorMessage(null);
              }}
              onImageRemoved={() => setAndPersistSlot("secondary", null)}
              defaultModality="OPTICAL"
              disabled={isAnalyzing}
            />
          </div>

          {compatibilityWarnings.length > 0 && (
            <div className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-[11px] text-amber-800 dark:text-amber-200">
              {compatibilityWarnings.map((w, idx) => (
                <p key={idx}>⚠ {w}</p>
              ))}
            </div>
          )}

          <QueryInput
            query={query}
            setQuery={setQuery}
            taskOverride={taskOverride}
            setTaskOverride={setTaskOverride}
            onExecute={handleExecute}
            isLoading={isAnalyzing}
            disabled={!primaryImage}
          />
        </div>

        {/* ========================================================= */}
        {/* CENTER COLUMN: Visualizer Canvas (5 of 12 cols)          */}
        {/* ========================================================= */}
        <div className="lg:col-span-5 space-y-4">
          <VisualizerCanvas
            primaryImage={primaryImage}
            secondaryImage={secondaryImage}
            visualEvidences={analysisResult?.visual_evidences || []}
            boundingBoxes={analysisResult?.bounding_boxes || []}
            taskType={analysisResult?.task_type}
          />

          {primaryImage?.bounds && (
            <ResultMapOverlay
              primaryImage={primaryImage}
              boundingBoxes={analysisResult?.bounding_boxes}
              taskType={analysisResult?.task_type}
            />
          )}

          {analysisResult && (
            <StatisticsPanel
              statistics={analysisResult.statistics}
              taskType={analysisResult.task_type}
            />
          )}
        </div>

        {/* ========================================================= */}
        {/* RIGHT COLUMN: AI Insights Panel (3 of 12 cols)           */}
        {/* ========================================================= */}
        <div className="lg:col-span-3 space-y-4">
          <AIInsightsPanel
            analysis={analysisResult}
            isLoading={isAnalyzing}
          />
        </div>
      </div>
    </div>
  );
}

export default function AnalyzeStudioPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading Studio...</div>}>
      <AnalyzeStudioContent />
    </Suspense>
  );
}
