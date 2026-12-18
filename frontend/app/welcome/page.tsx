"use client";

import React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";

const EarthGlobe = dynamic(
  () => import("@/components/welcome/EarthGlobe").then((m) => m.EarthGlobe),
  { ssr: false }
);

const FEATURE_CARDS = [
  {
    title: "Satellite Imagery",
    description: "Explore optical, multispectral and SAR data.",
    borderColor: "border-orange-500/75 hover:border-orange-400",
    barColor: "bg-orange-500",
  },
  {
    title: "Natural Language Queries",
    description: "Ask questions and understand satellite imagery.",
    borderColor: "border-amber-400/75 hover:border-amber-300",
    barColor: "bg-amber-400",
  },
  {
    title: "Geospatial Insights",
    description: "Visualize evidence and meaningful analytics.",
    borderColor: "border-rose-400/75 hover:border-rose-300",
    barColor: "bg-rose-400",
  },
];

const NEWS_EVENTS = [
  {
    title: "Cross-Sensor Optical + SAR Fusion Engine v2.0 Released",
    slug: "cross-sensor-fusion",
  },
  {
    title: "Earth Memory Temporal Indexing for Multi-Year Raster Change",
    slug: "earth-memory",
  },
  {
    title: "Live STAC Satellite Catalog Search & AOI Map Selection",
    slug: "stac-catalog",
  },
  {
    title: "Automated PDF Intelligence Reports with Visual Evidence",
    slug: "pdf-reports",
  },
  {
    title: "Natural Language VQA & Object Grounding Pipeline Active",
    slug: "vqa-grounding",
  },
];

const PLATFORM_HIGHLIGHTS = [
  "Optical, Multispectral & SAR Radar Analysis",
  "Bi-Temporal Change Detection (SSIM & Otsu)",
  "Interactive Before/After Split Comparison",
  "Downloadable Scientific PDF Reports",
];

