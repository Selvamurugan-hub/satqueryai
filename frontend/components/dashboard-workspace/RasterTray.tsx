"use client";

import React, { useRef, useState } from "react";
import { Plus, Route, UploadCloud, X, Loader2 } from "lucide-react";
import { ImageMetadata } from "@/types";
import { uploadImage } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";

export const MAX_RASTER_BYTES = 50 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".png", ".jpg", ".jpeg", ".tif", ".tiff"];

export function validateRasterFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasValidExt) {
    return "Unsupported format. Use PNG, JPG, TIFF or GeoTIFF.";
  }
  if (file.size > MAX_RASTER_BYTES) {
    return "File exceeds the 50 MB limit.";
  }
  return null;
}

interface RasterTrayProps {
  primaryRaster: ImageMetadata | null;
  secondaryRaster: ImageMetadata | null;
  primaryModality: "OPTICAL" | "SAR" | "MULTISPECTRAL";
  secondaryModality: "OPTICAL" | "SAR" | "MULTISPECTRAL";
  onPrimaryModalityChange: (m: "OPTICAL" | "SAR" | "MULTISPECTRAL") => void;
  onSecondaryModalityChange: (m: "OPTICAL" | "SAR" | "MULTISPECTRAL") => void;
  onPrimaryUploaded: (img: ImageMetadata) => void;
  onSecondaryUploaded: (img: ImageMetadata) => void;
  onPrimaryRemoved: () => void;
  onSecondaryRemoved: () => void;
  taskOverride: string;
  onTaskOverrideChange: (task: string) => void;
  uploadingSlot: "primary" | "secondary" | null;
  onUploadFile: (file: File, slot: "primary" | "secondary") => Promise<void>;
  disabled?: boolean;
}

