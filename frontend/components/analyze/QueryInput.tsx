"use client";

import React from "react";
import { Send, Bot, Sparkles, SlidersHorizontal, Loader2 } from "lucide-react";
import { useLanguage } from "@/lib/i18n";

const SUGGESTED_QUERIES = [
  "Analyze the land use changes in this area.",
  "Identify water bodies in the uploaded satellite image.",
  "Compare vegetation coverage between the two images.",
  "Detect urban expansion.",
  "Calculate the percentage of changed area.",
  "Analyze optical and SAR radar imagery together.",
];

interface QueryInputProps {
  query: string;
  setQuery: (q: string) => void;
  taskOverride: string;
  setTaskOverride: (t: string) => void;
  onExecute: () => void;
  isLoading: boolean;
  disabled: boolean;
}

export function QueryInput({
  query,
  setQuery,
  taskOverride,
  setTaskOverride,
  onExecute,
  isLoading,
  disabled,
}: QueryInputProps) {
  const { t } = useLanguage();
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && !isLoading && query.trim()) {
        onExecute();
      }
    }
  };

  return (
    <div className="flex flex-col space-y-3 rounded-xl border border-border bg-card p-4 shadow-soft">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#071426] text-cyan-400">
            <Bot className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-semibold text-foreground">Ask a Question About Your Satellite Data</span>
        </div>

        {/* Task Override Selector */}
        <div className="flex items-center space-x-1.5">
          <SlidersHorizontal className="h-3 w-3 text-muted-foreground" />
          <select
            value={taskOverride}
            onChange={(e) => setTaskOverride(e.target.value)}
            disabled={disabled || isLoading}
            className="rounded-lg bg-secondary border border-border px-2 py-1 text-[11px] font-mono font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="">Autonomous Router</option>
            <option value="CHANGE_DETECTION">Change Detection</option>
            <option value="OPTICAL_SAR_ANALYSIS">Optical + SAR</option>
            <option value="CROSS_SENSOR">Cross-Sensor (GeoTIFF)</option>
            <option value="SINGLE_IMAGE_ANALYSIS">Single Raster</option>
            <option value="OBJECT_LOCALIZATION">Localization</option>
            <option value="VISUAL_QUESTION_ANSWERING">VQA</option>
          </select>
        </div>
      </div>

      {/* Query Text Area */}
      <div className="relative">
        <textarea
          rows={3}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask in natural language (e.g. 'What changed between these images?' or 'Identify vegetation changes and buildings')..."
          disabled={disabled || isLoading}
          className="w-full resize-none rounded-lg border border-border bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-50 transition-all font-sans"
        />

        <button
          onClick={onExecute}
          disabled={disabled || isLoading || !query.trim()}
          className="absolute bottom-2.5 right-2.5 flex items-center space-x-1.5 rounded-lg bg-[#071426] dark:bg-cyan-400 px-3.5 py-1.5 text-xs font-semibold text-white dark:text-[#071426] shadow-sm transition-all hover:bg-[#0d213d] dark:hover:bg-cyan-300 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{t("studio.analyzing")}</span>
            </>
          ) : (
            <>
              <span>{t("studio.execute")}</span>
              <Send className="h-3 w-3" />
            </>
          )}
        </button>
      </div>

      {/* Example Prompt Chips */}
      <div className="flex flex-wrap gap-1.5 pt-1">
        <span className="text-[10px] text-muted-foreground font-mono flex items-center mr-1">
          <Sparkles className="h-3 w-3 text-primary mr-1" />
          Suggested:
        </span>
        {SUGGESTED_QUERIES.map((sq, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => setQuery(sq)}
            disabled={disabled || isLoading}
            className="rounded-md border border-border bg-secondary/50 px-2.5 py-1 text-[10px] font-medium text-foreground/80 hover:border-primary/50 hover:text-primary hover:bg-primary/5 transition-all"
          >
            {sq}
          </button>
        ))}
      </div>
    </div>
  );
}
