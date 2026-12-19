"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, FileText, Loader2, RotateCcw, Target, Volume2 } from "lucide-react";
import { WorkspaceMessage } from "./types";
import { formatTaskName } from "@/lib/utils";
import { getReportDownloadUrl } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import { ALERT_STYLE, playAlertTone, speakText, type AlertSeverity } from "@/lib/alerts";

interface ChatThreadProps {
  messages: WorkspaceMessage[];
  isLoading: boolean;
  onShowRegions: () => void;
  onRetry: (query: string) => void;
  onSuggestionSelect: (text: string) => void;
  suggestions: string[];
}

function buildToolTrace(msg: WorkspaceMessage): string {
  const analysis = msg.analysis;
  if (!analysis) return "Analysis complete";
  const taskLabel = formatTaskName(analysis.task_type).split(" ")[0];
  const tool = analysis.execution_summary?.tools_invoked?.[0] || "NDVI";
  const secs = analysis.execution_summary?.execution_time_seconds ?? 0;
  return `${taskLabel} · ${tool} · ${secs.toFixed(1)}s`;
}

export function ChatThread({
  messages,
  isLoading,
  onShowRegions,
  onRetry,
  onSuggestionSelect,
  suggestions,
}: ChatThreadProps) {
  const { t, language } = useLanguage();
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length === 0 && !isLoading) return;
    const el = containerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, isLoading]);

  return (
    <div
      ref={containerRef}
      aria-live="polite"
      className="flex-1 min-h-[210px] max-h-[340px] overflow-y-auto pr-1 space-y-2.5"
    >
      {messages.length === 0 && !isLoading && (
        <div className="space-y-2.5 py-2">
          <div className="rounded-xl border border-border bg-background p-3 text-[13px] font-normal text-foreground leading-relaxed">
            {t("ws.empty_chat")}
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {suggestions.slice(0, 3).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => onSuggestionSelect(item)}
                className="flex-shrink-0 rounded-lg border border-border bg-background px-2.5 py-1 text-[12px] font-normal text-foreground hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors motion-reduce:transition-none"
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      )}

      {messages.map((msg) => {
        if (msg.role === "user") {
          return (
            <div key={msg.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-xl bg-primary/10 px-3 py-2 text-[13px] font-normal text-primary leading-relaxed">
                {msg.content}
              </div>
            </div>
          );
        }

        if (msg.error) {
          return (
            <div key={msg.id} className="space-y-1.5">
              <div className="rounded-xl border border-border bg-background p-3 text-[13px] font-normal text-foreground">
                <p>{msg.content}</p>
                {msg.retryQuery && (
                  <button
                    type="button"
                    onClick={() => onRetry(msg.retryQuery!)}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[12px] font-medium text-foreground hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>{t("ws.retry")}</span>
                  </button>
                )}
              </div>
            </div>
          );
        }

        const isUnsupported = msg.analysis?.task_type === "UNSUPPORTED";
        const isLowConf =
          msg.analysis &&
          msg.analysis.confidence !== null &&
          msg.analysis.confidence !== undefined &&
          msg.analysis.confidence < 0.5;
        const severity: AlertSeverity = isUnsupported
          ? "critical"
          : isLowConf
          ? "warning"
          : "success";
        const alertStyle = ALERT_STYLE[severity];
        const StatusIcon =
          severity === "critical"
            ? AlertCircle
            : severity === "warning"
            ? AlertTriangle
            : CheckCircle2;

        return (
          <div key={msg.id} className="space-y-2">
            {msg.analysis && (
              <div
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium ${alertStyle.containerClass}`}
              >
                <StatusIcon className={`h-3.5 w-3.5 flex-shrink-0 ${alertStyle.iconClass}`} aria-hidden="true" />
                <span>{buildToolTrace(msg)}</span>
              </div>
            )}

            <div
              className={`rounded-xl border p-3 text-[13px] font-normal text-foreground leading-relaxed space-y-1.5 ${
                isUnsupported
                  ? "border-rose-500/40 bg-rose-500/10"
                  : isLowConf
                  ? "border-amber-500/40 bg-amber-500/10"
                  : "border-border bg-background"
              }`}
            >
              {(isUnsupported || isLowConf) && (
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                    isUnsupported
                      ? "border-rose-500/40 bg-rose-500/15 text-rose-800 dark:text-rose-200"
                      : "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <StatusIcon className="h-3 w-3" aria-hidden="true" />
                  <span>{t("ws.indicative_only")}</span>
                </span>
              )}
              <p>{msg.content}</p>
            </div>

            {msg.analysis && (
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      playAlertTone(severity);
                      const res = speakText(msg.content, language);
                      setVoiceNote(res.fallbackMessage || null);
                    }}
                    aria-label={t("studio.speak_answer")}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 text-[12px] font-medium text-primary hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors motion-reduce:transition-none"
                  >
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("studio.speak_answer")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onShowRegions}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-[12px] font-normal text-foreground hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors motion-reduce:transition-none"
                  >
                    <Target className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>{t("ws.show_regions")}</span>
                  </button>
                  <a
                    href={getReportDownloadUrl(msg.analysis.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-[12px] font-normal text-foreground hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors motion-reduce:transition-none"
                  >
                    <FileText className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>{t("ws.create_report")}</span>
                  </a>
                </div>
                {voiceNote && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">{voiceNote}</p>
                )}
              </div>
            )}
          </div>
        );
      })}

      {isLoading && (
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[12px] font-normal text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin text-primary" />
            <span>{t("ws.analyzing_rasters")}</span>
          </div>
          <div className="rounded-xl border border-border bg-background p-3 space-y-2">
            <div className="h-3 w-3/4 rounded bg-muted animate-pulse motion-reduce:animate-none" />
            <div className="h-3 w-1/2 rounded bg-muted animate-pulse motion-reduce:animate-none" />
          </div>
        </div>
      )}

    </div>
  );
}
