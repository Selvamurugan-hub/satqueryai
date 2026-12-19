"use client";

import React, { useEffect, useState } from "react";
import { Sparkles, Building2, Trees, Ship, Flame, AlertTriangle, UploadCloud, ArrowRight, Loader2 } from "lucide-react";
import { SamplePreset, LoadSampleResponse } from "@/types";
import { fetchSamplePresets, loadSamplePreset } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";

const PRESET_CONFIG: Record<string, { icon: any; color: string; bg: string }> = {
  urban_expansion: { icon: Building2, color: "text-amber-500", bg: "bg-amber-500/10 border-amber-500/20" },
  agriculture_canopy: { icon: Trees, color: "text-emerald-500", bg: "bg-emerald-500/10 border-emerald-500/20" },
  coastal_harbor_sar: { icon: Ship, color: "text-cyan-500", bg: "bg-cyan-500/10 border-cyan-500/20" },
  deforestation: { icon: Flame, color: "text-rose-500", bg: "bg-rose-500/10 border-rose-500/20" },
  disaster_flood: { icon: AlertTriangle, color: "text-blue-500", bg: "bg-blue-500/10 border-blue-500/20" },
  custom: { icon: UploadCloud, color: "text-purple-500", bg: "bg-purple-500/10 border-purple-500/20" },
};

interface SamplePresetsProps {
  onSampleLoaded: (sample: LoadSampleResponse) => void;
  disabled?: boolean;
}

export function SamplePresets({ onSampleLoaded, disabled }: SamplePresetsProps) {
  const { t } = useLanguage();
  const [presets, setPresets] = useState<SamplePreset[]>([]);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);

  useEffect(() => {
    fetchSamplePresets()
      .then(setPresets)
      .catch((err) => console.error("Could not fetch samples:", err));
  }, []);

  const handleSelect = async (key: string) => {
    if (disabled || loadingKey) return;
    setLoadingKey(key);
    try {
      const data = await loadSamplePreset(key);
      onSampleLoaded(data);
    } catch (err) {
      console.error("Failed to load sample:", err);
    } finally {
      setLoadingKey(null);
    }
  };

  if (presets.length === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-soft">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-1.5">
          <Sparkles className="h-4 w-4 text-primary" />
          <span className="text-xs font-semibold text-foreground">{t("presets.title")}</span>
        </div>
        <span className="text-[10px] font-mono text-muted-foreground">{t("presets.click_to_load")}</span>
      </div>

      <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr))]">
        {presets.map((preset) => {
          const config = PRESET_CONFIG[preset.key] || {
            icon: Sparkles,
            color: "text-primary",
            bg: "bg-primary/10 border-primary/20",
          };
          const Icon = config.icon;
          const isLoading = loadingKey === preset.key;
          const fullTooltip = preset.description
            ? `${preset.title} — ${preset.description}`
            : preset.title;

          return (
            <button
              key={preset.key}
              type="button"
              title={fullTooltip}
              onClick={() => handleSelect(preset.key)}
              disabled={disabled || Boolean(loadingKey)}
              className="flex min-h-[44px] w-full flex-col justify-between text-left rounded-lg border border-border bg-background/60 p-3 text-xs transition-all hover:border-primary/50 hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group disabled:opacity-50"
            >
              <div className="flex items-start gap-2.5 w-full">
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg border flex-shrink-0 mt-0.5 ${config.bg}`}>
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  ) : (
                    <Icon className={`h-4 w-4 ${config.color}`} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-foreground text-xs leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                    {preset.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground leading-snug line-clamp-2">
                    {preset.badge || preset.description}
                  </p>
                </div>
              </div>

              <div className="mt-2 flex w-full items-center justify-end gap-1 text-[10px] font-mono text-muted-foreground group-hover:text-primary">
                <span>Load</span>
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
