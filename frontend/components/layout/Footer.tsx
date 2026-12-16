"use client";

import Link from "next/link";
import { Satellite, Globe, Shield, Code2 } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-border bg-card py-6 text-xs text-muted-foreground mt-auto transition-colors">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#071426] text-cyan-400 border border-cyan-500/20">
              <Satellite className="h-4 w-4" />
            </div>
            <div>
              <p className="font-semibold text-foreground">
                SatQuery AI &bull; Earth Observation Intelligence
              </p>
              <p className="text-[11px] text-muted-foreground">
                Multimodal Remote Sensing &amp; Earth Observation Assistant
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 text-[11px]">
            <Link href="/analyze" className="flex items-center gap-1.5 font-medium hover:text-foreground transition-colors">
              <Globe className="h-3.5 w-3.5 text-primary" />
              <span>Optical &amp; SAR Multimodal</span>
            </Link>
            <Link href="/reports" className="flex items-center gap-1.5 font-medium hover:text-foreground transition-colors">
              <Shield className="h-3.5 w-3.5 text-emerald-500" />
              <span>Verifiable Scientific Metrics</span>
            </Link>
            <Link href="/about" className="flex items-center gap-1.5 font-medium hover:text-foreground transition-colors">
              <Code2 className="h-3.5 w-3.5 text-cyan-500" />
              <span>Open Model Adapters</span>
            </Link>
          </div>

          <p className="text-[11px] text-muted-foreground">
            &copy; 2026 SatQuery AI. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
