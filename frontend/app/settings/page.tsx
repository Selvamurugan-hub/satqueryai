"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  BellOff,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Globe,
  Key,
  Laptop,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
  Satellite,
  Server,
  Settings,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useTheme, Theme } from "@/lib/theme";
import { useLanguage, Language } from "@/lib/i18n";
import {
  clearAllAnalyses,
  createApiKey,
  fetchApiKeys,
  fetchAppSettings,
  fetchIntegrationsStatus,
  testCdseConnection,
  CdseStatusResponse,
  fetchSystemStatus,
  revokeApiKey,
  updateAppSettings,
} from "@/lib/api";
import {
  ApiKeyCreatedResponse,
  ApiKeyItem,
  AppSettings,
  IntegrationStatusItem,
  SystemStatus,
} from "@/types";

type TabKey = "profile" | "preferences" | "sources" | "notifications" | "integrations" | "api";

const DATA_SOURCE_OPTIONS = [
  {
    id: "sentinel-2-l2a",
    name: "Sentinel-2 L2A (Earth Search AWS)",
    desc: "10 m–20 m near-real-time optical/multispectral imagery with SCL cloud mask.",
  },
  {
    id: "sentinel-1-rtc",
    name: "Sentinel-1 RTC (Microsoft Planetary Computer)",
    desc: "All-weather C-band SAR backscatter (VV / VH) radiometrically terrain corrected.",
  },
  {
    id: "landsat-c2-l2",
    name: "USGS Landsat Collection 2 L2 (Planetary Computer)",
    desc: "30 m multispectral historical & near-real-time thermal/optical catalog.",
  },
  {
    id: "nasa-gibs",
    name: "NASA GIBS (WMTS)",
    desc: "Global Imagery Browse Services reference layers.",
  },
  {
    id: "copernicus-cdse",
    name: "ESA Copernicus Data Space (CDSE STAC)",
    desc: "European Space Agency catalog metadata endpoint.",
  },
];

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();

  const [activeTab, setActiveTab] = useState<TabKey>("profile");
  const [appSettings, setAppSettings] = useState<AppSettings>({
    display_name: "Earth Observation Specialist",
    language: "en",
    theme: "light",
    default_cloud_max: 30,
    default_aoi_km: 8,
    enabled_sources: ["sentinel-2-l2a", "sentinel-1-rtc"],
  });

  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatusItem[]>([]);
  const [isLoadingIntegrations, setIsLoadingIntegrations] = useState(false);
  const [cdseStatus, setCdseStatus] = useState<CdseStatusResponse | null>(null);
  const [isTestingCdse, setIsTestingCdse] = useState(false);

  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [newKeyLabel, setNewKeyLabel] = useState("");
  const [isCreatingKey, setIsCreatingKey] = useState(false);
  const [createdKeyModal, setCreatedKeyModal] = useState<ApiKeyCreatedResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [revokeConfirmId, setRevokeConfirmId] = useState<string | null>(null);

  const [showClearModal, setShowClearModal] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = async () => {
    fetchSystemStatus().then(setSystemStatus).catch(() => {});
    fetchAppSettings()
      .then((s) => {
        setAppSettings(s);
        if (s.theme === "light" || s.theme === "dark" || s.theme === "auto") {
          setTheme(s.theme);
        }
        if (s.language === "en" || s.language === "hi" || s.language === "te") {
          setLanguage(s.language);
        }
      })
      .catch(() => {});
    fetchApiKeys().then(setApiKeys).catch(() => {});
    loadIntegrations(false);
  };

  const handleTestCdse = async () => {
    setIsTestingCdse(true);
    try {
      const res = await testCdseConnection();
      setCdseStatus(res);
    } catch {
      setCdseStatus({ configured: false, ok: false, message: "Auth failed" });
    } finally {
      setIsTestingCdse(false);
    }
  };

  const loadIntegrations = async (refresh: boolean) => {
    setIsLoadingIntegrations(true);
    try {
      const items = await fetchIntegrationsStatus(refresh);
      setIntegrations(items);
    } catch (err: any) {
      showToast("error", err.message || "Could not check integration endpoints.");
    } finally {
      setIsLoadingIntegrations(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveSettings = async (patch: Partial<AppSettings>) => {
    setIsSaving(true);
    try {
      const next = await updateAppSettings(patch);
      setAppSettings(next);
      if (patch.theme) setTheme(patch.theme as Theme);
      if (patch.language) setLanguage(patch.language as Language);
      showToast("success", "Settings saved.");
    } catch (err: any) {
      showToast("error", err.message || "Failed to save settings.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleSource = (id: string) => {
    const exists = appSettings.enabled_sources.includes(id);
    const updated = exists
      ? appSettings.enabled_sources.filter((s) => s !== id)
      : [...appSettings.enabled_sources, id];
    setAppSettings((prev) => ({ ...prev, enabled_sources: updated }));
    handleSaveSettings({ enabled_sources: updated });
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyLabel.trim()) return;
    setIsCreatingKey(true);
    try {
      const created = await createApiKey(newKeyLabel.trim());
      setCreatedKeyModal(created);
      setCopiedKey(false);
      setNewKeyLabel("");
      const keys = await fetchApiKeys();
      setApiKeys(keys);
    } catch (err: any) {
      showToast("error", err.message || "Could not create API key.");
    } finally {
      setIsCreatingKey(false);
    }
  };

  const handleRevokeKey = async (id: string) => {
    try {
      await revokeApiKey(id);
      setRevokeConfirmId(null);
      setApiKeys(await fetchApiKeys());
      showToast("success", "API key revoked.");
    } catch (err: any) {
      showToast("error", err.message || "Failed to revoke API key.");
    }
  };

  const handleClearHistory = async () => {
    setIsClearing(true);
    try {
      await clearAllAnalyses();
      setShowClearModal(false);
      showToast("success", "Analysis history cleared.");
      fetchSystemStatus().then(setSystemStatus).catch(() => {});
    } catch (err: any) {
      showToast("error", err.message || "Failed to clear history.");
    } finally {
      setIsClearing(false);
    }
  };

  const TABS: Array<{ key: TabKey; label: string; icon: any }> = [
    { key: "profile", label: t("settings.tab.profile"), icon: User },
    { key: "preferences", label: t("settings.tab.preferences"), icon: Sliders },
    { key: "sources", label: t("settings.tab.sources"), icon: Database },
    { key: "notifications", label: t("settings.tab.notifications"), icon: BellOff },
    { key: "integrations", label: t("settings.tab.integrations"), icon: Satellite },
    { key: "api", label: t("settings.tab.api"), icon: Key },
  ];

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="border-b border-border pb-4">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2.5">
          <Settings className="h-6 w-6 text-cyan-600 dark:text-cyan-400" />
          <span>{t("settings.title")}</span>
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">{t("settings.subtitle")}</p>
      </div>

      {/* Inline Toast Banner */}
      {toast && (
        <div
          className={`flex items-center justify-between rounded-xl border p-3 text-xs font-semibold ${
            toast.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-500" />
            )}
            <span>{toast.text}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Horizontal Tab Bar */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5 shadow-soft">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                active
                  ? "bg-[#071426] text-cyan-300 border border-cyan-500/30 shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PROFILE */}
      {activeTab === "profile" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-soft">
            <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
              <User className="h-4 w-4 text-cyan-500" />
              Operator Profile &amp; Identity
            </h2>
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#071426] border border-cyan-400/30 text-cyan-300 font-bold text-lg flex-shrink-0">
                SQ
              </div>
              <div className="flex-1 max-w-md space-y-2">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  Display Name
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={appSettings.display_name}
                    onChange={(e) =>
                      setAppSettings((prev) => ({ ...prev, display_name: e.target.value }))
                    }
                    className="flex-1 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-foreground focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isSaving || !appSettings.display_name.trim()}
                    onClick={() => handleSaveSettings({ display_name: appSettings.display_name })}
                    className="rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Engine Telemetry */}
          <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-soft">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Server className="h-4 w-4 text-cyan-500" />
                Backend Telemetry
              </h2>
              <button
                type="button"
                onClick={() => fetchSystemStatus().then(setSystemStatus).catch(() => {})}
                className="flex items-center gap-1 text-xs text-cyan-600 dark:text-cyan-400 hover:underline"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Refresh</span>
              </button>
            </div>
            {systemStatus ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
                <div className="rounded-xl border border-border bg-secondary/30 p-3 space-y-1">
                  <span className="text-muted-foreground text-[10px]">VERSION</span>
                  <p className="font-bold text-foreground">v{systemStatus.version} ({systemStatus.status})</p>
                </div>
                <div className="rounded-xl border border-border bg-secondary/30 p-3 space-y-1">
                  <span className="text-muted-foreground text-[10px]">DATABASE RECORDS</span>
                  <p className="font-bold text-foreground">
                    {systemStatus.database_records.analyses} Analyses &bull; {systemStatus.database_records.images} Rasters
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Loading telemetry...</p>
            )}
          </div>

          {/* Clear History */}
          <div className="rounded-xl border border-rose-500/30 bg-card p-6 space-y-3 shadow-soft">
            <h2 className="text-sm font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2">
              <Trash2 className="h-4 w-4" />
              Clear Analysis History
            </h2>
            <p className="text-xs text-muted-foreground">
              Remove historical analysis logs from the local database. Uploaded and STAC-imported image assets remain intact.
            </p>
            <button
              type="button"
              onClick={() => setShowClearModal(true)}
              className="flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear Analysis History</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: PREFERENCES */}
      {activeTab === "preferences" && (
        <div className="rounded-xl border border-border bg-card p-6 space-y-6 shadow-soft">
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-foreground">{t("settings.theme")}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl">
              {[
                { key: "light" as Theme, label: "Light", sub: "Daylight lab", icon: Sun },
                { key: "dark" as Theme, label: "Dark", sub: "Earth Intelligence OS", icon: Moon },
                { key: "auto" as Theme, label: "Auto (System)", sub: "Follows OS setting", icon: Laptop },
              ].map((opt) => {
                const Icon = opt.icon;
                const selected = theme === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setTheme(opt.key);
                      setAppSettings((prev) => ({ ...prev, theme: opt.key }));
                      handleSaveSettings({ theme: opt.key });
                    }}
                    className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-all ${
                      selected
                        ? "border-cyan-500 bg-cyan-500/10 ring-2 ring-cyan-500/20"
                        : "border-border bg-secondary/30 hover:bg-secondary"
                    }`}
                  >
                    <Icon className="h-5 w-5 text-cyan-500" />
                    <div>
                      <p className="text-xs font-bold text-foreground">{opt.label}</p>
                      <p className="text-[10px] text-muted-foreground">{opt.sub}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-border">
            <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Globe className="h-4 w-4 text-cyan-500" />
              {t("settings.language")}
            </h2>
            <p className="text-xs text-muted-foreground">
              Translates navigation and Settings UI labels. Scientific analysis findings remain in English.
            </p>
            <div className="grid grid-cols-3 gap-3 max-w-md">
              {[
                { code: "en" as Language, label: "English" },
                { code: "hi" as Language, label: "हिन्दी" },
                { code: "te" as Language, label: "తెలుగు" },
              ].map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    setLanguage(lang.code);
                    setAppSettings((prev) => ({ ...prev, language: lang.code }));
                    handleSaveSettings({ language: lang.code });
                  }}
                  className={`rounded-xl border py-2.5 px-3 text-xs font-bold transition-all ${
                    language === lang.code
                      ? "border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"
                      : "border-border bg-secondary/30 text-foreground hover:bg-secondary"
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl pt-2 border-t border-border">
            <label className="flex items-center justify-between rounded-xl border border-border bg-secondary/20 px-3 py-2.5 text-xs font-semibold text-foreground cursor-pointer">
              <span>{t("settings.sound")}</span>
              <input
                type="checkbox"
                defaultChecked={typeof window !== "undefined" ? localStorage.getItem("satquery-sound") !== "false" : true}
                onChange={(e) => localStorage.setItem("satquery-sound", e.target.checked ? "true" : "false")}
                className="h-4 w-4 accent-cyan-600"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-border bg-secondary/20 px-3 py-2.5 text-xs font-semibold text-foreground cursor-pointer">
              <span>{t("settings.voice")}</span>
              <input
                type="checkbox"
                defaultChecked={typeof window !== "undefined" ? localStorage.getItem("satquery-voice-auto") === "true" : false}
                onChange={(e) => localStorage.setItem("satquery-voice-auto", e.target.checked ? "true" : "false")}
                className="h-4 w-4 accent-cyan-600"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl pt-2 border-t border-border">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Default Max Cloud Cover ({appSettings.default_cloud_max}%)
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={appSettings.default_cloud_max}
                onChange={(e) =>
                  setAppSettings((prev) => ({ ...prev, default_cloud_max: Number(e.target.value) }))
                }
                className="w-full accent-cyan-600"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Default AOI Side ({appSettings.default_aoi_km} km, max 15 km)
              </label>
              <input
                type="range"
                min={1}
                max={15}
                value={appSettings.default_aoi_km}
                onChange={(e) =>
                  setAppSettings((prev) => ({ ...prev, default_aoi_km: Number(e.target.value) }))
                }
                className="w-full accent-cyan-600"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={() =>
              handleSaveSettings({
                default_cloud_max: appSettings.default_cloud_max,
                default_aoi_km: appSettings.default_aoi_km,
              })
            }
            className="rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-2 text-xs font-bold text-white shadow-md hover:from-teal-700 hover:to-cyan-700 disabled:opacity-50"
          >
            {isSaving ? "Saving..." : t("settings.save")}
          </button>
        </div>
      )}

      {/* TAB 3: DATA SOURCES */}
      {activeTab === "sources" && (
        <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-soft">
          <div>
            <h2 className="text-sm font-bold text-foreground">Enabled Near-Real-Time Data Sources</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Toggle which near-real-time satellite collections are active for STAC search &amp; ingestion workflows.
            </p>
          </div>

          <div className="divide-y divide-border">
            {DATA_SOURCE_OPTIONS.map((src) => {
              const enabled = appSettings.enabled_sources.includes(src.id);
              return (
                <div key={src.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold text-foreground">{src.name}</p>
                    <p className="text-[11px] text-muted-foreground">{src.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleSource(src.id)}
                    className={`rounded-full px-3 py-1 text-[11px] font-mono font-bold border transition-all ${
                      enabled
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                        : "border-border bg-secondary text-muted-foreground"
                    }`}
                  >
                    {enabled ? "ENABLED" : "DISABLED"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: NOTIFICATIONS */}
      {activeTab === "notifications" && (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center space-y-3 shadow-soft">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
            <BellOff className="h-6 w-6" />
          </div>
          <h2 className="text-sm font-bold text-foreground">Arrives with Earth Watchdog</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Automated AOI monitoring alerts, change-threshold webhooks, and email digests are disabled in this build and will arrive with the Earth Watchdog module.
          </p>
          <span className="inline-block rounded-full border border-border bg-secondary px-3 py-1 text-[10px] font-mono text-muted-foreground uppercase">
            Module Disabled
          </span>
        </div>
      )}

      {/* TAB 5: INTEGRATIONS */}
      {activeTab === "integrations" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-foreground">Live Upstream Provider Health</h2>
              <p className="text-xs text-muted-foreground">
                Verified via 3 s live HTTP probes (60 s cache). Status is only green when the upstream check succeeds.
              </p>
            </div>
            <button
              type="button"
              disabled={isLoadingIntegrations}
              onClick={() => loadIntegrations(true)}
              className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-bold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingIntegrations ? "animate-spin" : ""}`} />
              <span>{t("settings.recheck")}</span>
            </button>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-soft">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-bold text-foreground">Copernicus</p>
              <p className="text-[11px] text-muted-foreground font-mono">
                Copernicus Data Space Ecosystem (OAuth2 / Sentinel-2 L2A Process API)
              </p>
              <p className="text-[10px] text-muted-foreground">
                Status:{" "}
                <span className="font-mono font-semibold text-foreground">
                  {cdseStatus ? cdseStatus.message : "Not checked"}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {cdseStatus && (
                <span
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-mono font-bold uppercase ${
                    cdseStatus.ok
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                      : cdseStatus.configured
                      ? "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                      : "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                  }`}
                >
                  {cdseStatus.ok ? "Connected" : cdseStatus.configured ? "Auth failed" : "Not configured"}
                </span>
              )}
              <button
                type="button"
                disabled={isTestingCdse}
                onClick={handleTestCdse}
                className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-bold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isTestingCdse ? "animate-spin" : ""}`} />
                <span>Test connection</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {integrations.map((item) => {
              const badgeClass =
                item.status === "ok"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                  : item.status === "degraded"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400";
              return (
                <div
                  key={item.name}
                  className="rounded-xl border border-border bg-card p-4 flex items-center justify-between gap-4 shadow-soft"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">{item.name}</p>
                    <p className="text-[11px] text-muted-foreground font-mono truncate">{item.provider}</p>
                    <p className="text-[10px] text-muted-foreground font-mono">
                      Latency: {item.latency_ms} ms &bull; Checked:{" "}
                      {new Date(item.checked_at).toLocaleTimeString()}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-mono font-bold uppercase flex-shrink-0 ${badgeClass}`}
                  >
                    {item.status === "ok" ? "Connected (OK)" : item.status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 6: API ACCESS */}
      {activeTab === "api" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-soft">
            <div>
              <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Key className="h-4 w-4 text-cyan-500" />
                Create API Key
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                Keys are stored as SHA-256 hashes. When <code className="font-mono">ENFORCE_API_KEY=true</code>, pass the key in the <code className="font-mono">X-API-Key</code> header.
              </p>
            </div>

            <form onSubmit={handleCreateKey} className="flex flex-col sm:flex-row gap-2 max-w-lg">
              <input
                type="text"
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                placeholder="Key label (e.g. ISRO Demo Client)"
                className="flex-1 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-foreground focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isCreatingKey || !newKeyLabel.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-2 text-xs font-bold text-white hover:from-teal-700 hover:to-cyan-700 disabled:opacity-50"
              >
                {isCreatingKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                <span>Generate Key</span>
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-border bg-card overflow-hidden shadow-soft">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-secondary/40 text-[10px] font-mono uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Label</th>
                  <th className="px-4 py-3">Prefix</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {apiKeys.length > 0 ? (
                  apiKeys.map((k) => (
                    <tr key={k.id}>
                      <td className="px-4 py-3 font-semibold text-foreground">{k.label}</td>
                      <td className="px-4 py-3 font-mono text-cyan-600 dark:text-cyan-400">{k.prefix}...</td>
                      <td className="px-4 py-3 font-mono text-muted-foreground">
                        {new Date(k.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-bold ${
                            k.revoked
                              ? "bg-rose-500/10 text-rose-500 border border-rose-500/30"
                              : "bg-emerald-500/10 text-emerald-500 border border-emerald-500/30"
                          }`}
                        >
                          {k.revoked ? "REVOKED" : "ACTIVE"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!k.revoked && (
                          <button
                            type="button"
                            onClick={() => setRevokeConfirmId(k.id)}
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      No API keys generated yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Copy-Once API Key Modal */}
      {createdKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-cyan-500/30 bg-card p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                Copy Your New API Key
              </h3>
              <button type="button" onClick={() => setCreatedKeyModal(null)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              This full key is displayed <strong>once</strong>. Store it securely now — you will only see its prefix (<code className="font-mono">{createdKeyModal.prefix}...</code>) later.
            </p>
            <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/50 p-3">
              <code className="flex-1 text-xs font-mono text-foreground break-all">{createdKeyModal.api_key}</code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(createdKeyModal.api_key);
                  setCopiedKey(true);
                }}
                className="rounded-md bg-cyan-600 px-2.5 py-1.5 text-[11px] font-bold text-white flex items-center gap-1"
              >
                {copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedKey ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setCreatedKeyModal(null)}
              className="w-full rounded-lg bg-secondary py-2 text-xs font-bold text-foreground hover:bg-secondary/80"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Revoke Confirmation Modal */}
      {revokeConfirmId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-foreground">Revoke API Key?</h3>
            <p className="text-xs text-muted-foreground">
              Any clients authenticating with this key will immediately receive HTTP 403 when enforcement is enabled.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevokeConfirmId(null)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleRevokeKey(revokeConfirmId)}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
              >
                Confirm Revoke
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear History Confirmation Modal */}
      {showClearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-foreground">Clear All Analysis History?</h3>
            <p className="text-xs text-muted-foreground">
              This deletes all saved analysis records from SQLite. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearModal(false)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isClearing}
                onClick={handleClearHistory}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {isClearing ? "Clearing..." : "Clear History"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
