"use client";

import React, { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowUpRight, Sparkles } from "lucide-react";

const ResultMapOverlay = dynamic(
  () => import("@/components/stac/ResultMapOverlay"),
  { ssr: false }
);
import { AnalysisResponse, ImageMetadata } from "@/types";
import { analyzeQuery, loadSamplePreset, uploadImage } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import { playAlertTone, speakText } from "@/lib/alerts";
import { RasterTray, validateRasterFile } from "./RasterTray";
import { ChatThread } from "./ChatThread";
import { Composer } from "./Composer";
import { SwipeCanvas } from "./SwipeCanvas";
import {
  CanvasViewMode,
  WorkspaceMessage,
  extractWorkspaceMetrics,
  mapBoundingBoxesToRegions,
} from "./types";

const SUGGESTION_KEYS = [
  "ws.suggest.1",
  "ws.suggest.2",
  "ws.suggest.3",
  "ws.suggest.4",
  "ws.suggest.5",
];

interface QuickAnalysisWorkspaceProps {
  onAnalysisComplete: () => void;
}

export function QuickAnalysisWorkspace({ onAnalysisComplete }: QuickAnalysisWorkspaceProps) {
  const { t, language } = useLanguage();
  const suggestions = useMemo(() => SUGGESTION_KEYS.map((k) => t(k)), [t, language]);
  const [primaryRaster, setPrimaryRaster] = useState<ImageMetadata | null>(null);
  const [secondaryRaster, setSecondaryRaster] = useState<ImageMetadata | null>(null);
  const [primaryModality, setPrimaryModality] = useState<"OPTICAL" | "SAR" | "MULTISPECTRAL">("OPTICAL");
  const [secondaryModality, setSecondaryModality] = useState<"OPTICAL" | "SAR" | "MULTISPECTRAL">("OPTICAL");
  const [taskOverride, setTaskOverride] = useState<string>("");

  const [query, setQuery] = useState<string>("");
  const [messages, setMessages] = useState<WorkspaceMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingPresetKey, setLoadingPresetKey] = useState<string | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<"primary" | "secondary" | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [isDragOverPanel, setIsDragOverPanel] = useState<boolean>(false);

  const [activeView, setActiveView] = useState<CanvasViewMode>("swipe");
  const [overlayOpacity, setOverlayOpacity] = useState<number>(50);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResponse | null>(null);
  const [showBoxes, setShowBoxes] = useState<boolean>(true);

  const hiddenAddInputRef = useRef<HTMLInputElement>(null);

  const regions = useMemo(
    () => mapBoundingBoxesToRegions(analysisResult?.bounding_boxes, primaryRaster),
    [analysisResult, primaryRaster]
  );

  const metrics = useMemo(() => extractWorkspaceMetrics(analysisResult), [analysisResult]);

  const handleUploadToSlot = async (file: File, slot: "primary" | "secondary") => {
    const validationError = validateRasterFile(file);
    if (validationError) {
      setUploadNotice(validationError);
      return;
    }

    setUploadNotice(null);
    setUploadingSlot(slot);
    const modality = slot === "primary" ? primaryModality : secondaryModality;

    try {
      const res = await uploadImage(file, modality);
      if (slot === "primary") {
        setPrimaryRaster(res.image);
      } else {
        setSecondaryRaster(res.image);
      }
    } catch {
      setUploadNotice("Couldn't upload this raster. Check the file format and size (max 50 MB).");
    } finally {
      setUploadingSlot(null);
    }
  };

  const handlePanelDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOverPanel(false);
    if (isLoading || uploadingSlot) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const targetSlot: "primary" | "secondary" = !primaryRaster ? "primary" : "secondary";
    await handleUploadToSlot(file, targetSlot);
  };

  const runAnalysis = async (
    queryText: string,
    overridePrimary?: ImageMetadata | null,
    overrideSecondary?: ImageMetadata | null,
    overrideTask?: string
  ) => {
    const pImg = overridePrimary !== undefined ? overridePrimary : primaryRaster;
    const sImg = overrideSecondary !== undefined ? overrideSecondary : secondaryRaster;
    const tOverride = overrideTask !== undefined ? overrideTask : taskOverride;

    const trimmed = queryText.trim();
    if (!trimmed) return;

    if (!pImg) {
      setUploadNotice("Add a primary raster first, or select a preset on the canvas.");
      return;
    }

    setUploadNotice(null);
    const userMsg: WorkspaceMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setQuery("");
    setIsLoading(true);

    try {
      const res = await analyzeQuery({
        query: trimmed,
        primary_image_id: pImg.id,
        secondary_image_id: sImg?.id,
        task_override: tOverride || undefined,
        parameters: { language },
      });

      setAnalysisResult(res);
      setShowBoxes(true);
      if (res.visual_evidences?.length > 0 && !sImg) {
        setActiveView("change_map");
      } else {
        setActiveView("swipe");
      }

      const assistantMsg: WorkspaceMessage = {
        id: `assistant-${res.id}`,
        role: "assistant",
        content: res.natural_language_answer,
        timestamp: res.created_at || new Date().toISOString(),
        analysis: res,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      playAlertTone(
        res.task_type === "UNSUPPORTED"
          ? "critical"
          : res.confidence !== null && res.confidence !== undefined && res.confidence < 0.5
          ? "warning"
          : "success"
      );
      if (typeof window !== "undefined" && localStorage.getItem("satquery-voice-auto") === "true") {
        speakText(res.natural_language_answer, language);
      }
      onAnalysisComplete();
    } catch {
      playAlertTone("critical");
      const errorMsg: WorkspaceMessage = {
        id: `err-${Date.now()}`,
        role: "assistant",
        content: "Couldn't analyze these rasters. Check the file format and try again.",
        timestamp: new Date().toISOString(),
        error: true,
        retryQuery: trimmed,
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePresetRun = async (presetKey: string) => {
    if (loadingPresetKey || isLoading) return;
    setLoadingPresetKey(presetKey);
    setUploadNotice(null);
    try {
      const sample = await loadSamplePreset(presetKey);
      if (!sample.primary_image) {
        setUploadNotice("Couldn't load the selected preset.");
        return;
      }
      setPrimaryRaster(sample.primary_image);
      setSecondaryRaster(sample.secondary_image || null);
      setPrimaryModality(sample.primary_image.modality);
      if (sample.secondary_image) {
        setSecondaryModality(sample.secondary_image.modality);
      }
      setTaskOverride("");
      setLoadingPresetKey(null);
      await runAnalysis(sample.sample_query, sample.primary_image, sample.secondary_image || null, "");
    } catch {
      setUploadNotice("Couldn't load the selected preset. Ensure the backend server is running.");
      setLoadingPresetKey(null);
    }
  };

  const handleShowRegions = () => {
    setShowBoxes(true);
    if (activeView === "sar" || activeView === "side_by_side") {
      setActiveView("swipe");
    }
  };

  return (
    <section id="dashboard-studio" className="space-y-4 pt-2">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-lg sm:text-xl font-medium tracking-tight text-foreground flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <span>{t("dash.workspace_title")}</span>
          </h2>
          <p className="text-[13px] font-normal text-muted-foreground mt-0.5">
            {t("dash.workspace_subtitle")}
          </p>
        </div>

        <Link
          href={primaryRaster ? `/analyze?id=${primaryRaster.id}` : "/analyze"}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        >
          <span>{t("dash.fullscreen_studio")}</span>
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>

      {/* Unified Workspace Card */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="grid grid-cols-1 min-[900px]:grid-cols-[0.9fr_1.1fr] min-[900px]:min-h-[620px]">
          {/* Left Column: Chat Panel */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOverPanel(true);
            }}
            onDragLeave={() => setIsDragOverPanel(false)}
            onDrop={handlePanelDrop}
            className={`flex flex-col gap-2.5 p-3 border-b min-[900px]:border-b-0 min-[900px]:border-r transition-colors motion-reduce:transition-none ${
              isDragOverPanel ? "border-primary bg-primary/5" : "border-border bg-card"
            }`}
          >
            <RasterTray
              primaryRaster={primaryRaster}
              secondaryRaster={secondaryRaster}
              primaryModality={primaryModality}
              secondaryModality={secondaryModality}
              onPrimaryModalityChange={setPrimaryModality}
              onSecondaryModalityChange={setSecondaryModality}
              onPrimaryUploaded={setPrimaryRaster}
              onSecondaryUploaded={setSecondaryRaster}
              onPrimaryRemoved={() => {
                setPrimaryRaster(null);
                setAnalysisResult(null);
              }}
              onSecondaryRemoved={() => setSecondaryRaster(null)}
              taskOverride={taskOverride}
              onTaskOverrideChange={setTaskOverride}
              uploadingSlot={uploadingSlot}
              onUploadFile={handleUploadToSlot}
              disabled={isLoading}
            />

            {uploadNotice && (
              <div
                role="status"
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-[12px] font-normal text-foreground"
              >
                {uploadNotice}
              </div>
            )}

            <div className="border-t border-border" />

            {secondaryRaster &&
              analysisResult &&
              ["SINGLE_IMAGE_ANALYSIS", "OBJECT_LOCALIZATION", "VISUAL_QUESTION_ANSWERING"].includes(analysisResult.task_type) && (
                <div className="flex items-center">
                  <span className="inline-flex items-center rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    Answering from the primary image only
                  </span>
                </div>
              )}

            <ChatThread
              messages={messages}
              isLoading={isLoading}
              onShowRegions={handleShowRegions}
              onRetry={(q) => runAnalysis(q)}
              onSuggestionSelect={(text) => setQuery(text)}
              suggestions={suggestions}
            />

            <Composer
              query={query}
              setQuery={setQuery}
              onSend={() => runAnalysis(query)}
              onAddRasterClick={() => hiddenAddInputRef.current?.click()}
              isLoading={isLoading}
              suggestions={suggestions}
              onSuggestionSelect={(text) => setQuery(text)}
            />

            <input
              ref={hiddenAddInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.tif,.tiff"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const targetSlot: "primary" | "secondary" = !primaryRaster ? "primary" : "secondary";
                  await handleUploadToSlot(file, targetSlot);
                }
                e.target.value = "";
              }}
            />
          </div>

          {/* Right Column: Analysis Canvas (slightly darker surface) */}
          <div className="flex flex-col gap-2.5 p-3 bg-secondary/40 dark:bg-navy-elevated/40">
            <SwipeCanvas
              primaryRaster={primaryRaster}
              secondaryRaster={secondaryRaster}
              analysisResult={analysisResult}
              activeView={activeView}
              onActiveViewChange={setActiveView}
              overlayOpacity={overlayOpacity}
              onOverlayOpacityChange={setOverlayOpacity}
              regions={regions}
              metrics={metrics}
              showBoxes={showBoxes}
              onToggleBoxes={() => setShowBoxes((v) => !v)}
              onPresetRun={handlePresetRun}
              loadingPresetKey={loadingPresetKey}
            />
            {primaryRaster?.bounds && primaryRaster.bounds.length === 4 && (
              <ResultMapOverlay
                primaryImage={primaryRaster}
                boundingBoxes={analysisResult?.bounding_boxes}
                taskType={analysisResult?.task_type}
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
