"use client";

import dynamic from "next/dynamic";
import { Loader2, Radar } from "lucide-react";

const CrossSensorWorkspace = dynamic(
  () => import("@/components/intelligence/CrossSensorWorkspace").then((m) => m.CrossSensorWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-96 items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-cyan-500" />
        <span>Loading Cross-Sensor Intelligence workspace...</span>
      </div>
    ),
  }
);

export default function IntelligencePage() {
  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Radar className="h-6 w-6 text-cyan-500" />
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            Cross-Sensor Intelligence
          </h1>
          <span className="rounded-md bg-[#071426] dark:bg-cyan-500/15 border border-[#071426] dark:border-cyan-400/30 px-2.5 py-0.5 text-[10px] font-mono font-semibold text-cyan-300 uppercase tracking-wider">
            Optical + SAR Fusion
          </span>
        </div>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          Fuse near-real-time Sentinel-2 optical multispectral data with Sentinel-1 SAR radar backscatter to confirm detections and uncover features hidden under clouds.
        </p>
      </div>

      <CrossSensorWorkspace />
    </div>
  );
}
