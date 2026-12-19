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
import { useLanguage, type Language } from "@/lib/i18n";

const ANALYZE_COPY: Record<Language, any> = {
  en: {
    badge: "Vision-Language Workspace",
    primaryLabel: "Primary Satellite Raster",
    primarySub: "Optical RGB or Multispectral",
    secondaryLabel: "Secondary / Comparison Raster",
    secondarySub: "Temporal T2 for change or SAR for radar fusion",
    errNoPrimary: "Please upload or select a primary satellite raster first.",
    errNoQuery: "Please enter an analysis query.",
    errFailed: "Analysis execution failed.",
    errLoad: "Could not load requested analysis or satellite asset.",
    loading: "Loading Studio...",
  },
  hi: {
    badge: "विज़न-लैंग्वेज कार्यक्षेत्र",
    primaryLabel: "प्राथमिक उपग्रह रास्टर",
    primarySub: "ऑप्टिकल रंगीन या मल्टीस्पेक्ट्रल",
    secondaryLabel: "द्वितीयक / तुलना रास्टर",
    secondarySub: "परिवर्तन के लिए समयबद्ध छवि या एसएआर रडार",
    errNoPrimary: "कृपया पहले प्राथमिक उपग्रह रास्टर अपलोड या चुनें।",
    errNoQuery: "कृपया विश्लेषण प्रश्न दर्ज करें।",
    errFailed: "विश्लेषण निष्पादन विफल रहा।",
    errLoad: "अनुरोधित विश्लेषण या छवि लोड नहीं हो सकी।",
    loading: "स्टूडियो लोड हो रहा है...",
  },
  te: {
    badge: "విజన్-లాంగ్వేజ్ కార్యక్షేత్రం",
    primaryLabel: "ప్రాథమిక ఉపగ్రహ రాస్టర్",
    primarySub: "ఆప్టికల్ రంగు లేదా మల్టీస్పెక్ట్రల్",
    secondaryLabel: "ద్వితీయ / పోలిక రాస్టర్",
    secondarySub: "మార్పు కోసం రెండవ తేదీ చిత్రం లేదా ఎస్ఏఆర్ రాడార్",
    errNoPrimary: "దయచేసి ముందుగా ప్రాథమిక ఉపగ్రహ రాస్టర్ అప్‌లోడ్ చేయండి లేదా ఎంచుకోండి.",
    errNoQuery: "దయచేసి విశ్లేషణ ప్రశ్న నమోదు చేయండి.",
    errFailed: "విశ్లేషణ అమలు విఫలమైంది.",
    errLoad: "అభ్యర్థించిన విశ్లేషణ లేదా చిత్రం లోడ్ కాలేదు.",
    loading: "స్టూడియో లోడ్ అవుతోంది...",
  },
};

const ResultMapOverlay = dynamic(
  () => import("@/components/stac/ResultMapOverlay"),
  { ssr: false }
);

function AnalyzeStudioContent() {
  const { t, language } = useLanguage();
  const c = ANALYZE_COPY[language];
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

  // Load existing analysis OR imported STAC asset if ID present in URL
  useEffect(() => {
    if (initialId) {
      fetchAnalysisDetail(initialId)
        .then((data) => {
          setAnalysisResult(data);
          setPrimaryImage(data.primary_image);
          setSecondaryImage(data.secondary_image || null);
          if (data.user_query) setQuery(data.user_query);
        })
        .catch(() => {
          fetchAssetDetail(initialId)
            .then((asset) => {
              setPrimaryImage(asset);
              setSecondaryImage(null);
              setAnalysisResult(null);
              setErrorMessage(null);
              if (asset.source === "stac" && asset.modality === "MULTISPECTRAL") {
                setQuery("Show vegetation health");
              }
            })
            .catch((err) => {
              console.error("Failed to load existing analysis or asset:", err);
              setErrorMessage(c.errLoad);
            });
        });
    } else if (initialPreset) {
      loadSamplePreset(initialPreset)
        .then((data) => {
          setPrimaryImage(data.primary_image);
          setSecondaryImage(data.secondary_image || null);
          setQuery(data.sample_query);
          setTaskOverride("");
          setAnalysisResult(null);
          setErrorMessage(null);
        })
        .catch((err) => console.error("Could not load preset:", err));
    }
  }, [initialId, initialPreset]);

  const handleSampleLoaded = (sample: LoadSampleResponse) => {
    setPrimaryImage(sample.primary_image);
    setSecondaryImage(sample.secondary_image || null);
    setQuery(sample.sample_query);
    setTaskOverride("");
    setAnalysisResult(null);
    setErrorMessage(null);
  };

  const handleExecute = async () => {
    if (!primaryImage) {
      setErrorMessage(c.errNoPrimary);
      return;
    }
    if (!query.trim()) {
      setErrorMessage(c.errNoQuery);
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
        parameters: { language },
      });
      setAnalysisResult(res);
    } catch (err: any) {
      setErrorMessage(err.message || c.errFailed);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleResetAll = () => {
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
              {c.badge}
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
              label={c.primaryLabel}
              sublabel={c.primarySub}
              image={primaryImage}
              onImageUploaded={(img) => {
                setPrimaryImage(img);
                setErrorMessage(null);
              }}
              onImageRemoved={() => setPrimaryImage(null)}
              defaultModality="OPTICAL"
              disabled={isAnalyzing}
            />
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-soft">
            <ImageDropzone
              label={c.secondaryLabel}
              sublabel={c.secondarySub}
              image={secondaryImage}
              onImageUploaded={(img) => {
                setSecondaryImage(img);
                setErrorMessage(null);
              }}
              onImageRemoved={() => setSecondaryImage(null)}
              defaultModality="OPTICAL"
              disabled={isAnalyzing}
            />
          </div>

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
