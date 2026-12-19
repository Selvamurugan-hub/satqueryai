"use client";

import React from "react";

interface OrbitalLoaderProps {
  label?: string;
}

export function OrbitalLoader({ label = "Transmitting verification code..." }: OrbitalLoaderProps) {
  return (
    <div
      className="relative z-10 flex flex-col items-center justify-center space-y-4 select-none"
      style={{ fontFamily: "'Montserrat', Arial, sans-serif" }}
    >
      {/* Hollow Circular Orbit with Larger Orbiting Original Satellite */}
      <div className="relative h-36 w-36 flex items-center justify-center">
        {/* Subtle hollow circular track */}
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 120 120"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="60"
            cy="60"
            r="46"
            stroke="rgba(255, 255, 255, 0.22)"
            strokeWidth="2"
          />
        </svg>

        {/* Medium-speed orbiting original satellite.png */}
        <div
          className="absolute inset-0 animate-spin"
          style={{ animationDuration: "2.4s", animationTimingFunction: "linear" }}
        >
          <img
            src="/img/satellite.png"
            alt="Satellite"
            className="absolute -top-4 left-1/2 -translate-x-1/2 h-14 w-14 object-contain mix-blend-screen drop-shadow-[0_0_12px_rgba(255,255,255,0.45)]"
          />
        </div>
      </div>

      {label && (
        <p className="text-xs font-semibold tracking-wide text-white drop-shadow">
          {label}
        </p>
      )}
    </div>
  );
}
