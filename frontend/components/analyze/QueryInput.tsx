"use client";

import React from "react";
import { Send, Bot, Sparkles, SlidersHorizontal, Loader2 } from "lucide-react";
import { useLanguage, type Language } from "@/lib/i18n";

const QUERY_COPY: Record<Language, any> = {
  en: {
    heading: "Ask a Question About Your Satellite Data",
    placeholder: "Ask in natural language (e.g. 'What changed between these images?' or 'Identify vegetation changes and buildings')...",
    suggested: "Suggested:",
    queries: [
      "Analyze the land use changes in this area.",
      "Identify water bodies in the uploaded satellite image.",
      "Compare vegetation coverage between the two images.",
      "Detect urban expansion.",
      "Calculate the percentage of changed area.",
      "Analyze optical and SAR radar imagery together.",
    ],
  },
  hi: {
    heading: "अपने उपग्रह डेटा के बारे में प्रश्न पूछें",
    placeholder: "सरल भाषा में पूछें (जैसे 'इन छवियों में क्या बदला?' या 'वनस्पति और इमारतों की पहचान करें')...",
    suggested: "सुझाव:",
    queries: [
      "इस क्षेत्र में भूमि उपयोग परिवर्तनों का विश्लेषण करें।",
      "अपलोड की गई उपग्रह छवि में जल निकायों की पहचान करें।",
      "दोनों छवियों के बीच वनस्पति आवरण की तुलना करें।",
      "शहरी विस्तार का पता लगाएं।",
      "परिवर्तित क्षेत्र के प्रतिशत की गणना करें।",
      "ऑप्टिकल और एसएआर रडार छवियों का संयुक्त विश्लेषण करें।",
    ],
  },
  te: {
    heading: "మీ ఉపగ్రహ డేటా గురించి ప్రశ్న అడగండి",
    placeholder: "సాధారణ భాషలో అడగండి (ఉదా. 'ఈ చిత్రాల మధ్య ఏమి మారింది?' లేదా 'వృక్షసంపద మరియు భవనాలను గుర్తించండి')...",
    suggested: "సూచనలు:",
    queries: [
      "ఈ ప్రాంతంలో భూ-వినియోగ మార్పులను విశ్లేషించండి.",
      "అప్‌లోడ్ చేసిన ఉపగ్రహ చిత్రంలో నీటి వనరులను గుర్తించండి.",
      "రెండు చిత్రాల మధ్య వృక్షసంపద కవరేజీని పోల్చండి.",
      "పట్టణ విస్తరణను గుర్తించండి.",
      "మారిన ప్రాంతం శాతాన్ని లెక్కించండి.",
      "ఆప్టికల్ మరియు ఎస్ఏఆర్ రాడార్ చిత్రాలను కలిసి విశ్లేషించండి.",
    ],
  },
};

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
  const { t, language } = useLanguage();
  const c = QUERY_COPY[language];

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
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#071426] text-cyan-400">
            <Bot className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-semibold text-foreground">{c.heading}</span>
        </div>

        <div className="flex items-center space-x-1.5">
          <SlidersHorizontal className="h-3 w-3 text-muted-foreground" />
          <select
            value={taskOverride}
            onChange={(e) => setTaskOverride(e.target.value)}
            disabled={disabled || isLoading}
            className="rounded-lg bg-secondary border border-border px-2 py-1 text-[11px] font-mono font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="">{t("ws.router_auto")}</option>
            <option value="CHANGE_DETECTION">{t("ws.router_change")}</option>
            <option value="OPTICAL_SAR_ANALYSIS">{t("ws.router_optical_sar")}</option>
            <option value="CROSS_SENSOR">{t("ws.router_cross_sensor")}</option>
            <option value="SINGLE_IMAGE_ANALYSIS">{t("ws.router_single")}</option>
            <option value="OBJECT_LOCALIZATION">{t("ws.router_localization")}</option>
            <option value="VISUAL_QUESTION_ANSWERING">{t("ws.router_vqa")}</option>
          </select>
        </div>
      </div>

      <div className="relative">
        <textarea
          rows={3}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={c.placeholder}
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

      <div className="flex flex-wrap gap-1.5 pt-1">
        <span className="text-[10px] text-muted-foreground font-mono flex items-center mr-1">
          <Sparkles className="h-3 w-3 text-primary mr-1" />
          {c.suggested}
        </span>
        {c.queries.map((sq: string, idx: number) => (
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
