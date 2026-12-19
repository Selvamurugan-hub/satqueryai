"use client";

import React, { useEffect, useState } from "react";
import { Shield, RefreshCw, AlertTriangle } from "lucide-react";
import { useLanguage, type Language } from "@/lib/i18n";

const AUDIT_COPY: Record<Language, any> = {
  en: {
    loading: "Loading audit logs...",
    empty: "No audit entries found.",
    colTime: "Time (UTC)",
    colUser: "User",
    colAction: "Action",
    colResource: "Resource",
    colDetails: "Details",
    colIp: "IP",
    anon: "anonymous",
  },
  hi: {
    loading: "ऑडिट लॉग लोड हो रहे हैं...",
    empty: "कोई ऑडिट प्रविष्टि नहीं मिली।",
    colTime: "समय (यूटीसी)",
    colUser: "उपयोगकर्ता",
    colAction: "क्रिया",
    colResource: "संसाधन",
    colDetails: "विवरण",
    colIp: "आईपी पता",
    anon: "अज्ञात",
  },
  te: {
    loading: "ఆడిట్ లాగ్‌లు లోడ్ అవుతున్నాయి...",
    empty: "ఏ ఆడిట్ నమోదులు కనుగొనబడలేదు.",
    colTime: "సమయం (యూటీసీ)",
    colUser: "వినియోగదారు",
    colAction: "చర్య",
    colResource: "వనరు",
    colDetails: "వివరాలు",
    colIp: "ఐపీ చిరునామా",
    anon: "అజ్ఞాతం",
  },
};

interface AuditEntry {
  id: string;
  user_id?: string | null;
  username?: string | null;
  action: string;
  resource: string;
  details?: string | null;
  ip?: string | null;
  created_at: string;
}

export default function AuditLogPage() {
  const { t, language } = useLanguage();
  const c = AUDIT_COPY[language];
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [actionFilter, setActionFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("satquery-token") : null;
      const params = new URLSearchParams({ limit: "100" });
      if (actionFilter) params.set("action", actionFilter);
      const res = await fetch(`/api/audit-logs?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.status === 401) {
        setError(t("audit.auth_required"));
        setLogs([]);
        return;
      }
      if (res.status === 403) {
        setError(t("audit.forbidden"));
        setLogs([]);
        return;
      }
      if (!res.ok) throw new Error(t("audit.load_error"));
      setLogs(await res.json());
    } catch (err: any) {
      setError(err.message || t("audit.load_error"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, [actionFilter]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" />
            <span>{t("audit.title")}</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            {t("audit.subtitle")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground"
          >
            <option value="">{t("audit.all_actions")}</option>
            <option value="login_success">login_success</option>
            <option value="login_failure">login_failure</option>
            <option value="upload">upload</option>
            <option value="analyze">analyze</option>
            <option value="report_download">report_download</option>
            <option value="geojson_export">geojson_export</option>
            <option value="delete_analysis">delete_analysis</option>
            <option value="clear_history">clear_history</option>
            <option value="api_key_create">api_key_create</option>
            <option value="api_key_delete">api_key_delete</option>
          </select>
          <button
            type="button"
            onClick={loadLogs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t("audit.refresh")}</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      ) : loading ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-xs text-muted-foreground">
          {c.loading}
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-xs text-muted-foreground">
          {c.empty}
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold text-muted-foreground">
                  <th className="py-3 px-4">{c.colTime}</th>
                  <th className="py-3 px-4">{c.colUser}</th>
                  <th className="py-3 px-4">{c.colAction}</th>
                  <th className="py-3 px-4">{c.colResource}</th>
                  <th className="py-3 px-4">{c.colDetails}</th>
                  <th className="py-3 px-4">{c.colIp}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-muted/30">
                    <td className="py-2.5 px-4 font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                      {new Date(entry.created_at).toISOString().replace("T", " ").slice(0, 19)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-foreground">
                      {entry.username || c.anon}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-primary">
                      {entry.action}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-foreground">
                      {entry.resource}
                    </td>
                    <td className="py-2.5 px-4 text-muted-foreground">
                      {entry.details || "—"}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-muted-foreground">
                      {entry.ip || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
