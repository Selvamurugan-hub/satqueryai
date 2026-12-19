"use client";

import React, { useEffect } from "react";
import { MapContainer, Rectangle, TileLayer, Tooltip, Popup, useMap } from "react-leaflet";
import type { LatLngBoundsExpression } from "leaflet";
import "leaflet/dist/leaflet.css";
import { BoundingBox, ImageMetadata } from "@/types";

interface ResultMapOverlayProps {
  primaryImage: ImageMetadata;
  boundingBoxes?: BoundingBox[];
  taskType?: string;
}

function FitBounds({ bounds }: { bounds: LatLngBoundsExpression }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(bounds, { padding: [20, 20] });
  }, [map, bounds]);
  return null;
}

function getBoxColor(label: string, taskType?: string): string {
  const lower = (label || "").toLowerCase();
  if (lower.includes("water") || lower.includes("river") || lower.includes("lake") || lower.includes("flood")) {
    return "#0284c7";
  }
  if (lower.includes("veg") || lower.includes("forest") || lower.includes("canopy") || lower.includes("crop")) {
    return "#10b981";
  }
  if (lower.includes("build") || lower.includes("urban") || lower.includes("struct") || taskType === "CHANGE_DETECTION") {
    return "#ef4444";
  }
  return "#f59e0b";
}

export default function ResultMapOverlay({
  primaryImage,
  boundingBoxes,
  taskType,
}: ResultMapOverlayProps) {
  const boundsArr = primaryImage.bounds;
  if (!boundsArr || boundsArr.length !== 4) {
    return null;
  }

  const [west, south, east, north] = boundsArr;
  const outerBounds: LatLngBoundsExpression = [
    [south, west],
    [north, east],
  ];
  const center: [number, number] = [(south + north) / 2, (west + east) / 2];

  const imgW = primaryImage.width > 0 ? primaryImage.width : 1;
  const imgH = primaryImage.height > 0 ? primaryImage.height : 1;
  const gsdM = primaryImage.gsd_m && primaryImage.gsd_m > 0 ? primaryImage.gsd_m : 10;

  const boxes = boundingBoxes || [];

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden shadow-soft">
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5 text-xs">
        <span className="font-semibold text-foreground">
          Leaflet Spatial Highlight Map
        </span>
        <span className="text-[11px] font-mono text-muted-foreground">
          {boxes.length > 0
            ? `${boxes.length} highlighted region${boxes.length === 1 ? "" : "s"}`
            : "Scene footprint (ask a question to highlight regions)"}
        </span>
      </div>

      <div className="h-[300px] w-full relative z-0">
        <MapContainer
          center={center}
          zoom={12}
          scrollWheelZoom={true}
          className="h-full w-full"
        >
          <TileLayer
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitBounds bounds={outerBounds} />

          {/* Scene / AOI footprint */}
          <Rectangle
            bounds={outerBounds}
            pathOptions={{
              color: "#06b6d4",
              weight: 2,
              dashArray: "5 4",
              fillOpacity: 0.05,
            }}
          >
            <Tooltip sticky>
              {primaryImage.filename} ({west.toFixed(3)}, {south.toFixed(3)}) → ({east.toFixed(3)}, {north.toFixed(3)})
            </Tooltip>
          </Rectangle>

          {/* Highlighted answer regions */}
          {boxes.map((b, idx) => {
            const [xmin, ymin, xmax, ymax] = b.box;
            const lonMin = west + (xmin / imgW) * (east - west);
            const lonMax = west + (xmax / imgW) * (east - west);
            const latMax = north - (ymin / imgH) * (north - south);
            const latMin = north - (ymax / imgH) * (north - south);
            const rectBounds: LatLngBoundsExpression = [
              [latMin, lonMin],
              [latMax, lonMax],
            ];
            const color = getBoxColor(b.label, taskType);
            const areaPx = b.area_pixels ?? Math.max(0, (xmax - xmin) * (ymax - ymin));
            const areaHa = ((areaPx * gsdM * gsdM) / 10000).toFixed(2);

            return (
              <Rectangle
                key={`${b.label}-${idx}`}
                bounds={rectBounds}
                pathOptions={{
                  color,
                  weight: 2,
                  fillColor: color,
                  fillOpacity: 0.28,
                }}
              >
                <Tooltip sticky>
                  {b.label} · {areaHa} ha
                </Tooltip>
                <Popup>
                  <div className="text-xs space-y-0.5">
                    <div className="font-semibold">{b.label}</div>
                    <div>Area: {areaHa} ha ({areaPx.toLocaleString()} px)</div>
                    {b.confidence !== undefined && (
                      <div>Detection strength: {Math.round(b.confidence * 100)}%</div>
                    )}
                  </div>
                </Popup>
              </Rectangle>
            );
          })}
        </MapContainer>
      </div>
    </div>
  );
}
