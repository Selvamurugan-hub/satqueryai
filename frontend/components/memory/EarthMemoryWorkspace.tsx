"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Compass,
  FileDown,
  History,
  Info,
  Layers,
  Loader2,
  MapPin,
  Pause,
  Play,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { IndianCity, MemoryFrame, MemoryTimeline } from "@/types";
import {
  createMemoryTimeline,
  fetchIndianCities,
  getMemoryTimeline,
  getMemoryTimelineCsvUrl,
  listMemoryTimelines,
} from "@/lib/api";
import { AoiBBox, AoiMapPicker, measureAoiBbox } from "@/components/stac/AoiMapPicker";
import { ComparisonSlider } from "@/components/analyze/ComparisonSlider";
import { useLanguage, type Language } from "@/lib/i18n";

const EM_COPY: Record<Language, any> = {
  en: {
    builderTitle: "Multi-Year Timeline Builder",
    sampleBtn: "Chennai (~8×8 km)",
    note: "Builds median composites from near-real-time Sentinel-2 archive (every 2 years from 2018) with SCL cloud masking.",
    searchLabel: "Indian City Search (Offline Bundled Index) or Draw Map AOI",
    searchPlaceholder: "Search city (e.g. Chennai, Bengaluru, Coimbatore)...",
    seasonStart: "Season Start",
    seasonEnd: "Season End",
  },
  hi: {
    builderTitle: "बहु-वर्षीय समयरेखा निर्माता",
    sampleBtn: "चेन्नई (~8×8 कि.मी.)",
    note: "बादल मास्किंग के साथ सेंटिनल-2 संग्रह (2018 से हर 2 वर्ष) से मध्यमान छवियाँ तैयार करता है।",
    searchLabel: "भारतीय शहर खोजें या मानचित्र पर क्षेत्र बनाएँ",
    searchPlaceholder: "शहर खोजें (जैसे चेन्नई, बेंगलुरु, कोयंबटूर)...",
    seasonStart: "मौसम प्रारंभ",
    seasonEnd: "मौसम समाप्ति",
  },
  te: {
    builderTitle: "బహుళ-సంవత్సరాల కాలక్రమ నిర్మాణం",
    sampleBtn: "చెన్నై (~8×8 కి.మీ.)",
    note: "మేఘ మాస్కింగ్‌తో సెంటినెల్-2 ఆర్కైవ్ (2018 నుండి ప్రతి 2 సంవత్సరాలకు) నుండి మధ్యస్థ చిత్రాలను రూపొందిస్తుంది.",
    searchLabel: "భారతీయ నగరాన్ని వెతకండి లేదా మ్యాప్‌లో ప్రాంతం గీయండి",
    searchPlaceholder: "నగరాన్ని వెతకండి (ఉదా. చెన్నై, బెంగళూరు, కోయంబత్తూర్)...",
    seasonStart: "సీజన్ ప్రారంభం",
    seasonEnd: "సీజన్ ముగింపు",
  },
};

const MONTHS = [
  { v: 1, label: "Jan" },
  { v: 2, label: "Feb" },
  { v: 3, label: "Mar" },
  { v: 4, label: "Apr" },
  { v: 5, label: "May" },
  { v: 6, label: "Jun" },
  { v: 7, label: "Jul" },
  { v: 8, label: "Aug" },
  { v: 9, label: "Sep" },
  { v: 10, label: "Oct" },
  { v: 11, label: "Nov" },
  { v: 12, label: "Dec" },
];

function cityToDefault8kmBbox(lat: number, lon: number): AoiBBox {
  const dLat = 0.036; // ~8 km N-S
  const dLon = 0.036 / Math.max(0.5, Math.cos((lat * Math.PI) / 180)); // ~8 km E-W
  return [
    Number((lon - dLon).toFixed(4)),
    Number((lat - dLat).toFixed(4)),
    Number((lon + dLon).toFixed(4)),
    Number((lat + dLat).toFixed(4)),
  ];
}

