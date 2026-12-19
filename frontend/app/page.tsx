"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ArrowRight,
} from "lucide-react";
import { DashboardStats } from "@/types";
import { fetchDashboardMetrics } from "@/lib/api";
import { formatTaskName } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n";
import { QuickAnalysisWorkspace } from "@/components/dashboard-workspace/QuickAnalysisWorkspace";

export default function DashboardPage() {
  const { t } = useLanguage();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshMetrics = () => {
    fetchDashboardMetrics()
      .then((data) => setStats(data))
      .catch((err) => console.error("Could not load dashboard metrics:", err))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    window.scrollTo(0, 0);
    refreshMetrics();
  }, []);

  const kpiItems = [
    { label: t("dash.kpi.total"), value: isLoading ? "—" : String(stats?.total_analyses ?? 0) },
    { label: t("dash.kpi.images"), value: isLoading ? "—" : String(stats?.images_processed ?? 0) },
    { label: t("dash.kpi.change"), value: isLoading ? "—" : String(stats?.change_detections ?? 0) },
    { label: t("dash.kpi.optical_sar"), value: isLoading ? "—" : String(stats?.optical_sar_fusions ?? 0) },
    { label: t("dash.kpi.vqa"), value: isLoading ? "—" : String(stats?.vqa_queries ?? 0) },
    {
      label: t("dash.kpi.latency"),
      value: isLoading
        ? "—"
        : `${(stats?.avg_processing_time ?? 0).toFixed(2)}s`,
    },
  ];

  return (
    <div className="w-full">
      {/* 1. Full-Bleed Aerospace Hero Banner */}
      <section className="relative overflow-hidden bg-[#071426] text-white border-b border-white/10">
        {/* Background Satellite Earth Image (Bright & Vivid) */}
        <div
          className="absolute inset-0 bg-no-repeat bg-right bg-cover opacity-100 brightness-125 contrast-105 saturate-110 pointer-events-none"
          style={{ backgroundImage: "url('/img/dashbaord.png')" }}
          aria-hidden="true"
        />
        {/* Subtle Left-Only Navy Gradient Scrim for Crisp Typography */}
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#071426] via-[#071426]/65 via-35% to-transparent pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
          <div className="max-w-xl space-y-5">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white leading-[1.12]">
              {t("dash.hero_title")}
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-md">
              {t("dash.hero_subtitle")}
            </p>

            <div className="flex flex-wrap items-center gap-5 pt-2">
              <Link
                href="/analyze"
                className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#071426] shadow-sm hover:bg-slate-100 transition-colors"
              >
                <span>{t("dash.open_studio")}</span>
                <ArrowUpRight className="h-4 w-4" />
              </Link>

              <Link
                href="/reports"
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-200 hover:text-white transition-colors"
              >
                <span>{t("dash.view_reports")}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Clean 6-Column KPI Telemetry Strip */}
      <section className="bg-card border-b border-border">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-border">
            {kpiItems.map((item) => (
              <div key={item.label} className="py-5 px-4 first:pl-0 last:pr-0">
                <p className="text-xs font-medium text-muted-foreground">{item.label}</p>
                <p className="mt-1.5 text-2xl sm:text-[26px] font-bold tracking-tight text-foreground tabular-nums">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Main Content Container */}
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
        {/* 4. Recent Analyses Table */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
              {t("dash.recent_analyses")}
            </h2>
            <Link
              href="/history"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <span>{t("dash.view_history")}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="rounded-xl border border-border bg-card overflow-hidden shadow-soft">
            {isLoading ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                {t("dash.loading_recent")}
              </div>
            ) : !stats?.recent_analyses || stats.recent_analyses.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                {t("dash.no_analyses")}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold text-muted-foreground">
                      <th className="py-3 px-4">{t("dash.col_query")}</th>
                      <th className="py-3 px-4">{t("dash.col_task")}</th>
                      <th className="py-3 px-4">{t("dash.col_date")}</th>
                      <th className="py-3 px-4 text-right">{t("dash.col_action")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-xs">
                    {stats.recent_analyses.slice(0, 5).map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-muted/30 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-medium text-foreground max-w-md truncate">
                          {item.user_query || item.natural_language_answer}
                        </td>
                        <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap">
                          {formatTaskName(item.task_type)}
                        </td>
                        <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap tabular-nums">
                          {new Date(item.created_at).toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <Link
                            href={`/analyze?id=${item.id}`}
                            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                          >
                            <span>{t("dash.open")}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* 5. Quick Analysis Workspace */}
        <QuickAnalysisWorkspace onAnalysisComplete={refreshMetrics} />
      </div>
    </div>
  );
}
