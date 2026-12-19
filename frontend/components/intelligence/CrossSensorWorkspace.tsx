"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Cloud,
  Compass,
  FileDown,
  Info,
  Layers,
  Loader2,
  MapPin,
  Radar,
  Satellite,
  Sliders,
  Sparkles,
} from "lucide-react";
import { AnalysisResponse } from "@/types";
import { getReportDownloadUrl, runCrossSensorIntelligence } from "@/lib/api";
import { AoiBBox, AoiMapPicker, measureAoiBbox } from "@/components/stac/AoiMapPicker";
import { ComparisonSlider } from "@/components/analyze/ComparisonSlider";
import { useLanguage, type Language } from "@/lib/i18n";

const CS_COPY: Record<Language, any> = {
  en: {
    pairingTitle: "Near-Real-Time Pair Pairing",
    sampleBtn: "Coimbatore (~11°N, 77°E)",
    notePrefix: "Pairs near-real-time Sentinel-2 optical data with the nearest Sentinel-1 SAR RTC scene within",
    days: "days",
    targetDate: "Target Date",
    maxGap: "Max Sensor Gap (days)",
    maxCloud: "Max S2 Cloud Cover",
    aoiBox: "AOI Bounding Box",
    drawHint: "Draw a rectangle on the map or select Coimbatore.",
    running: "Pairing & Running Lee + Kappa Fusion...",
    runBtn: "Run Cross-Sensor Analysis",
    optTitle: "Optical (Sentinel-2)",
    optEmpty: "No optical scene paired yet.",
    sarTitle: "SAR (Sentinel-1)",
    sarEmpty: "No SAR scene paired yet.",
    swipeLabel: "Optical / SAR Swipe",
  },
  hi: {
    pairingTitle: "सेंटिनल युग्म संलयन",
    sampleBtn: "कोयंबटूर नमूना क्षेत्र",
    notePrefix: "सेंटिनल-2 ऑप्टिकल डेटा को निकटतम सेंटिनल-1 एसएआर दृश्य के साथ जोड़ता है:",
    days: "दिन",
    targetDate: "लक्ष्य तिथि",
    maxGap: "अधिकतम अंतराल (दिन)",
    maxCloud: "अधिकतम बादल आवरण",
    aoiBox: "रुचि क्षेत्र सीमांकन",
    drawHint: "मानचित्र पर आयत बनाएँ या कोयंबटूर चुनें।",
    running: "संलयन विश्लेषण चल रहा है...",
    runBtn: "क्रॉस-सेंसर विश्लेषण चलाएँ",
    optTitle: "ऑप्टिकल (सेंटिनल-2)",
    optEmpty: "अभी कोई ऑप्टिकल दृश्य नहीं जुड़ा है।",
    sarTitle: "एसएआर (सेंटिनल-1)",
    sarEmpty: "अभी कोई एसएआर दृश्य नहीं जुड़ा है।",
    swipeLabel: "ऑप्टिकल / एसएआर स्वाइप",
  },
  te: {
    pairingTitle: "సెంటినెల్ జత కలయిక",
    sampleBtn: "కోయంబత్తూర్ నమూనా ప్రాంతం",
    notePrefix: "సెంటినెల్-2 ఆప్టికల్ డేటాను సమీప సెంటినెల్-1 ఎస్ఏఆర్ దృశ్యంతో జత చేస్తుంది:",
    days: "రోజులు",
    targetDate: "లక్ష్య తేదీ",
    maxGap: "గరిష్ట సెన్సార్ వ్యత్యాసం (రోజులు)",
    maxCloud: "గరిష్ట మేఘావృతం",
    aoiBox: "ఆసక్తి ప్రాంత సరిహద్దు",
    drawHint: "మ్యాప్‌లో దీర్ఘచతురస్రం గీయండి లేదా కోయంబత్తూర్ ఎంచుకోండి.",
    running: "సమ్మేళన విశ్లేషణ జరుగుతోంది...",
    runBtn: "క్రాస్-సెన్సార్ విశ్లేషణ అమలు చేయండి",
    optTitle: "ఆప్టికల్ (సెంటినెల్-2)",
    optEmpty: "ఇంకా ఆప్టికల్ దృశ్యం జత చేయబడలేదు.",
    sarTitle: "ఎస్ఏఆర్ (సెంటినెల్-1)",
    sarEmpty: "ఇంకా ఎస్ఏఆర్ దృశ్యం జత చేయబడలేదు.",
    swipeLabel: "ఆప్టికల్ / ఎస్ఏఆర్ స్వైప్",
  },
};

function defaultTargetDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 7);
  return d.toISOString().slice(0, 10);
}

export function CrossSensorWorkspace() {
  const { language } = useLanguage();
  const c = CS_COPY[language];
  const [bbox, setBbox] = useState<AoiBBox | null>(null);
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lon: number; zoom: number; nonce: number } | null>(null);
  const [targetDate, setTargetDate] = useState<string>(() => defaultTargetDate());
  const [maxGapDays, setMaxGapDays] = useState<number>(3);
  const [cloudMax, setCloudMax] = useState<number>(30);

  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<AnalysisResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [opticalPaneOpen, setOpticalPaneOpen] = useState(true);
  const [sarPaneOpen, setSarPaneOpen] = useState(true);
  const [showProvenance, setShowProvenance] = useState(false);
  const [activeView, setActiveView] = useState<string>("swipe");

  const metrics = useMemo(() => (bbox ? measureAoiBbox(bbox) : null), [bbox]);

  const handleCoimbatorePreset = () => {
    const sampleBox: AoiBBox = [76.92, 10.98, 76.98, 11.04];
    setBbox(sampleBox);
    setFlyTarget({ lat: 11.01, lon: 76.95, zoom: 12, nonce: Date.now() });
    setErrorMessage(null);
  };

  const handleRun = async () => {
    if (!bbox) {
      setErrorMessage("Select or draw an AOI rectangle on the map first.");
      return;
    }
    if (metrics && !metrics.isValid) {
      setErrorMessage(
        !metrics.insideIndia
          ? "AOI must lie inside India bounds [68, 6, 98, 37]."
          : `AOI (${metrics.widthKm.toFixed(1)} × ${metrics.heightKm.toFixed(1)} km) exceeds 15 km × 15 km.`
      );
      return;
    }

    setErrorMessage(null);
    setIsRunning(true);
    try {
      const res = await runCrossSensorIntelligence({
        bbox,
        target_date: targetDate,
        max_gap_days: maxGapDays,
        cloud_max: cloudMax,
      });
      setResult(res);
      setActiveView("swipe");
    } catch (err: any) {
      setErrorMessage(err.message || "Cross-sensor analysis failed.");
    } finally {
      setIsRunning(false);
    }
  };

  const stats = result?.statistics || {};
  const provenance = result?.provenance || {};
  const confPct = result?.confidence !== undefined && result?.confidence !== null ? Math.round(result.confidence * 1000) / 10 : null;
  const opticalLayer = result?.visual_evidences.find((v) => v.title.includes("Optical True Color"));
  const sarLayer = result?.visual_evidences.find((v) => v.title.includes("SAR Lee-Filtered"));

  return (
    <div className="space-y-6">
      {errorMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Top Row: Map + Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-border bg-card p-4 space-y-4 shadow-soft">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radar className="h-4 w-4 text-cyan-500" />
                <h2 className="text-sm font-bold text-foreground">{c.pairingTitle}</h2>
              </div>
              <button
                type="button"
                onClick={handleCoimbatorePreset}
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20"
              >
                <MapPin className="h-3 w-3" />
                <span>{c.sampleBtn}</span>
              </button>
            </div>

            <p className="text-[11px] text-muted-foreground rounded-lg border border-border bg-secondary/30 px-3 py-2">
              {c.notePrefix} ±{maxGapDays} {c.days}.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-muted-foreground" />
                  {c.targetDate}
                </label>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5 text-xs text-foreground focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">
                  {c.maxGap}
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={maxGapDays}
                  onChange={(e) => setMaxGapDays(Math.max(1, Math.min(30, Number(e.target.value) || 3)))}
                  className="w-full rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5 text-xs text-foreground focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-foreground flex items-center gap-1">
                  <Cloud className="h-3.5 w-3.5 text-muted-foreground" />
                  {c.maxCloud}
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

            <div className="rounded-lg border border-border bg-secondary/30 p-2.5 text-xs space-y-1">
              <span className="font-mono text-[10px] uppercase text-muted-foreground flex items-center gap-1">
                <Compass className="h-3 w-3" />
                {c.aoiBox}
              </span>
              {bbox && metrics ? (
                <>
                  <p className="font-mono text-[11px] text-foreground">[{bbox.map((v) => v.toFixed(4)).join(", ")}]</p>
                  <p className={`font-mono text-[11px] font-bold ${metrics.isValid ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}`}>
                    {metrics.widthKm.toFixed(2)} km × {metrics.heightKm.toFixed(2)} km
                  </p>
                </>
              ) : (
                <p className="text-[11px] text-muted-foreground">{c.drawHint}</p>
              )}
            </div>

            <button
              type="button"
              onClick={handleRun}
              disabled={isRunning || !bbox || Boolean(metrics && !metrics.isValid)}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:from-teal-700 hover:to-cyan-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isRunning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{c.running}</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>{c.runBtn}</span>
                </>
              )}
            </button>
          </div>

          {/* Optical & SAR Dropdown Metadata Panes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-border bg-card overflow-hidden shadow-soft">
              <button
                type="button"
                onClick={() => setOpticalPaneOpen((o) => !o)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 bg-secondary/40 text-xs font-bold text-foreground"
              >
                <span className="flex items-center gap-1.5">
                  <Satellite className="h-3.5 w-3.5 text-cyan-500" />
                  {c.optTitle}
                </span>
                {opticalPaneOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {opticalPaneOpen && (
                <div className="p-3 text-[11px] font-mono space-y-1 text-muted-foreground">
                  {result ? (
                    <>
                      <p className="text-foreground font-bold truncate">{result.primary_image.stac_item_id || result.primary_image.filename}</p>
                      <p>Date: {result.primary_image.acquired_at ? result.primary_image.acquired_at.slice(0, 16).replace("T", " ") : "N/A"}</p>
                      <p>Cloud: {stats.optical_cloud_pct ?? result.primary_image.cloud_cover ?? "N/A"}%</p>
                      <p>Pair Gap: {stats.gap_days ?? "N/A"} days</p>
                    </>
                  ) : (
                    <p>{c.optEmpty}</p>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-card overflow-hidden shadow-soft">
              <button
                type="button"
                onClick={() => setSarPaneOpen((o) => !o)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 bg-secondary/40 text-xs font-bold text-foreground"
              >
                <span className="flex items-center gap-1.5">
                  <Radar className="h-3.5 w-3.5 text-amber-500" />
                  {c.sarTitle}
                </span>
                {sarPaneOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {sarPaneOpen && (
                <div className="p-3 text-[11px] font-mono space-y-1 text-muted-foreground">
                  {result && result.secondary_image ? (
                    <>
                      <p className="text-foreground font-bold truncate">{result.secondary_image.stac_item_id || result.secondary_image.filename}</p>
                      <p>Date: {result.secondary_image.acquired_at ? result.secondary_image.acquired_at.slice(0, 16).replace("T", " ") : "N/A"}</p>
                      <p>Cloud: Penetrates clouds (0% impact)</p>
                      <p>Pair Gap: {stats.gap_days ?? "N/A"} days</p>
                    </>
                  ) : (
                    <p>{c.sarEmpty}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <AoiMapPicker
            bbox={bbox}
            onBboxChange={setBbox}
            flyTarget={flyTarget}
            heightClassName="h-[460px]"
          />
        </div>
      </div>

      {/* Results: Swipe Slider + Insights Panel */}
      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Viewer (7 cols) */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card p-2 shadow-soft">
              <button
                type="button"
                onClick={() => setActiveView("swipe")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  activeView === "swipe"
                    ? "bg-[#071426] text-cyan-300 border border-cyan-500/30"
                    : "bg-secondary/50 text-muted-foreground hover:text-foreground"
                }`}
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>{c.swipeLabel}</span>
              </button>
              {result.visual_evidences.map((ev, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveView(`ev-${idx}`)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    activeView === `ev-${idx}`
                      ? "bg-[#071426] text-cyan-300 border border-cyan-500/30"
                      : "bg-secondary/50 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>{ev.title.split("(")[0].trim()}</span>
                </button>
              ))}
            </div>

            {activeView === "swipe" ? (
              <ComparisonSlider
                beforeUrl={opticalLayer?.image_url || result.primary_image.url}
                afterUrl={sarLayer?.image_url || result.secondary_image?.url || result.primary_image.url}
                beforeLabel="Optical (Sentinel-2)"
                afterLabel="SAR Lee dB (Sentinel-1)"
              />
            ) : (
              (() => {
                const idx = Number(activeView.replace("ev-", ""));
                const ev = result.visual_evidences[idx];
                if (!ev) return null;
                return (
                  <div className="rounded-xl border border-border bg-slate-950 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-200 px-1">
                      <span className="font-bold">{ev.title}</span>
                      {ev.metadata?.geotiff_url && (
                        <a
                          href={ev.metadata.geotiff_url}
                          download
                          className="text-cyan-400 hover:underline font-mono text-[11px]"
                        >
                          Download GeoTIFF
                        </a>
                      )}
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ev.image_url}
                      alt={ev.title}
                      className="w-full h-[410px] object-contain rounded-lg"
                    />
                    <p className="text-[11px] text-slate-400 px-1">{ev.description}</p>
                  </div>
                );
              })()
            )}
          </div>

          {/* Insights Panel (5 cols) */}
          <div className="lg:col-span-5 rounded-xl border border-border bg-card p-5 space-y-4 shadow-soft flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-foreground">Cross-Sensor Agreement Insights</h3>
                {confPct !== null && (
                  <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-mono font-bold text-cyan-700 dark:text-cyan-300">
                    Confidence: {confPct}%
                  </span>
                )}
              </div>

              <p className="text-xs text-foreground/90 leading-relaxed rounded-xl border border-border bg-secondary/30 p-3">
                {result.natural_language_answer}
              </p>

              {/* Hectare Metrics Grid */}
              <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <span className="text-[10px] text-muted-foreground block">CONFIRMED BY BOTH</span>
                  <span className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                    {stats.confirmed_both_ha ?? 0} ha
                  </span>
                </div>
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                  <span className="text-[10px] text-muted-foreground block">SAR UNDER CLOUD</span>
                  <span className="text-base font-bold text-amber-600 dark:text-amber-400">
                    {stats.sar_under_cloud_ha ?? 0} ha
                  </span>
                </div>
                <div className="rounded-xl border border-border bg-secondary/30 p-3">
                  <span className="text-[10px] text-muted-foreground block">OPTICAL-ONLY</span>
                  <span className="text-base font-bold text-foreground">
                    {stats.optical_only_ha ?? 0} ha
                  </span>
                </div>
                <div className="rounded-xl border border-border bg-secondary/30 p-3">
                  <span className="text-[10px] text-muted-foreground block">SAR-ONLY (CLEAR)</span>
                  <span className="text-base font-bold text-foreground">
                    {stats.sar_only_clear_ha ?? 0} ha
                  </span>
                </div>
              </div>

              {/* IoU & Kappa */}
              <div className="grid grid-cols-2 gap-2.5 text-[11px] font-mono">
                <div className="rounded-lg border border-border bg-secondary/20 p-2.5">
                  <span className="text-muted-foreground block">WATER AGREEMENT</span>
                  <span className="font-bold text-foreground">
                    IoU {stats.water_iou ?? 0} &bull; κ {stats.water_kappa ?? 0}
                  </span>
                </div>
                <div className="rounded-lg border border-border bg-secondary/20 p-2.5">
                  <span className="text-muted-foreground block">BUILT-UP AGREEMENT</span>
                  <span className="font-bold text-foreground">
                    IoU {stats.built_up_iou ?? 0} &bull; κ {stats.built_up_kappa ?? 0}
                  </span>
                </div>
              </div>

              {/* Expandable "How this is computed" Provenance */}
              <div className="rounded-xl border border-border bg-secondary/20 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowProvenance((s) => !s)}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary/40"
                >
                  <span className="flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5 text-cyan-500" />
                    How this is computed (Provenance)
                  </span>
                  {showProvenance ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
                {showProvenance && (
                  <pre className="p-3 text-[10px] font-mono text-muted-foreground overflow-x-auto border-t border-border max-h-48">
                    {JSON.stringify(provenance, null, 2)}
                  </pre>
                )}
              </div>
            </div>

            <a
              href={getReportDownloadUrl(result.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:from-teal-700 hover:to-cyan-700"
            >
              <FileDown className="h-4 w-4" />
              <span>Download Intelligence PDF Report</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