export default function WelcomePage() {
  return (
    <div
      className="relative min-h-screen w-full overflow-x-hidden bg-[#050b18] text-white flex flex-col"
      style={{ fontFamily: "'Montserrat', Arial, sans-serif" }}
    >
      {/* Cosmic Nebula & Starfield Background */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(circle at 20% 25%, rgba(56, 189, 248, 0.14), transparent 45%), radial-gradient(circle at 85% 45%, rgba(234, 88, 12, 0.18), transparent 45%), radial-gradient(circle at 50% 50%, rgba(15, 23, 42, 0.2), #050b18 85%)",
        }}
        aria-hidden="true"
      />

      {/* Subtle Orbital Ring SVG */}
      <svg
        className="pointer-events-none absolute inset-0 w-full h-full opacity-40"
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <ellipse
          cx="720"
          cy="470"
          rx="540"
          ry="170"
          transform="rotate(-18 720 470)"
          stroke="url(#orbitGrad)"
          strokeWidth="1.5"
        />
        <defs>
          <linearGradient id="orbitGrad" x1="180" y1="470" x2="1260" y2="470" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f97316" stopOpacity="0.1" />
            <stop offset="50%" stopColor="#fb923c" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#f97316" stopOpacity="0.15" />
          </linearGradient>
        </defs>
      </svg>

      {/* Top Header Bar */}
      <header className="relative z-20 w-full border-t-2 border-orange-500 border-b border-white/10 bg-[#070e1f]/85 backdrop-blur-md">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div>
              <p className="text-xs font-medium text-slate-200 leading-tight">
                सैटक्वेरी एआई
              </p>
              <p className="text-base sm:text-lg font-bold tracking-tight text-white leading-tight">
                SatQuery AI
              </p>
            </div>
            <span className="h-8 w-[1.5px] bg-sky-400/80" aria-hidden="true" />
            <div className="hidden sm:block">
              <p className="text-xs font-medium text-slate-100 leading-snug">
                Intelligent Earth Observation
              </p>
              <p className="text-xs text-slate-300/95 leading-snug">
                Satellite Image Analytics Portal
              </p>
            </div>
          </div>

          <div className="flex items-center gap-5">
            <Link
              href="/portal-about"
              className="text-sm font-medium text-slate-200 hover:text-white underline underline-offset-4 transition-colors"
            >
              About
            </Link>
            <Link
              href="/login"
              className="rounded-md border border-orange-400/80 bg-transparent px-5 py-1.5 text-sm font-medium text-white hover:bg-orange-500/20 hover:border-orange-300 transition-colors"
            >
              Login
            </Link>
          </div>
        </div>
      </header>

      {/* Main Hero with 3D Rotating Earth + Left & Right Static Panels */}
      <main className="relative flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 py-8">
        {/* 3D Rotating Earth Layer */}
        <div className="absolute inset-0 z-0 flex items-center justify-center">
          <div className="w-full h-full max-w-[980px] max-h-[760px]">
            <EarthGlobe />
          </div>
        </div>

        {/* 3-Column Portal Layout: Left Read More Box | Center Earth Hero | Right News & Events */}
        <div className="relative z-10 w-full max-w-[1400px] mx-auto grid grid-cols-1 xl:grid-cols-12 gap-6 items-end">
          {/* LEFT PANEL: Read More + Translucent Rectangular Box (Aligned Straight with News & Events) */}
          <div className="xl:col-span-3 order-2 xl:order-1 xl:self-end">
            <div className="inline-block">
              <Link
                href="/portal-info"
                className="inline-block rounded-none bg-amber-500/85 backdrop-blur-md px-4 py-1.5 text-xs font-semibold text-black hover:bg-amber-400/90 transition-colors"
              >
                Read More
              </Link>
            </div>
            <div className="rounded-none border border-white/45 bg-white/75 backdrop-blur-md p-5 text-black shadow-lg h-[305px] flex flex-col justify-between">
              <div>
                <h2 className="text-base font-bold tracking-tight text-black border-b border-black/15 pb-2.5 mb-4">
                  Platform Capabilities
                </h2>
                <ul className="space-y-3 text-xs text-neutral-900 list-disc pl-4">
                  {PLATFORM_HIGHLIGHTS.map((item) => (
                    <li key={item} className="leading-relaxed">
                      <Link href="/portal-info" className="hover:underline">
                        {item}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="pt-4 border-t border-black/10 text-[11px] font-medium text-neutral-700">
                Optical &bull; Multispectral &bull; SAR Radar
              </p>
            </div>
          </div>

          {/* CENTER: Hero Typography & 3 Minimized Feature Cards */}
          <div className="xl:col-span-6 order-1 xl:order-2 xl:self-center text-center pointer-events-none space-y-6 py-4">
            <div className="space-y-2">
              <h1
                className="text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)]"
                style={{ fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}
              >
                Understand Earth from Space
              </h1>
              <p
                className="text-base sm:text-xl font-medium text-slate-100 drop-shadow-[0_2px_16px_rgba(0,0,0,0.85)]"
                style={{ fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}
              >
                Ask. Analyze. Discover.
              </p>
            </div>

            {/* Minimized 3 Feature Boxes */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pointer-events-auto max-w-3xl mx-auto pt-4">
              {FEATURE_CARDS.map((card) => (
                <div
                  key={card.title}
                  className={`rounded-lg border ${card.borderColor} bg-[#071124]/65 backdrop-blur-md p-3.5 text-left shadow-md transition-all duration-200 hover:bg-[#09162e]/80`}
                >
                  <h2 className="text-xs sm:text-sm font-bold tracking-tight text-white leading-snug">
                    {card.title}
                  </h2>
                  <p className="mt-1 text-[11px] text-slate-200/90 leading-snug">
                    {card.description}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* RIGHT PANEL: Satellite Graphic Above + News & Events Rectangular Box (Tall & Auto-Scrolling) */}
          <div className="xl:col-span-3 order-3 xl:self-end flex flex-col">
            <div className="flex justify-start -ml-6 sm:-ml-10 mb-1 pointer-events-none select-none bg-transparent">
              <img
                src="/img/satellite.png"
                alt="Earth Observation Satellite"
                className="h-28 sm:h-36 w-auto object-contain mix-blend-screen drop-shadow-[0_8px_24px_rgba(56,189,248,0.4)]"
              />
            </div>
            <div className="rounded-none border border-white/45 bg-white/75 backdrop-blur-md text-black shadow-lg overflow-hidden">
              <div className="border-b border-black/15 bg-white/60 px-4 py-2.5">
                <span className="inline-block text-xs font-bold text-black">
                  News &amp; Events
                </span>
              </div>
              <div className="relative h-[265px] overflow-hidden px-4 py-3">
                <div className="animate-news-marquee">
                  <ul className="space-y-3.5 text-xs text-neutral-900 list-disc pl-4 pb-3.5">
                    {NEWS_EVENTS.map((item, idx) => (
                      <li key={`a-${item.slug}-${idx}`} className="leading-relaxed">
                        <Link
                          href={`/portal-info#${item.slug}`}
                          className="hover:underline"
                        >
                          {item.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <ul className="space-y-3.5 text-xs text-neutral-900 list-disc pl-4 pb-3.5" aria-hidden="true">
                    {NEWS_EVENTS.map((item, idx) => (
                      <li key={`b-${item.slug}-${idx}`} className="leading-relaxed">
                        <Link
                          href={`/portal-info#${item.slug}`}
                          className="hover:underline"
                          tabIndex={-1}
                        >
                          {item.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Orange Line & Footer */}
      <footer className="relative z-20 w-full border-t-2 border-orange-500 bg-[#070e1f]/90 backdrop-blur-md">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-200">
          <p>&copy; 2026 SatQuery AI. All rights reserved.</p>
          <div className="flex items-center gap-4">
            <Link href="/portal-about#privacy" className="hover:text-white underline underline-offset-4">
              Privacy Policy
            </Link>
            <span className="text-slate-500">|</span>
            <Link href="/portal-about#terms" className="hover:text-white underline underline-offset-4">
              Terms of Use
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
