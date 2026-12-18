"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet-draw";
import "leaflet-draw/dist/leaflet.draw.css";
import { MapContainer, Rectangle, TileLayer, useMap } from "react-leaflet";

export type AoiBBox = [number, number, number, number]; // [west, south, east, north]

export const INDIA_BOUNDS = { west: 68, south: 6, east: 98, north: 37 };
export const MAX_AOI_SIDE_KM = 15;

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function measureAoiBbox(bbox: AoiBBox) {
  const [west, south, east, north] = bbox;
  const midLat = (south + north) / 2;
  const midLon = (west + east) / 2;
  const widthKm = haversineKm(midLat, west, midLat, east);
  const heightKm = haversineKm(south, midLon, north, midLon);
  const insideIndia =
    west >= INDIA_BOUNDS.west &&
    south >= INDIA_BOUNDS.south &&
    east <= INDIA_BOUNDS.east &&
    north <= INDIA_BOUNDS.north;
  const sizeOk = widthKm <= MAX_AOI_SIDE_KM && heightKm <= MAX_AOI_SIDE_KM;
  return {
    widthKm,
    heightKm,
    insideIndia,
    sizeOk,
    isValid: insideIndia && sizeOk && west < east && south < north,
  };
}

interface AoiDrawControllerProps {
  bbox: AoiBBox | null;
  onBboxChange: (bbox: AoiBBox | null) => void;
  flyTarget: { lat: number; lon: number; zoom: number; nonce: number } | null;
}

function AoiDrawController({ bbox, onBboxChange, flyTarget }: AoiDrawControllerProps) {
  const map = useMap();
  const featureGroupRef = useRef<L.FeatureGroup | null>(null);

  useEffect(() => {
    if (!flyTarget) return;
    map.flyTo([flyTarget.lat, flyTarget.lon], flyTarget.zoom, { duration: 0.8 });
  }, [flyTarget, map]);

  useEffect(() => {
    const drawnItems = new L.FeatureGroup();
    featureGroupRef.current = drawnItems;
    map.addLayer(drawnItems);

    const drawControl = new L.Control.Draw({
      position: "topright",
      draw: {
        rectangle: {
          shapeOptions: {
            color: "#06b6d4",
            weight: 2,
            fillOpacity: 0.15,
          },
        },
        polygon: false,
        polyline: false,
        circle: false,
        circlemarker: false,
        marker: false,
      },
      edit: {
        featureGroup: drawnItems,
        edit: false,
        remove: true,
      },
    });
    map.addControl(drawControl);

    const handleCreated = (e: any) => {
      drawnItems.clearLayers();
      const layer = e.layer;
      drawnItems.addLayer(layer);
      const b = layer.getBounds();
      onBboxChange([
        Number(b.getWest().toFixed(5)),
        Number(b.getSouth().toFixed(5)),
        Number(b.getEast().toFixed(5)),
        Number(b.getNorth().toFixed(5)),
      ]);
    };

    const handleDeleted = () => {
      drawnItems.clearLayers();
      onBboxChange(null);
    };

    map.on(L.Draw.Event.CREATED, handleCreated);
    map.on(L.Draw.Event.DELETED, handleDeleted);

    return () => {
      map.off(L.Draw.Event.CREATED, handleCreated);
      map.off(L.Draw.Event.DELETED, handleDeleted);
      map.removeControl(drawControl);
      map.removeLayer(drawnItems);
    };
  }, [map, onBboxChange]);

  return bbox ? (
    <Rectangle
      bounds={[
        [bbox[1], bbox[0]],
        [bbox[3], bbox[2]],
      ]}
      pathOptions={{
        color: measureAoiBbox(bbox).isValid ? "#06b6d4" : "#ef4444",
        weight: 2,
        fillOpacity: 0.15,
      }}
    />
  ) : null;
}

interface AoiMapPickerProps {
  bbox: AoiBBox | null;
  onBboxChange: (bbox: AoiBBox | null) => void;
  flyTarget: { lat: number; lon: number; zoom: number; nonce: number } | null;
  heightClassName?: string;
}

export function AoiMapPicker({
  bbox,
  onBboxChange,
  flyTarget,
  heightClassName = "h-[520px]",
}: AoiMapPickerProps) {
  return (
    <div className={`${heightClassName} w-full overflow-hidden rounded-2xl border border-border shadow-soft relative z-0`}>
      <MapContainer
        center={[20.5937, 78.9629]}
        zoom={5}
        className="h-full w-full"
        scrollWheelZoom={true}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <AoiDrawController
          bbox={bbox}
          onBboxChange={onBboxChange}
          flyTarget={flyTarget}
        />
      </MapContainer>
    </div>
  );
}
