"use client";

import React from "react";
import Link from "next/link";

export default function PortalAboutPage() {
  return (
    <div
      className="min-h-screen bg-white text-black"
      style={{ fontFamily: "'Montserrat', Arial, sans-serif" }}
    >
      {/* Clean White & Black Header */}
      <header className="border-b border-neutral-300 bg-white">
        <div className="mx-auto max-w-5xl px-6 py-4 flex items-center justify-between">
          <div>
            <Link href="/welcome" className="text-lg font-bold tracking-tight text-black hover:underline">
              SatQuery AI
            </Link>
            <p className="text-xs text-neutral-600">
              About &amp; System Reference
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <Link href="/welcome" className="text-black hover:underline">
              &larr; Back to Portal
            </Link>
            <Link href="/portal-info" className="text-black hover:underline">
              News &amp; Docs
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

      {/* Wikipedia-style Article + Infobox */}
      <main className="mx-auto max-w-5xl px-6 py-8 grid grid-cols-1 md:grid-cols-12 gap-8">
        <article className="md:col-span-8 space-y-6">
          <header className="border-b border-neutral-300 pb-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-black">
              SatQuery AI
            </h1>
            <p className="mt-1 text-xs text-neutral-600">
              Earth Observation and Multimodal Remote Sensing Analytics Portal
            </p>
          </header>

          <p className="text-sm leading-relaxed text-neutral-900">
            <strong>SatQuery AI</strong> is a web-based geospatial intelligence platform designed to
            make satellite raster analysis accessible through plain-language questions. Instead of
            requiring manual GIS workflows, an autonomous task router selects and runs calibrated
            computer-vision pipelines and returns visual evidence alongside verifiable metrics.
          </p>

          <section className="space-y-2 border-t border-neutral-200 pt-4">
            <h2 className="text-lg font-bold text-black">1. Supported Modalities</h2>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-neutral-800">
              <li><strong>Optical RGB:</strong> High-resolution true-color satellite imagery.</li>
              <li><strong>Multispectral:</strong> Vegetation and water indices including VARI and GLI.</li>
              <li><strong>SAR Radar:</strong> All-weather microwave backscatter denoising and fusion.</li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-neutral-200 pt-4">
            <h2 className="text-lg font-bold text-black">2. Core Analytical Pipelines</h2>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-neutral-800">
              <li><strong>Change Detection:</strong> Co-registration, SSIM dissimilarity, and Otsu thresholding.</li>
              <li><strong>Optical + SAR Fusion:</strong> Speckle filtering and HSV multimodal synthesis.</li>
              <li><strong>Visual Question Answering &amp; Localization:</strong> Bounding boxes, attention maps, and area statistics.</li>
              <li><strong>PDF Intelligence Reports:</strong> Automated ReportLab dossier generation.</li>
            </ul>
          </section>

          <section id="privacy" className="space-y-2 border-t border-neutral-200 pt-4">
            <h2 className="text-lg font-bold text-black">3. Privacy Policy</h2>
            <p className="text-sm leading-relaxed text-neutral-800">
              Uploaded satellite rasters, query logs, and generated PDF reports are stored locally
              within the platform workspace for analysis execution and audit history. No imagery is
              shared externally without explicit user action.
            </p>
          </section>

          <section id="terms" className="space-y-2 border-t border-neutral-200 pt-4">
            <h2 className="text-lg font-bold text-black">4. Terms of Use</h2>
            <p className="text-sm leading-relaxed text-neutral-800">
              SatQuery AI provides automated quantitative metrics and visual overlays for Earth
              observation research, urban planning, forestry, agriculture, water resources, and
              disaster assessment. Critical operational decisions should be cross-verified with
              ground-truth surveys.
            </p>
          </section>
        </article>

        {/* Right Wikipedia-style Infobox */}
        <aside className="md:col-span-4">
          <div className="border border-neutral-300 bg-neutral-50 p-4 text-xs space-y-3">
            <h2 className="text-sm font-bold text-center text-black border-b border-neutral-300 pb-2">
              Platform Summary
            </h2>
            <dl className="divide-y divide-neutral-200">
              <div className="py-2 flex justify-between gap-2">
                <dt className="font-semibold text-neutral-700">Platform</dt>
                <dd className="text-right text-black">SatQuery AI</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="font-semibold text-neutral-700">Domain</dt>
                <dd className="text-right text-black">Remote Sensing</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="font-semibold text-neutral-700">Sensors</dt>
                <dd className="text-right text-black">Optical, MS, SAR</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="font-semibold text-neutral-700">Backend</dt>
                <dd className="text-right text-black">FastAPI + OpenCV</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="font-semibold text-neutral-700">Frontend</dt>
                <dd className="text-right text-black">Next.js 14</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="font-semibold text-neutral-700">Reports</dt>
                <dd className="text-right text-black">ReportLab PDF</dd>
              </div>
            </dl>
          </div>
        </aside>
      </main>
    </div>
  );
}
