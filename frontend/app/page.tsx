"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ArrowRight,
  UploadCloud,
  Loader2,
  BarChart2,
  Sliders,
  Sparkles,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from "recharts";
import {
  DashboardStats,
  ImageMetadata,
  AnalysisResponse,
  LoadSampleResponse,
} from "@/types";
import {
  fetchDashboardMetrics,
  analyzeQuery,
  loadSamplePreset,
} from "@/lib/api";
import { formatTaskName } from "@/lib/utils";
import { SamplePresets } from "@/components/analyze/SamplePresets";
import { ImageDropzone } from "@/components/analyze/ImageDropzone";
import { QueryInput } from "@/components/analyze/QueryInput";
import { VisualizerCanvas } from "@/components/analyze/VisualizerCanvas";
import { AIInsightsPanel } from "@/components/analyze/AIInsightsPanel";
import { StatisticsPanel } from "@/components/analyze/StatisticsPanel";

const FEATURED_SECTIONS = [
  {
    key: "urban_expansion",
    title: "Urban expansion",
    subtitle: "Change detection",
    image: "/img/sections/1.png",
  },
  {
    key: "agriculture_canopy",
    title: "Agricultural land",
    subtitle: "Spectral & NDVI",
    image: "/img/sections/2.png",
  },
  {
    key: "coastal_harbor_sar",
    title: "Coastal harbor",
    subtitle: "Optical + SAR",
    image: "/img/sections/3.png",
  },
  {
    key: "deforestation",
    title: "Deforestation",
    subtitle: "Canopy assessment",
    image: "/img/sections/4.png",
  },
  {
    key: "disaster_flood",
    title: "Flood inundation",
    subtitle: "Disaster assessment",
    image: "/img/sections/5.png",
  },
];

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingPresetKey, setLoadingPresetKey] = useState<string | null>(null);

  // Embedded Studio State
  const [primaryImage, setPrimaryImage] = useState<ImageMetadata | null>(null);
  const [secondaryImage, setSecondaryImage] = useState<ImageMetadata | null>(null);
  const [query, setQuery] = useState<string>("");
  const [taskOverride, setTaskOverride] = useState<string>("");
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const studioRef = useRef<HTMLElement>(null);

  useEffect(() => {
    fetchDashboardMetrics()
      .then((data) => setStats(data))
      .catch((err) => console.error("Could not load dashboard metrics:", err))
      .finally(() => setIsLoading(false));
  }, []);

  const handleSampleLoaded = (sample: LoadSampleResponse) => {
    setPrimaryImage(sample.primary_image);
    setSecondaryImage(sample.secondary_image || null);
    setQuery(sample.sample_query);
    setTaskOverride("");
    setAnalysisResult(null);
    setErrorMessage(null);
  };

  const handleFeaturedCardClick = async (key: string) => {
    if (loadingPresetKey) return;
    setLoadingPresetKey(key);
    try {
      const sample = await loadSamplePreset(key);
      handleSampleLoaded(sample);
      studioRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      console.error("Failed to load featured preset:", err);
      setErrorMessage("Could not load preset. Ensure the backend server is running.");
    } finally {
      setLoadingPresetKey(null);
    }
  };

  const handleExecute = async () => {
    if (!primaryImage) {
      setErrorMessage("Please upload or select a satellite raster first.");
      return;
    }
    if (!query.trim()) {
      setErrorMessage("Please enter an analysis query.");
      return;
    }

    setErrorMessage(null);
    setIsAnalyzing(true);

    try {
      const res = await analyzeQuery({
        query: query.trim(),
        primary_image_id: primaryImage.id,
        secondary_image_id: secondaryImage?.id,
        task_override: taskOverride || undefined,
      });
      setAnalysisResult(res);
      fetchDashboardMetrics().then(setStats).catch(() => {});
    } catch (err: any) {
      setErrorMessage(err.message || "Analysis execution failed.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const taskChartData = stats
    ? [
        { name: "Change Detection", count: stats.change_detections, color: "#0284c7" },
        { name: "Optical + SAR", count: stats.optical_sar_fusions, color: "#06b6d4" },
        { name: "VQA Queries", count: stats.vqa_queries, color: "#10b981" },
        {
          name: "Single Rasters",
          count: Math.max(
            0,
            stats.total_analyses -
              stats.change_detections -
              stats.optical_sar_fusions -
              stats.vqa_queries
          ),
          color: "#6366f1",
        },
      ]
    : [];

  const kpiItems = [
    { label: "Total analyses", value: isLoading ? "—" : String(stats?.total_analyses ?? 0) },
    { label: "Images profiled", value: isLoading ? "—" : String(stats?.images_processed ?? 0) },
    { label: "Change detections", value: isLoading ? "—" : String(stats?.change_detections ?? 0) },
    { label: "Optical + SAR", value: isLoading ? "—" : String(stats?.optical_sar_fusions ?? 0) },
    { label: "VQA queries", value: isLoading ? "—" : String(stats?.vqa_queries ?? 0) },
    {
      label: "Avg. latency",
      value: isLoading
        ? "—"
        : `${(stats?.avg_processing_time ?? 0).toFixed(2)}s`,
    },
  ];

  return (
    <div className="w-full">
      {/* 1. Full-Bleed Aerospace Hero Banner */}
      <section className="relative overflow-hidden bg-[#071426] text-white border-b border-white/10">
        {/* Background Satellite Earth Image (Bright & Vivid) */}
        <div
          className="absolute inset-0 bg-no-repeat bg-right bg-cover opacity-100 brightness-125 contrast-105 saturate-110 pointer-events-none"
          style={{ backgroundImage: "url('/img/dashbaord.png')" }}
          aria-hidden="true"
        />
        {/* Subtle Left-Only Navy Gradient Scrim for Crisp Typography */}
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#071426] via-[#071426]/65 via-35% to-transparent pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
          <div className="max-w-xl space-y-5">
            <p className="text-[11px] font-mono font-medium uppercase tracking-[0.18em] text-cyan-300/90">
              Earth Observation &nbsp;/&nbsp; Multimodal Remote Sensing
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white leading-[1.12]">
              Welcome to SatQuery AI
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-md">
              Ask questions, compare satellite images and explore changes over time.
            </p>

            <div className="flex flex-wrap items-center gap-5 pt-2">
              <Link
                href="/analyze"
                className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#071426] shadow-sm hover:bg-slate-100 transition-colors"
              >
                <span>Open Analysis Studio</span>
                <ArrowUpRight className="h-4 w-4" />
              </Link>

              <Link
                href="/reports"
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-200 hover:text-white transition-colors"
              >
                <span>View reports</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Clean 6-Column KPI Telemetry Strip */}
      <section className="bg-card border-b border-border">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-border">
            {kpiItems.map((item) => (
              <div key={item.label} className="py-5 px-4 first:pl-0 last:pr-0">
                <p className="text-xs font-medium text-muted-foreground">{item.label}</p>
                <p className="mt-1.5 text-2xl sm:text-[26px] font-bold tracking-tight text-foreground tabular-nums">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Main Content Container */}
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
        {/* 3. Start an Analysis (5 Featured Sections) */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
              Start an analysis
            </h2>
            <button
              type="button"
              onClick={() => studioRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-card px-3.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/5 transition-colors"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>Custom upload</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {FEATURED_SECTIONS.map((sec) => {
              const isPresetLoading = loadingPresetKey === sec.key;
              return (
                <button
                  key={sec.key}
                  type="button"
                  onClick={() => handleFeaturedCardClick(sec.key)}
                  disabled={Boolean(loadingPresetKey)}
                  className="group text-left rounded-xl overflow-hidden border border-border bg-card shadow-soft hover:shadow-card-hover hover:border-primary/40 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
                    <img
                      src={sec.image}
                      alt={sec.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    {isPresetLoading && (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#071426]/60 backdrop-blur-[1px]">
                        <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
                      </div>
                    )}
                  </div>
                  <div className="p-3.5">
                    <p className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                      {sec.title}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">{sec.subtitle}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 4. Recent Analyses Table */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
              Recent analyses
            </h2>
            <Link
              href="/history"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <span>View history</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="rounded-xl border border-border bg-card overflow-hidden shadow-soft">
            {isLoading ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                Loading recent analyses...
              </div>
            ) : !stats?.recent_analyses || stats.recent_analyses.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No analyses recorded yet. Select one of the 5 presets above or upload a raster below.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold text-muted-foreground">
                      <th className="py-3 px-4">Query</th>
                      <th className="py-3 px-4">Task</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-xs">
                    {stats.recent_analyses.slice(0, 5).map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-muted/30 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-medium text-foreground max-w-md truncate">
                          {item.user_query || item.natural_language_answer}
                        </td>
                        <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap">
                          {formatTaskName(item.task_type)}
                        </td>
                        <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap tabular-nums">
                          {new Date(item.created_at).toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <Link
                            href={`/history?id=${item.id}`}
                            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                          >
                            <span>Open</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* 5. Interactive Studio & Task Distribution */}
        <section ref={studioRef} id="dashboard-studio" className="space-y-5 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-border pb-3">
            <div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>Quick Analysis Workspace</span>
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Upload your own Optical/SAR rasters or run any loaded preset directly from the dashboard.
              </p>
            </div>
            <Link
              href="/analyze"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
            >
              <span>Full-screen Studio</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <SamplePresets onSampleLoaded={handleSampleLoaded} disabled={isAnalyzing} />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Controls */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-soft">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <ImageDropzone
                    label="Primary Raster"
                    sublabel="Optical / Pre-event / T1"
                    image={primaryImage}
                    onImageUploaded={setPrimaryImage}
                    onImageRemoved={() => setPrimaryImage(null)}
                    disabled={isAnalyzing}
                  />
                  <ImageDropzone
                    label="Secondary Raster"
                    sublabel="Optional / Post-event / SAR"
                    image={secondaryImage}
                    onImageUploaded={setSecondaryImage}
                    onImageRemoved={() => setSecondaryImage(null)}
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

                {errorMessage && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                    {errorMessage}
                  </div>
                )}
              </div>

              {/* Task Distribution Chart */}
              {stats && stats.total_analyses > 0 && (
                <div className="rounded-xl border border-border bg-card p-5 shadow-soft space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <BarChart2 className="h-4 w-4 text-primary" />
                      Task Breakdown
                    </span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {stats.total_analyses} total runs
                    </span>
                  </div>
                  <div className="h-40 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={taskChartData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#94a3b8" />
                        <YAxis allowDecimals={false} tick={{ fontSize: 10 }} stroke="#94a3b8" />
                        <Tooltip
                          contentStyle={{
                            fontSize: "12px",
                            borderRadius: "8px",
                            border: "1px solid var(--border)",
                            backgroundColor: "var(--card)",
                            color: "var(--foreground)",
                          }}
                        />
                        <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                          {taskChartData.map((entry, idx) => (
                            <Cell key={`cell-${idx}`} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>

            {/* Right Results & Visualizer */}
            <div className="lg:col-span-7 space-y-4">
              <VisualizerCanvas
                primaryImage={primaryImage}
                secondaryImage={secondaryImage}
                visualEvidences={analysisResult?.visual_evidences || []}
                boundingBoxes={analysisResult?.bounding_boxes || []}
                taskType={analysisResult?.task_type}
              />

              {analysisResult && (
                <div className="grid grid-cols-1 gap-4">
                  <AIInsightsPanel analysis={analysisResult} isLoading={isAnalyzing} />
                  <StatisticsPanel
                    statistics={analysisResult.statistics}
                    taskType={analysisResult.task_type}
                  />
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