export function EarthMemoryWorkspace() {
  const { language } = useLanguage();
  const c = EM_COPY[language];
  const [cities, setCities] = useState<IndianCity[]>([]);
  const [cityQuery, setCityQuery] = useState<string>("");
  const [selectedName, setSelectedName] = useState<string>("Chennai");
  const [bbox, setBbox] = useState<AoiBBox | null>(null);
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lon: number; zoom: number; nonce: number } | null>(null);

  const [seasonStart, setSeasonStart] = useState<number>(2);
  const [seasonEnd, setSeasonEnd] = useState<number>(4);

  const [timelines, setTimelines] = useState<MemoryTimeline[]>([]);
  const [activeTimeline, setActiveTimeline] = useState<MemoryTimeline | null>(null);
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [leftYear, setLeftYear] = useState<number | null>(null);
  const [rightYear, setRightYear] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"compare" | "timelapse" | "transition">("compare");
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playIndex, setPlayIndex] = useState<number>(0);
  const [showProvenance, setShowProvenance] = useState<boolean>(false);

  const metrics = useMemo(() => (bbox ? measureAoiBbox(bbox) : null), [bbox]);

  useEffect(() => {
    fetchIndianCities().then(setCities).catch(() => {});
    listMemoryTimelines().then(setTimelines).catch(() => {});
  }, []);

  const filteredCities = useMemo(() => {
    const q = cityQuery.trim().toLowerCase();
    if (!q) return cities.slice(0, 8);
    return cities
      .filter((c) => c.name.toLowerCase().includes(q) || c.state.toLowerCase().includes(q))
      .slice(0, 10);
  }, [cities, cityQuery]);

  // Poll timeline while processing
  useEffect(() => {
    if (!activeTimeline || activeTimeline.status !== "processing") return;
    const timer = setInterval(() => {
      getMemoryTimeline(activeTimeline.id)
        .then((updated) => {
          setActiveTimeline(updated);
          if (updated.status !== "processing") {
            listMemoryTimelines().then(setTimelines).catch(() => {});
          }
        })
        .catch(() => {});
    }, 2500);
    return () => clearInterval(timer);
  }, [activeTimeline]);

  const readyFrames = useMemo(
    () => (activeTimeline?.frames || []).filter((f) => f.status === "ready" && f.preview_url),
    [activeTimeline]
  );

  // Auto-pick first and last ready frames when readyFrames update
  useEffect(() => {
    if (readyFrames.length >= 2) {
      setLeftYear((prev) => (prev && readyFrames.some((f) => f.year === prev) ? prev : readyFrames[0].year));
      setRightYear((prev) =>
        prev && readyFrames.some((f) => f.year === prev) ? prev : readyFrames[readyFrames.length - 1].year
      );
    } else if (readyFrames.length === 1) {
      setLeftYear(readyFrames[0].year);
      setRightYear(readyFrames[0].year);
    }
  }, [readyFrames]);

  // Timelapse play timer
  useEffect(() => {
    if (!isPlaying || readyFrames.length === 0) return;
    const id = setInterval(() => {
      setPlayIndex((idx) => (idx + 1) % readyFrames.length);
    }, 1400);
    return () => clearInterval(id);
  }, [isPlaying, readyFrames.length]);

  const selectCity = (city: IndianCity) => {
    const box = cityToDefault8kmBbox(city.lat, city.lon);
    setBbox(box);
    setSelectedName(city.name);
    setCityQuery(city.name);
    setFlyTarget({ lat: city.lat, lon: city.lon, zoom: 12, nonce: Date.now() });
    setErrorMessage(null);
  };

  const handleBuildTimeline = async () => {
    if (!bbox) {
      setErrorMessage("Search a city or draw an AOI rectangle on the map first.");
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
    if (seasonStart > seasonEnd) {
      setErrorMessage("Season start month must be on or before end month.");
      return;
    }

    setErrorMessage(null);
    setIsCreating(true);
    try {
      const tl = await createMemoryTimeline({
        name: selectedName.trim() || "India AOI",
        bbox,
        season_start_month: seasonStart,
        season_end_month: seasonEnd,
      });
      setActiveTimeline(tl);
      setLeftYear(null);
      setRightYear(null);
      setViewMode("compare");
      listMemoryTimelines().then(setTimelines).catch(() => {});
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to build timeline.");
    } finally {
      setIsCreating(false);
    }
  };

  const chartData = useMemo(() => {
    if (!activeTimeline) return [];
    return activeTimeline.frames
      .filter((f) => f.status === "ready")
      .map((f) => ({
        year: String(f.year),
        "Green Cover %": f.metrics?.green_cover_pct ?? 0,
        "Built-up Proxy %": f.metrics?.built_up_pct ?? 0,
        "Water %": f.metrics?.water_pct ?? 0,
      }));
  }, [activeTimeline]);

  const leftFrame = readyFrames.find((f) => f.year === leftYear) || readyFrames[0];
  const rightFrame = readyFrames.find((f) => f.year === rightYear) || readyFrames[readyFrames.length - 1];
  const playFrame = readyFrames[playIndex] || readyFrames[0];
  const keyChanges: string[] = activeTimeline?.summary?.key_changes || [];
  const transitionUrl: string | undefined = activeTimeline?.summary?.transition_overlay_url;

  return (
    <div className="space-y-6">
      {errorMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Top Row: City Search + Controls + Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-border bg-card p-4 space-y-4 shadow-soft">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-cyan-500" />
                <h2 className="text-sm font-bold text-foreground">{c.builderTitle}</h2>
              </div>
              <button
                type="button"
                onClick={() => selectCity({ name: "Chennai", state: "Tamil Nadu", lat: 13.0827, lon: 80.2707 })}
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20"
              >
                <MapPin className="h-3 w-3" />
                <span>{c.sampleBtn}</span>
              </button>
            </div>

            <p className="text-[11px] text-muted-foreground rounded-lg border border-border bg-secondary/30 px-3 py-2">
              {c.note}
            </p>

            {/* Bundled Indian City Search */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-foreground block">
                {c.searchLabel}
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  type="text"
                  value={cityQuery}
                  onChange={(e) => {
                    setCityQuery(e.target.value);
                    setSelectedName(e.target.value || "Custom AOI");
                  }}
                  placeholder={c.searchPlaceholder}
                  className="w-full rounded-lg border border-border bg-secondary/40 pl-9 pr-3 py-2 text-xs text-foreground focus:border-cyan-500 focus:outline-none"
                />
              </div>
              {cityQuery.trim() && filteredCities.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {filteredCities.map((city) => (
                    <button
                      key={`${city.name}-${city.state}`}
                      type="button"
                      onClick={() => selectCity(city)}
                      className="rounded-md border border-border bg-secondary/40 px-2 py-1 text-[10px] font-medium text-foreground hover:border-cyan-500/50 hover:bg-cyan-500/10"
                    >
                      {city.name}, {city.state}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Season Window */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-muted-foreground" />
                  {c.seasonStart}
                </label>
                <select
                  value={seasonStart}
                  onChange={(e) => setSeasonStart(Number(e.target.value))}
                  className="w-full rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5 text-xs text-foreground focus:border-cyan-500 focus:outline-none"
                >
                  {MONTHS.map((m) => (
                    <option key={m.v} value={m.v}>{m.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">{c.seasonEnd}</label>
                <select
                  value={seasonEnd}
                  onChange={(e) => setSeasonEnd(Number(e.target.value))}
                  className="w-full rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5 text-xs text-foreground focus:border-cyan-500 focus:outline-none"
                >
                  {MONTHS.map((m) => (
                    <option key={m.v} value={m.v}>{m.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* AOI Box Readout */}
            <div className="rounded-lg border border-border bg-secondary/30 p-2.5 text-xs space-y-1">
              <span className="font-mono text-[10px] uppercase text-muted-foreground flex items-center gap-1">
                <Compass className="h-3 w-3" />
                AOI Box (Use Map AOI or City)
              </span>
              {bbox && metrics ? (
                <>
                  <p className="font-mono text-[11px] text-foreground">[{bbox.map((v) => v.toFixed(4)).join(", ")}]</p>
                  <p className={`font-mono text-[11px] font-bold ${metrics.isValid ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}`}>
                    {metrics.widthKm.toFixed(2)} km × {metrics.heightKm.toFixed(2)} km
                  </p>
                </>
              ) : (
                <p className="text-[11px] text-muted-foreground">Pick a city above or draw a rectangle on the map.</p>
              )}
            </div>

            <button
              type="button"
              onClick={handleBuildTimeline}
              disabled={isCreating || !bbox || Boolean(metrics && !metrics.isValid)}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:from-teal-700 hover:to-cyan-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isCreating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Starting Multi-Year Composite...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Build Earth Memory Timeline</span>
                </>
              )}
            </button>

            {/* Saved Timelines ("View Timeline") */}
            {timelines.length > 0 && (
              <div className="pt-2 border-t border-border space-y-1.5">
                <span className="text-[10px] font-mono uppercase text-muted-foreground block">
                  Saved Timelines
                </span>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {timelines.map((tl) => (
                    <div
                      key={tl.id}
                      className="flex items-center justify-between rounded-lg border border-border bg-secondary/20 px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground truncate">{tl.name}</p>
                        <p className="text-[10px] font-mono text-muted-foreground">
                          {tl.years.join("–")} &bull; {tl.status}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTimeline(tl)}
                        className="rounded-md bg-[#071426] text-cyan-300 border border-cyan-500/30 px-2.5 py-1 text-[10px] font-bold flex-shrink-0"
                      >
                        View Timeline
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7">
          <AoiMapPicker
            bbox={bbox}
            onBboxChange={(b) => {
              setBbox(b);
              if (b && !cityQuery.trim()) setSelectedName("Custom Map AOI");
            }}
            flyTarget={flyTarget}
            heightClassName="h-[480px]"
          />
        </div>
      </div>

      {/* Active Timeline View */}
      {activeTimeline && (
        <div className="space-y-6">
          {/* Status & Year Thumbnail Strip */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span>{activeTimeline.name} ({activeTimeline.years[0]}–{activeTimeline.years[activeTimeline.years.length - 1]})</span>
                  {activeTimeline.status === "processing" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-0.5 text-[10px] font-mono text-cyan-500">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Compositing years...
                    </span>
                  )}
                </h3>
                <p className="text-[11px] text-muted-foreground font-mono">
                  Season months {activeTimeline.season_start_month}–{activeTimeline.season_end_month} &bull; Status: {activeTimeline.status}
                </p>
              </div>

              <a
                href={getMemoryTimelineCsvUrl(activeTimeline.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-bold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </a>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              {activeTimeline.frames.map((frame: MemoryFrame) => {
                const isLeft = leftYear === frame.year;
                const isRight = rightYear === frame.year;
                return (
                  <div
                    key={frame.id}
                    className={`rounded-xl border p-2 space-y-1.5 transition-all ${
                      isLeft || isRight
                        ? "border-cyan-500 bg-cyan-500/10"
                        : "border-border bg-secondary/20"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="font-bold text-foreground">{frame.year}</span>
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${
                          frame.status === "ready"
                            ? "bg-emerald-500/15 text-emerald-500"
                            : frame.status === "no_data"
                            ? "bg-amber-500/15 text-amber-500"
                            : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {frame.status}
                      </span>
                    </div>

                    {frame.preview_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={frame.preview_url}
                        alt={`${frame.year} composite`}
                        className="h-24 w-full rounded-lg object-cover bg-slate-950"
                      />
                    ) : (
                      <div className="h-24 w-full rounded-lg bg-slate-950/60 border border-border flex items-center justify-center p-2 text-center text-[10px] text-muted-foreground">
                        {frame.status === "no_data"
                          ? frame.provenance?.reason || "No usable data"
                          : frame.status === "processing"
                          ? "Compositing..."
                          : "Queued"}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                      <span>{frame.n_scenes} scenes</span>
                      <span>{frame.valid_pct}% valid</span>
                    </div>

                    {frame.status === "ready" && (
                      <div className="flex gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setLeftYear(frame.year);
                            setViewMode("compare");
                          }}
                          className={`flex-1 rounded py-0.5 text-[10px] font-bold ${
                            isLeft ? "bg-cyan-600 text-white" : "bg-secondary text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Before
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRightYear(frame.year);
                            setViewMode("compare");
                          }}
                          className={`flex-1 rounded py-0.5 text-[10px] font-bold ${
                            isRight ? "bg-emerald-600 text-white" : "bg-secondary text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          After
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Main Viewer + Key Changes & Trend Chart */}
          {readyFrames.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Viewer (7 cols) */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-2 shadow-soft">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setViewMode("compare");
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        viewMode === "compare"
                          ? "bg-[#071426] text-cyan-300 border border-cyan-500/30"
                          : "bg-secondary/50 text-muted-foreground"
                      }`}
                    >
                      Year Swipe ({leftFrame?.year} vs {rightFrame?.year})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode("timelapse");
                        setIsPlaying((p) => !p);
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        viewMode === "timelapse"
                          ? "bg-[#071426] text-cyan-300 border border-cyan-500/30"
                          : "bg-secondary/50 text-muted-foreground"
                      }`}
                    >
                      {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span>{isPlaying ? "Pause Timelapse" : "Play Timelapse"}</span>
                    </button>
                    {transitionUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setViewMode("transition");
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          viewMode === "transition"
                            ? "bg-[#071426] text-cyan-300 border border-cyan-500/30"
                            : "bg-secondary/50 text-muted-foreground"
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        <span>Transition Map</span>
                      </button>
                    )}
                  </div>
                </div>

                {viewMode === "compare" && leftFrame?.preview_url && rightFrame?.preview_url && (
                  <ComparisonSlider
                    beforeUrl={leftFrame.preview_url}
                    afterUrl={rightFrame.preview_url}
                    beforeLabel={`${leftFrame.year} (${leftFrame.n_scenes} scenes)`}
                    afterLabel={`${rightFrame.year} (${rightFrame.n_scenes} scenes)`}
                  />
                )}

                {viewMode === "timelapse" && playFrame?.preview_url && (
                  <div className="rounded-xl border border-border bg-slate-950 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono text-cyan-300 px-1">
                      <span>Year: {playFrame.year}</span>
                      <span>
                        Green {playFrame.metrics?.green_cover_pct}% &bull; Built-up Proxy {playFrame.metrics?.built_up_pct}% &bull; Water {playFrame.metrics?.water_pct}%
                      </span>
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={playFrame.preview_url}
                      alt={`Timelapse ${playFrame.year}`}
                      className="w-full h-[420px] object-contain rounded-lg"
                    />
                  </div>
                )}

                {viewMode === "transition" && transitionUrl && (
                  <div className="rounded-xl border border-border bg-slate-950 p-3 space-y-2">
                    <p className="text-xs text-slate-300 px-1">
                      Transition Overlay ({activeTimeline.summary?.first_year} → {activeTimeline.summary?.last_year}): Red = vegetation loss, Amber = built-up proxy gain, Blue = water change.
                    </p>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={transitionUrl}
                      alt="First vs Last Transition Overlay"
                      className="w-full h-[420px] object-contain rounded-lg"
                    />
                  </div>
                )}
              </div>

              {/* Right: Key Changes + Recharts Trend + Provenance (5 cols) */}
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-soft">
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-cyan-500" />
                    Key Changes (Noise Floor: ±2 pp)
                  </h3>
                  {keyChanges.length > 0 ? (
                    <ul className="space-y-2 text-xs text-foreground/90">
                      {keyChanges.map((line, i) => (
                        <li key={i} className="rounded-lg border border-border bg-secondary/30 p-2.5 leading-relaxed">
                          {line}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">Waiting for at least 2 valid frames to compute deltas...</p>
                  )}
                </div>

                {chartData.length > 0 && (
                  <div className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-soft">
                    <h3 className="text-sm font-bold text-foreground">Multi-Year Land Cover Trends</h3>
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                          <XAxis dataKey="year" stroke="#94a3b8" fontSize={11} />
                          <YAxis stroke="#94a3b8" fontSize={11} unit="%" />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "var(--card)",
                              borderColor: "var(--border)",
                              borderRadius: "10px",
                              fontSize: "11px",
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: "11px" }} />
                          <Line type="monotone" dataKey="Green Cover %" stroke="#10b981" strokeWidth={2} dot={{ r: 4 }} />
                          <Line type="monotone" dataKey="Built-up Proxy %" stroke="#f59e0b" strokeWidth={2} dot={{ r: 4 }} />
                          <Line type="monotone" dataKey="Water %" stroke="#06b6d4" strokeWidth={2} dot={{ r: 4 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Provenance Drawer */}
                <div className="rounded-xl border border-border bg-card overflow-hidden shadow-soft">
                  <button
                    type="button"
                    onClick={() => setShowProvenance((s) => !s)}
                    className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-secondary/40"
                  >
                    <span className="flex items-center gap-1.5">
                      <Info className="h-3.5 w-3.5 text-cyan-500" />
                      Per-Year Composite Provenance
                    </span>
                    {showProvenance ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                  {showProvenance && (
                    <pre className="p-3 text-[10px] font-mono text-muted-foreground overflow-x-auto border-t border-border max-h-56">
                      {JSON.stringify(
                        activeTimeline.frames.map((f) => ({
                          year: f.year,
                          status: f.status,
                          n_scenes: f.n_scenes,
                          valid_pct: f.valid_pct,
                          provenance: f.provenance,
                        })),
                        null,
                        2
                      )}
                    </pre>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
