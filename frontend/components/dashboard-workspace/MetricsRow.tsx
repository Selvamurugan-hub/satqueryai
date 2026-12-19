"use client";

import React from "react";
import { WorkspaceMetrics } from "./types";
import { useLanguage } from "@/lib/i18n";

interface MetricsRowProps {
  metrics: WorkspaceMetrics;
}

export function MetricsRow({ metrics }: MetricsRowProps) {
  const { t } = useLanguage();
  const items = [
    { label: metrics.changedAreaLabel || t("ws.metric_change"), value: metrics.changedArea },
    { label: metrics.lossLabel || t("ws.metric_loss"), value: metrics.lossHectares },
    {
      label: t("ws.metric_confidence"),
      value: metrics.confidence,
      title: t("ws.metric_confidence"),
    },
    { label: t("ws.metric_latency"), value: metrics.latency },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {items.map((item) => (
        <div
          key={item.label}
          title={item.title}
          className="rounded-lg border border-border bg-background px-3 py-2.5"
        >
          <p className="text-[11px] font-normal text-muted-foreground">{item.label}</p>
          <p className="mt-0.5 text-[17px] font-medium text-foreground tabular-nums leading-tight">
            {item.value}
          </p>
        </div>
      ))}
    </div>
  );
}
