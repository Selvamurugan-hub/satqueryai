"use client";

import React from "react";
import { WorkspaceMetrics } from "./types";

interface MetricsRowProps {
  metrics: WorkspaceMetrics;
}

export function MetricsRow({ metrics }: MetricsRowProps) {
  const items = [
    { label: metrics.changedAreaLabel || "Total change", value: metrics.changedArea },
    { label: metrics.lossLabel || "Loss", value: metrics.lossHectares },
    {
      label: "Detection strength",
      value: metrics.confidence,
      title: "Not an accuracy. Measures how clearly the change stands out from background noise.",
    },
    { label: "Latency", value: metrics.latency },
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