export function RasterTray({
  primaryRaster,
  secondaryRaster,
  primaryModality,
  secondaryModality,
  onPrimaryModalityChange,
  onSecondaryModalityChange,
  onPrimaryRemoved,
  onSecondaryRemoved,
  taskOverride,
  onTaskOverrideChange,
  uploadingSlot,
  onUploadFile,
  disabled = false,
}: RasterTrayProps) {
  const { t } = useLanguage();
  const primaryInputRef = useRef<HTMLInputElement>(null);
  const secondaryInputRef = useRef<HTMLInputElement>(null);

  const handleFileInput = async (
    e: React.ChangeEvent<HTMLInputElement>,
    slot: "primary" | "secondary"
  ) => {
    const file = e.target.files?.[0];
    if (file) {
      await onUploadFile(file, slot);
    }
    e.target.value = "";
  };

  const renderTile = (
    slot: "primary" | "secondary",
    raster: ImageMetadata | null,
    modality: "OPTICAL" | "SAR" | "MULTISPECTRAL",
    onModalityChange: (m: "OPTICAL" | "SAR" | "MULTISPECTRAL") => void,
    onRemove: () => void,
    inputRef: React.RefObject<HTMLInputElement>
  ) => {
    const isUploading = uploadingSlot === slot;
    const title = slot === "primary" ? t("ws.primary") : t("ws.secondary");
    const opticalLabel = slot === "primary" ? t("ws.optical_t1") : t("ws.optical_t2");

    if (!raster) {
      return (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || isUploading}
          className="flex h-[54px] items-center justify-center gap-1.5 rounded-lg border border-dashed border-border bg-background px-2.5 text-[12px] font-normal text-muted-foreground hover:border-primary/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors motion-reduce:transition-none disabled:opacity-50"
        >
          {isUploading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              <span>{t("ws.uploading")}</span>
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" />
              <span>{slot === "primary" ? t("ws.add_primary") : t("ws.add_secondary")}</span>
            </>
          )}
        </button>
      );
    }

    const activeModality = raster.modality || modality;

    return (
      <div className="flex h-[54px] items-center gap-2 rounded-lg border border-border bg-background px-2 py-1.5 min-w-0">
        <div className="h-8 w-10 flex-shrink-0 overflow-hidden rounded-[6px] border border-border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={raster.url}
            alt={`${title} raster`}
            className="h-full w-full object-cover"
          />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[12px] font-medium text-foreground truncate">
              {title}
            </span>
            <button
              type="button"
              onClick={onRemove}
              disabled={disabled}
              aria-label={`Remove ${title.toLowerCase()} raster`}
              className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <select
            aria-label={`${title} raster type`}
            value={activeModality}
            onChange={(e) =>
              onModalityChange(e.target.value as "OPTICAL" | "SAR" | "MULTISPECTRAL")
            }
            disabled={disabled}
            className="mt-0.5 max-w-full rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring cursor-pointer"
          >
            <option value="OPTICAL">{opticalLabel}</option>
            <option value="SAR">{t("ws.sar")}</option>
            <option value="MULTISPECTRAL">{t("ws.multispectral")}</option>
          </select>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Top row: Rasters label + Autonomous router pill */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-foreground">{t("ws.rasters")}</span>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[12px] font-normal text-foreground">
          <Route className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
          <select
            aria-label={t("ws.router_auto")}
            value={taskOverride}
            onChange={(e) => onTaskOverrideChange(e.target.value)}
            disabled={disabled}
            className="bg-transparent text-[12px] font-normal text-foreground focus:outline-none cursor-pointer"
          >
            <option value="" className="bg-popover text-popover-foreground">
              {t("ws.router_auto")}
            </option>
            <option value="CHANGE_DETECTION" className="bg-popover text-popover-foreground">
              {t("ws.router_change")}
            </option>
            <option value="OPTICAL_SAR_ANALYSIS" className="bg-popover text-popover-foreground">
              {t("ws.router_optical_sar")}
            </option>
            <option value="CROSS_SENSOR" className="bg-popover text-popover-foreground">
              {t("ws.router_cross_sensor")}
            </option>
            <option value="SINGLE_IMAGE_ANALYSIS" className="bg-popover text-popover-foreground">
              {t("ws.router_single")}
            </option>
            <option value="OBJECT_LOCALIZATION" className="bg-popover text-popover-foreground">
              {t("ws.router_localization")}
            </option>
            <option value="VISUAL_QUESTION_ANSWERING" className="bg-popover text-popover-foreground">
              {t("ws.router_vqa")}
            </option>
          </select>
        </div>
      </div>

      {/* Two compact tiles side-by-side */}
      <div className="grid grid-cols-2 gap-2">
        {renderTile(
          "primary",
          primaryRaster,
          primaryModality,
          onPrimaryModalityChange,
          onPrimaryRemoved,
          primaryInputRef
        )}
        {renderTile(
          "secondary",
          secondaryRaster,
          secondaryModality,
          onSecondaryModalityChange,
          onSecondaryRemoved,
          secondaryInputRef
        )}
      </div>

      {/* Slim dashed drop strip */}
      <button
        type="button"
        onClick={() => {
          if (!primaryRaster) primaryInputRef.current?.click();
          else secondaryInputRef.current?.click();
        }}
        disabled={disabled || uploadingSlot !== null}
        className="flex w-full items-center gap-2 rounded-lg border border-dashed border-border bg-background/60 px-3 py-2 text-left text-[11px] font-normal text-muted-foreground hover:border-primary/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors motion-reduce:transition-none"
      >
        <UploadCloud className="h-3.5 w-3.5 text-primary flex-shrink-0" />
        <span>{t("ws.drop_hint")}</span>
      </button>

      <input
        ref={primaryInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.tif,.tiff"
        className="hidden"
        onChange={(e) => handleFileInput(e, "primary")}
      />
      <input
        ref={secondaryInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.tif,.tiff"
        className="hidden"
        onChange={(e) => handleFileInput(e, "secondary")}
      />
    </div>
  );
}
