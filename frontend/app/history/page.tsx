"use client";

import React, { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { 
  History, 
  Search, 
  Filter, 
  ExternalLink, 
  FileDown, 
  Clock, 
  ShieldCheck, 
  Trash2,
  AlertCircle,
  Loader2
} from "lucide-react";
import { HistoryItem } from "@/types";
import { fetchAnalyses, deleteAnalysis, getReportDownloadUrl } from "@/lib/api";
import { formatTaskName } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n";

const TASK_OPTIONS = [
  { value: "", key: "history.all_tasks" },
  { value: "CHANGE_DETECTION", key: "history.task.change" },
  { value: "OPTICAL_SAR_ANALYSIS", key: "history.task.optical_sar" },
  { value: "CROSS_SENSOR", key: "history.task.cross_sensor" },
  { value: "SINGLE_IMAGE_ANALYSIS", key: "history.task.single" },
  { value: "OBJECT_LOCALIZATION", key: "history.task.localization" },
  { value: "VISUAL_QUESTION_ANSWERING", key: "history.task.vqa" },
];

function HistoryContent() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const urlSearch = searchParams.get("search") || "";

  const [items, setItems] = useState<HistoryItem[]>([]);
  const [filteredItems, setFilteredItems] = useState<HistoryItem[]>([]);
  const [selectedTask, setSelectedTask] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>(urlSearch);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadData = () => {
    setIsLoading(true);
    fetchAnalyses(50, selectedTask || undefined)
      .then((data) => {
        setItems(data);
        setFilteredItems(data);
      })
      .catch((err) => console.error("Failed to load history:", err))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [selectedTask]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredItems(items);
    } else {
      const q = searchQuery.toLowerCase();
      setFilteredItems(
        items.filter(
          (item) =>
            (item.user_query && item.user_query.toLowerCase().includes(q)) ||
            item.natural_language_answer.toLowerCase().includes(q) ||
            item.task_type.toLowerCase().includes(q)
        )
      );
    }
  }, [searchQuery, items]);

  const handleDelete = async (id: string) => {
    if (!confirm(t("history.confirm_delete"))) return;
    setDeletingId(id);
    try {
      await deleteAnalysis(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
    } catch (err: any) {
      alert("Failed to delete record: " + err.message);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <History className="h-6 w-6 text-primary" />
            {t("history.title")}
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            {t("history.subtitle")}
          </p>
        </div>

        <Link
          href="/analyze"
          className="inline-flex items-center space-x-2 rounded-xl bg-[#071426] dark:bg-cyan-500 dark:text-[#071426] px-4 py-2 text-xs font-bold text-white shadow-md shadow-teal-600/20 hover:bg-[#0d213d] dark:hover:bg-cyan-400 self-start sm:self-auto"
        >
          <span>{t("history.new")}</span>
        </Link>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("history.search_placeholder")}
            className="w-full rounded-xl border border-border bg-card pl-10 pr-4 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 shadow-soft"
          />
        </div>

        <div className="flex items-center space-x-2 w-full sm:w-auto">
          <Filter className="h-4 w-4 text-muted-foreground flex-shrink-0" />
          <select
            value={selectedTask}
            onChange={(e) => setSelectedTask(e.target.value)}
            className="w-full sm:w-auto rounded-xl border border-border bg-card px-3 py-2.5 text-xs font-semibold text-foreground focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 shadow-soft font-mono"
          >
            {TASK_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {t(opt.key)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex h-64 items-center justify-center space-x-2 text-xs text-primary">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>{t("history.loading")}</span>
        </div>
      ) : filteredItems.length > 0 ? (
        <div className="rounded-xl border border-border bg-card overflow-hidden shadow-soft">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-secondary/50 text-[10px] font-mono uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">{t("history.col_task")}</th>
                  <th className="px-4 py-3 font-semibold">{t("history.col_summary")}</th>
                  <th className="px-4 py-3 font-semibold">{t("history.col_confidence")}</th>
                  <th className="px-4 py-3 font-semibold">{t("history.col_date")}</th>
                  <th className="px-4 py-3 text-right font-semibold">{t("history.col_actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-secondary/30 transition-colors">
                    {/* Task & Query */}
                    <td className="px-4 py-3.5 align-top max-w-[220px]">
                      <div className="space-y-1">
                        <span className="inline-block rounded-lg bg-primary/10 border border-primary/30 px-2 py-0.5 text-[10px] font-mono font-bold text-primary">
                          {formatTaskName(item.task_type)}
                        </span>
                        <p className="font-bold text-foreground text-xs line-clamp-2">
                          {item.user_query ? `"${item.user_query}"` : "Automated raster profiling"}
                        </p>
                      </div>
                    </td>

                    {/* Summary */}
                    <td className="px-4 py-3.5 align-top max-w-[340px]">
                      <p className="text-muted-foreground text-xs line-clamp-2 leading-relaxed font-sans">
                        {item.natural_language_answer}
                      </p>
                    </td>

                    {/* Confidence */}
                    <td className="px-4 py-3.5 align-top whitespace-nowrap">
                      {item.confidence ? (
                        <div className="flex items-center space-x-1.5 font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>{Math.round(item.confidence * 100)}%</span>
                        </div>
                      ) : (
                        <span className="font-mono text-xs text-muted-foreground">N/A</span>
                      )}
                    </td>

                    {/* Date */}
                    <td className="px-4 py-3.5 align-top whitespace-nowrap text-muted-foreground font-mono text-[11px]">
                      <div>{new Date(item.created_at).toLocaleString()}</div>
                      <div className="flex items-center space-x-1 text-[10px] text-primary mt-0.5 font-bold">
                        <Clock className="h-3 w-3" />
                        <span>{item.execution_time_seconds}s</span>
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                      <div className="flex items-center justify-end space-x-1.5">
                        <Link
                          href={`/analyze?id=${item.id}`}
                          className="flex items-center space-x-1 rounded-xl bg-secondary px-2.5 py-1 text-xs font-bold text-foreground hover:bg-teal-600 hover:text-white transition-all shadow-sm"
                        >
                          <span>{t("history.open")}</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                        
                        <a
                          href={getReportDownloadUrl(item.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center space-x-1 rounded-xl border border-border bg-card p-1 text-muted-foreground hover:text-primary hover:border-teal-500/40 transition-all shadow-sm"
                          title={t("reports.download")}
                        >
                          <FileDown className="h-3.5 w-3.5" />
                        </a>

                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          disabled={deletingId === item.id}
                          className="flex items-center space-x-1 rounded-xl border border-border bg-card p-1 text-muted-foreground hover:text-red-500 hover:border-red-500/40 transition-all shadow-sm"
                          title={t("history.delete")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card p-12 text-center shadow-soft">
          <AlertCircle className="mx-auto h-8 w-8 text-muted-foreground mb-2" />
          <h3 className="text-sm font-bold text-foreground">{t("history.empty")}</h3>
          <p className="text-xs text-muted-foreground mt-1">
            {t("history.empty_hint")}
          </p>
        </div>
      )}
    </div>
  );
}

export default function HistoryPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading History...</div>}>
      <HistoryContent />
    </Suspense>
  );
}
