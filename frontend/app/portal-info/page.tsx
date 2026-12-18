"use client";

import React from "react";
import Link from "next/link";

const SECTIONS = [
  {
    id: "cross-sensor-fusion",
    title: "Cross-Sensor Optical + SAR Fusion Engine",
    summary:
      "Combines optical multispectral imagery with Synthetic Aperture Radar (SAR) backscatter intensity to maintain visibility through cloud cover and identify metallic or structural targets.",
    details: [
      "Speckle noise suppression using bilateral and Lee-equivalent spatial filtering.",
      "HSV multimodal synthesis preserving optical spectral hue alongside radar surface roughness.",
      "Automatic alignment and quantitative backscatter distribution telemetry.",
    ],
  },
  {
    id: "earth-memory",
    title: "Earth Memory Temporal Indexing",
    summary:
      "Indexes historical satellite analyses and regional observations to support multi-year comparison, trend tracking, and rapid retrieval across uploaded rasters.",
    details: [
      "Bi-temporal co-registration with inverted Structural Similarity (SSIM) change maps.",
      "Otsu adaptive thresholding and morphological filtering to isolate real land-cover transitions.",
      "Categorizes vegetation clearing, vegetation gain, and urban expansion.",
    ],
  },
  {
    id: "stac-catalog",
    title: "Live STAC Satellite Catalog Search & AOI Selection",
    summary:
      "Allows analysts to select an Area of Interest (AOI) on an interactive map and query SpatioTemporal Asset Catalog (STAC) collections directly from the portal.",
    details: [
      "Supports bounding-box and city-level AOI selection.",
      "Filters scenes by cloud cover, date range, and sensor modality.",
      "Integrates discovered imagery directly into the Analysis Studio.",
    ],
  },
  {
    id: "pdf-reports",
    title: "Automated PDF Intelligence Reports",
    summary:
      "Generates structured, downloadable PDF dossiers containing query metadata, natural-language summaries, quantitative metrics, and side-by-side visual evidence.",
    details: [
      "Produced automatically after every completed analysis.",
      "Includes verifiable signal-to-noise, SSIM, and coverage statistics.",
      "Archived in the Reports and History sections for auditability.",
    ],
  },
  {
    id: "vqa-grounding",
    title: "Natural Language VQA & Object Grounding",
    summary:
      "Translates plain-English questions about satellite scenes into targeted computer-vision pipelines with pixel-level bounding boxes and confidence rationales.",
    details: [
      "Autonomous Task Router classifies intent across change detection, fusion, VQA, and localization.",
      "Outputs bounding boxes, attention heatmaps, and vegetation/water spectral indices (VARI, GLI).",
      "Designed for zero-hallucination, metric-backed responses.",
    ],
  },
];

export default function PortalInfoPage() {
  return (
    <div
      className="min-h-screen bg-white text-black"
      style={{ fontFamily: "'Montserrat', Arial, sans-serif" }}
    >
      {/* Clean White & Black Top Header */}
      <header className="border-b border-neutral-300 bg-white">
        <div className="mx-auto max-w-5xl px-6 py-4 flex items-center justify-between">
          <div>
            <Link href="/welcome" className="text-lg font-bold tracking-tight text-black hover:underline">
              SatQuery AI
            </Link>
            <p className="text-xs text-neutral-600">
              Knowledge Base &bull; News, Events &amp; Platform Documentation
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <Link href="/welcome" className="text-black hover:underline">
              &larr; Back to Portal
            </Link>
            <Link href="/portal-about" className="text-black hover:underline">
              About
            </Link>
            <Link
              href="/login"
              className="border border-black bg-black px-3.5 py-1.5 text-white hover:bg-neutral-800 transition-colors"
            >
              Login
            </Link>
          </div>
        </div>
      </header>

      {/* Wikipedia-style Content Layout */}
      <main className="mx-auto max-w-5xl px-6 py-8 grid grid-cols-1 md:grid-cols-12 gap-8">
        {/* Left Table of Contents */}
        <aside className="md:col-span-4">
          <div className="border border-neutral-300 bg-neutral-50 p-4 sticky top-6">
            <h2 className="text-xs font-bold uppercase tracking-wider text-black border-b border-neutral-300 pb-2 mb-3">
              Contents
            </h2>
            <ol className="space-y-2 text-xs text-neutral-800 list-decimal pl-4">
              {SECTIONS.map((sec) => (
                <li key={sec.id}>
                  <a href={`#${sec.id}`} className="hover:underline">
                    {sec.title}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </aside>

        {/* Main Article Body */}
        <article className="md:col-span-8 space-y-8">
          <header className="border-b border-neutral-300 pb-4">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-black">
              SatQuery AI — News, Events &amp; Capabilities
            </h1>
            <p className="mt-2 text-xs text-neutral-600">
              From SatQuery AI Earth Observation Documentation
            </p>
          </header>

          <p className="text-sm leading-relaxed text-neutral-900">
            <strong>SatQuery AI</strong> is an interactive vision-language platform for analyzing
            optical, multispectral, and Synthetic Aperture Radar (SAR) satellite imagery through
            natural language queries. Below are the latest platform updates and core analytical
            modules.
          </p>

          {SECTIONS.map((sec) => (
            <section key={sec.id} id={sec.id} className="space-y-3 pt-2 border-t border-neutral-200">
              <h2 className="text-lg font-bold text-black">{sec.title}</h2>
              <p className="text-sm leading-relaxed text-neutral-800">{sec.summary}</p>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-neutral-800">
                {sec.details.map((d) => (
                  <li key={d} className="leading-relaxed">
                    {d}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </article>
      </main>
    </div>
  );
}
