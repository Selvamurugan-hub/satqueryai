"use client";

import dynamic from "next/dynamic";
import { History, Loader2 } from "lucide-react";
import { useLanguage } from "@/lib/i18n";

const EarthMemoryWorkspace = dynamic(
  () => import("@/components/memory/EarthMemoryWorkspace").then((m) => m.EarthMemoryWorkspace),
  {
    ssr: false,
    loading: () => <MemoryLoading />,
  }
);

function MemoryLoading() {
  const { t } = useLanguage();
  return (
    <div className="flex h-96 items-center justify-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin text-cyan-500" />
      <span>{t("memory.loading")}</span>
    </div>
  );
}

export default function MemoryPage() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <History className="h-6 w-6 text-cyan-500" />
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            {t("memory.title")}
          </h1>
          <span className="rounded-md bg-[#071426] dark:bg-cyan-500/15 border border-[#071426] dark:border-cyan-400/30 px-2.5 py-0.5 text-[10px] font-mono font-semibold text-cyan-300 uppercase tracking-wider">
            {t("memory.badge")}
          </span>
        </div>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          {t("memory.subtitle")}
        </p>
      </div>

      <EarthMemoryWorkspace />
    </div>
  );
}
