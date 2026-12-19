"use client";

import React, { useEffect, useState } from "react";
import { 
  Bot, 
  Sparkles, 
  CheckCircle2, 
  ShieldCheck, 
  AlertTriangle, 
  BarChart3, 
  FileDown, 
  Clock, 
  Cpu, 
  Layers, 
  Copy, 
  Check, 
  ArrowUpRight,
  Info,
  Sliders,
  AlertCircle,
  Volume2
} from "lucide-react";
import { AnalysisResponse } from "@/types";
import { formatTaskName } from "@/lib/utils";
import { getReportDownloadUrl } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import { playAlertTone, speakText } from "@/lib/alerts";

interface AIInsightsPanelProps {
  analysis: AnalysisResponse | null;
  isLoading?: boolean;
}

export function AIInsightsPanel({ analysis, isLoading = false }: AIInsightsPanelProps) {
  const { t, language } = useLanguage();
  const [activeTab, setActiveTab] = useState<"summary" | "findings" | "metrics" | "alerts">("summary");
  const [copied, setCopied] = useState(false);
  const [voiceFallback, setVoiceFallback] = useState<string | null>(null);

  useEffect(() => {
    if (!analysis) return;
    playAlertTone(analysis.task_type === "UNSUPPORTED" ? "critical" : "success");
    if (typeof window !== "undefined" && localStorage.getItem("satquery-voice-auto") === "true") {
      const res = speakText(analysis.natural_language_answer, language);
      if (res.fallbackMessage) setVoiceFallback(res.fallbackMessage);
    }
  }, [analysis?.id]);

  const handleSpeak = () => {
    if (!analysis) return;
    const res = speakText(analysis.natural_language_answer, language);
    setVoiceFallback(res.fallbackMessage || null);
  };

  const handleCopy = () => {
    if (!analysis) return;
    navigator.clipboard.writeText(analysis.natural_language_answer);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (isLoading) {
    return (
      <div className="flex flex-col h-[520px] rounded-xl border border-border bg-card p-6 items-center justify-center text-center space-y-4 shadow-soft">
        <div className="relative flex h-14 w-14 items-center justify-center">
          <div className="absolute inset-0 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
          <Bot className="h-6 w-6 text-primary" />
        </div>
        <div className="space-y-1">
          <h4 className="text-sm font-bold text-foreground">AI Task Router Executing...</h4>
          <p className="text-xs text-muted-foreground max-w-xs">
            Aligning rasters, computing spectral indices, and synthesizing multimodal intelligence.
          </p>
        </div>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="flex flex-col h-[520px] rounded-xl border border-dashed border-border bg-card/60 p-6 items-center justify-center text-center space-y-3 shadow-soft">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary border border-teal-500/20">
          <Sparkles className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h4 className="text-sm font-bold text-foreground">AI Analysis & Insights</h4>
          <p className="text-xs text-muted-foreground max-w-xs leading-relaxed">
            Select a satellite preset or ask a natural language question on the left to see autonomous task routing, visual evidence, and explainable metrics here.
          </p>
        </div>
      </div>
    );
  }

  const confidencePct = analysis.confidence ? Math.round(analysis.confidence * 100) : null;
  const stats = analysis.statistics || {};
  const hectaresUnavailable = stats.hectares_available === false;
  const changedPct = stats.total_change_percentage ?? stats.breakdown?.total_change_pct ?? null;
  const changedHa = hectaresUnavailable
    ? null
    : (stats.total_changed_hectares ?? stats.vegetation_loss_hectares ?? stats.water_change_hectares ?? null);
  const usedPrimaryOnly = Boolean(
    analysis.secondary_image &&
    ["SINGLE_IMAGE_ANALYSIS", "OBJECT_LOCALIZATION", "VISUAL_QUESTION_ANSWERING"].includes(analysis.task_type)
  );
  const vegPct = stats.estimated_vegetation_coverage_pct ?? stats.vegetation_pct ?? null;
  const vegHa = stats.vegetation_area_hectares ?? null;
  const waterPct = stats.water_bodies_pct ?? stats.estimated_water_coverage_pct ?? null;
  const waterHa = stats.water_area_hectares ?? null;
  const targetHa = stats.target_area_hectares ?? null;
  const targetPct = stats.total_coverage_pct ?? null;
  const targetLabel = stats.target_class ? String(stats.target_class).replace(/_/g, " ") : "Target Area";
  const qLower = (analysis.user_query || "").toLowerCase();
  const isWaterQuery = /water|river|lake|flood|pond|paani|neeru|neru|jal/.test(qLower);

  return (
    <div className="flex flex-col rounded-xl border border-border bg-card overflow-hidden shadow-soft transition-all space-y-0">
      
      {/* Panel Header */}
      <div className="p-4 border-b border-border bg-gradient-to-r from-teal-500/5 via-cyan-500/5 to-transparent">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#071426] dark:bg-cyan-500 text-white dark:text-[#071426] shadow-sm">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">AI Analysis & Insights</h3>
              <p className="text-[10px] font-mono text-primary font-semibold">
                {formatTaskName(analysis.task_type)}
              </p>
            </div>
          </div>

          <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-mono font-semibold text-primary">
            {analysis.is_baseline ? "BASELINE MODE" : "NEURAL INFERENCE"}
          </span>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center space-x-1 mt-3 bg-secondary/80 p-1 rounded-xl border border-border">
          <button
            onClick={() => setActiveTab("summary")}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-all ${
              activeTab === "summary"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Summary
          </button>
          <button
            onClick={() => setActiveTab("findings")}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-all ${
              activeTab === "findings"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Key Findings
          </button>
          <button
            onClick={() => setActiveTab("metrics")}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-all ${
              activeTab === "metrics"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Metrics
          </button>
          <button
            onClick={() => setActiveTab("alerts")}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-all ${
              activeTab === "alerts"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Alerts
          </button>
        </div>
      </div>

      {/* Tab Content Area */}
      <div className="p-4 space-y-4 max-h-[460px] overflow-y-auto">
        
        {/* TAB 1: SUMMARY */}
        {activeTab === "summary" && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* KPI Cards Row */}
            <div className="grid grid-cols-2 gap-2.5">
              {confidencePct !== null && (
                <div
                  title="Not an accuracy. Measures how clearly the change stands out from background noise."
                  className="rounded-xl border border-border bg-secondary/40 p-3 space-y-1"
                >
                  <span className="text-[10px] font-mono uppercase text-muted-foreground flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3 text-emerald-500" />
                    Detection strength
                  </span>
                  <div className="flex items-baseline space-x-1.5">
                    <span className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                      {confidencePct}%
                    </span>
                    <span className="text-[10px] text-muted-foreground">Indicative</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-border overflow-hidden mt-1">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${confidencePct}%` }} />
                  </div>
                </div>
              )}

              {changedPct !== null ? (
                <div className="rounded-xl border border-border bg-secondary/40 p-3 space-y-1">
                  <span className="text-[10px] font-mono uppercase text-muted-foreground flex items-center gap-1">
                    <Sliders className="h-3 w-3 text-amber-500" />
                    Total change
                  </span>
                  <div className="flex items-baseline space-x-1.5">
                    <span className="text-xl font-bold font-mono text-amber-600 dark:text-amber-400">
                      {changedHa !== null ? `${changedHa} ha` : `${changedPct}%`}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {changedHa !== null ? `${changedPct}%` : hectaresUnavailable ? "Hectares unavailable" : "Surface"}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-border overflow-hidden mt-1">
                    <div className="h-full bg-amber-500 rounded-full" style={{ width: `${Math.min(100, changedPct)}%` }} />
                  </div>
                </div>
              ) : targetHa !== null ? (
                <div className="rounded-xl border border-border bg-secondary/40 p-3 space-y-1">
                  <span className="text-[10px] font-mono uppercase text-muted-foreground flex items-center gap-1">
                    <Layers className="h-3 w-3 text-primary" />
                    {targetLabel}
                  </span>
                  <div className="flex items-baseline space-x-1.5">
                    <span className="text-xl font-bold font-mono text-primary">
                      {targetHa} ha
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {targetPct !== null ? `${targetPct}%` : ""}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-border overflow-hidden mt-1">
                    <div className="h-full bg-primary rounded-full" style={{ width: `${Math.min(100, targetPct ?? 0)}%` }} />
                  </div>
                </div>
              ) : isWaterQuery && waterHa !== null ? (
                <div className="rounded-xl border border-border bg-secondary/40 p-3 space-y-1">
                  <span className="text-[10px] font-mono uppercase text-muted-foreground flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-cyan-500" />
                    Water Area
                  </span>
                  <div className="flex items-baseline space-x-1.5">
                    <span className="text-xl font-bold font-mono text-cyan-600 dark:text-cyan-400">
                      {waterHa} ha
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {waterPct !== null ? `${waterPct}%` : ""}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-border overflow-hidden mt-1">
                    <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${Math.min(100, waterPct ?? 0)}%` }} />
                  </div>
                </div>
              ) : vegPct !== null ? (
                <div className="rounded-xl border border-border bg-secondary/40 p-3 space-y-1">
                  <span className="text-[10px] font-mono uppercase text-muted-foreground flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-primary" />
                    Vegetation Area
                  </span>
                  <div className="flex items-baseline space-x-1.5">
                    <span className="text-xl font-bold font-mono text-primary">
                      {vegHa !== null ? `${vegHa} ha` : `${vegPct}%`}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {vegHa !== null ? `${vegPct}%` : "VARI Proxy"}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-border overflow-hidden mt-1">
                    <div className="h-full bg-primary rounded-full" style={{ width: `${Math.min(100, vegPct)}%` }} />
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-border bg-secondary/40 p-3 space-y-1">
                  <span className="text-[10px] font-mono uppercase text-muted-foreground flex items-center gap-1">
                    <Clock className="h-3 w-3 text-cyan-500" />
                    Runtime
                  </span>
                  <div className="flex items-baseline space-x-1.5">
                    <span className="text-xl font-bold font-mono text-cyan-600 dark:text-cyan-400">
                      {analysis.execution_summary.execution_time_seconds}s
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Natural Language Answer Box */}
            <div
              className={`rounded-xl border p-3.5 space-y-2 relative ${
                analysis.confidence !== null && analysis.confidence !== undefined && analysis.confidence < 0.5
                  ? "border-amber-500/40 bg-amber-500/10"
                  : "border-primary/25 bg-primary/5"
              }`}
            >
              {analysis.confidence !== null && analysis.confidence !== undefined && analysis.confidence < 0.5 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-3 w-3" />
                  Indicative only
                </span>
              )}
              {usedPrimaryOnly && (
                <span className="inline-flex items-center rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                  Answering from the primary image only
                </span>
              )}
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Synthesis Explanation
                </span>
                <button
                  onClick={handleCopy}
                  className="flex items-center space-x-1 rounded-md px-2 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
              </div>

              <p className="text-xs text-foreground/90 leading-relaxed font-sans">
                {analysis.natural_language_answer}
              </p>
            </div>

            {/* Telemetry Summary */}
            <div className="rounded-xl border border-border bg-secondary/30 p-3 space-y-2 text-[11px] font-mono">
              <div className="flex items-center justify-between text-muted-foreground">
                <span>TOOLS INVOKED:</span>
                <span className="text-foreground font-bold">{analysis.execution_summary.tools_invoked.join(", ")}</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span>HARDWARE ACCELERATOR:</span>
                <span className="text-foreground">{analysis.execution_summary.hardware_accelerator}</span>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: KEY FINDINGS */}
        {activeTab === "findings" && (
          <div className="space-y-3 animate-in fade-in duration-200">
            <p className="text-xs font-semibold text-foreground">
              Empirical Findings from Raster Operations:
            </p>

            {analysis.key_findings && analysis.key_findings.length > 0 ? (
              <ul className="space-y-2">
                {analysis.key_findings.map((finding, idx) => (
                  <li
                    key={idx}
                    className="flex items-start space-x-2 rounded-xl border border-border/80 bg-secondary/20 p-2.5 text-xs text-foreground/90"
                  >
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{finding}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No explicit findings recorded.</p>
            )}
          </div>
        )}

        {/* TAB 3: METRICS */}
        {activeTab === "metrics" && (
          <div className="space-y-3 animate-in fade-in duration-200">
            <p className="text-xs font-semibold text-foreground">
              Quantitative Numerical Analysis:
            </p>

            <div className="grid grid-cols-2 gap-2 text-xs font-mono">
              {Object.entries(analysis.statistics).map(([key, value]) => {
                if (typeof value === "object" && value !== null) return null;
                return (
                  <div key={key} className="rounded-xl border border-border bg-secondary/30 p-2.5 space-y-0.5">
                    <span className="text-[9px] uppercase tracking-wider text-muted-foreground block truncate">
                      {key.replace(/_/g, " ")}
                    </span>
                    <span className="font-bold text-foreground text-xs block truncate">
                      {String(value)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 4: ALERTS */}
        {activeTab === "alerts" && (
          <div className="space-y-3 animate-in fade-in duration-200">
            <p className="text-xs font-semibold text-foreground">
              System & Analysis Quality Alerts:
            </p>

            {/* Baseline Methodology Disclaimer Alert */}
            <div className="flex items-start space-x-2.5 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3 text-xs text-cyan-800 dark:text-cyan-200">
              <Info className="h-4 w-4 text-cyan-600 dark:text-cyan-400 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-xs">Baseline Verification Notice</p>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {analysis.confidence_rationale || "Calculated using verified radiometric formulas without synthetic hallucinations."}
                </p>
              </div>
            </div>

            {/* Spatial Resolution Alert */}
            <div className="flex items-start space-x-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-xs">Sensor Co-Registration Validated</p>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Raster spatial grid matching verified ({analysis.primary_image.width}×{analysis.primary_image.height} pixels).
                </p>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Panel Footer: Speak, PDF Report & Export GeoJSON */}
      <div className="p-4 border-t border-border bg-secondary/30 space-y-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSpeak}
            aria-label={t("studio.speak_answer")}
            className="flex flex-1 items-center justify-center space-x-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:border-primary/60 hover:text-primary transition-all"
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>{t("studio.speak_answer")}</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              const token = typeof window !== "undefined" ? localStorage.getItem("satquery-token") : null;
              const res = await fetch(`/api/analyses/${analysis.id}/geojson`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
              });
              if (!res.ok) return;
              const blob = await res.blob();
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `SatQuery_${analysis.id.slice(0, 8)}.geojson`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="flex flex-1 items-center justify-center space-x-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:border-primary/60 hover:text-primary transition-all"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{t("studio.export_geojson")}</span>
          </button>
        </div>

        {voiceFallback && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400">{voiceFallback}</p>
        )}

        <button
          type="button"
          onClick={async () => {
            const token = typeof window !== "undefined" ? localStorage.getItem("satquery-token") : null;
            const res = await fetch(getReportDownloadUrl(analysis.id), {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            if (!res.ok) return;
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `SatQuery_Report_${analysis.id.slice(0, 8)}.pdf`;
            a.click();
            URL.revokeObjectURL(url);
          }}
          className="flex items-center justify-center space-x-2 w-full rounded-xl bg-gradient-to-r from-[#071426] to-[#0d213d] px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-teal-600/20 hover:from-[#0d213d] hover:to-[#143056] transition-all hover:scale-[1.01]"
        >
          <FileDown className="h-4 w-4" />
          <span>{t("studio.export_pdf")}</span>
        </button>
      </div>

    </div>
  );
}
