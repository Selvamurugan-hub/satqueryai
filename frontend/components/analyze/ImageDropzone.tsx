"use client";

import React, { useRef, useState } from "react";
import { UploadCloud, CheckCircle, AlertCircle, X, Layers, Image as ImageIcon } from "lucide-react";
import { ImageMetadata } from "@/types";
import { uploadImage } from "@/lib/api";
import { formatBytes } from "@/lib/utils";
import { useLanguage, type Language } from "@/lib/i18n";

const DROP_COPY: Record<Language, any> = {
  en: {
    replace: "Replace",
    remove: "Remove image",
    profiling: "Profiling raster & extracting bands...",
    clickUpload: "Click to upload or drag & drop",
    formats: "PNG, JPG, TIFF, GeoTIFF (Max 50MB)",
  },
  hi: {
    replace: "बदलें",
    remove: "छवि हटाएँ",
    profiling: "रास्टर का विश्लेषण और बैंड निकाले जा रहे हैं...",
    clickUpload: "अपलोड करने के लिए क्लिक करें या खींचकर छोड़ें",
    formats: "पीएनजी, जेपीजी, टिफ, जियो-टिफ (अधिकतम 50 एमबी)",
  },
  te: {
    replace: "మార్చండి",
    remove: "చిత్రాన్ని తొలగించండి",
    profiling: "రాస్టర్ విశ్లేషణ & బ్యాండ్ల సేకరణ...",
    clickUpload: "అప్‌లోడ్ చేయడానికి క్లిక్ చేయండి లేదా లాగి వదలండి",
    formats: "పీఎన్‌జీ, జేపీజీ, టిఫ్, జియో-టిఫ్ (గరిష్టం 50 ఎంబీ)",
  },
};

interface ImageDropzoneProps {
  label: string;
  sublabel: string;
  image: ImageMetadata | null;
  onImageUploaded: (img: ImageMetadata) => void;
  onImageRemoved: () => void;
  defaultModality?: "OPTICAL" | "SAR" | "MULTISPECTRAL";
  disabled?: boolean;
}

export function ImageDropzone({
  label,
  sublabel,
  image,
  onImageUploaded,
  onImageRemoved,
  defaultModality = "OPTICAL",
  disabled = false,
}: ImageDropzoneProps) {
  const { t, language } = useLanguage();
  const c = DROP_COPY[language];
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [modality, setModality] = useState<"OPTICAL" | "SAR" | "MULTISPECTRAL">(defaultModality);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    
    setError(null);
    setIsUploading(true);

    try {
      const res = await uploadImage(file, modality);
      onImageUploaded(res.image);
    } catch (err: any) {
      setError(err.message || "Failed to upload file.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (disabled || isUploading) return;
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;
    const file = files[0];

    setError(null);
    setIsUploading(true);

    try {
      const res = await uploadImage(file, modality);
      onImageUploaded(res.image);
    } catch (err: any) {
      setError(err.message || "Failed to upload file.");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="flex flex-col space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs font-bold text-foreground">{label}</span>
          <p className="text-[11px] text-muted-foreground">{sublabel}</p>
        </div>

        {/* Modality Selector */}
        {!image && (
          <select
            value={modality}
            onChange={(e) => setModality(e.target.value as any)}
            disabled={disabled || isUploading}
            className="rounded-lg bg-secondary border border-border px-2 py-0.5 text-[11px] font-mono text-primary font-semibold focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="OPTICAL">{t("ws.optical_t1")}</option>
            <option value="SAR">{t("ws.sar")}</option>
            <option value="MULTISPECTRAL">{t("ws.multispectral")}</option>
          </select>
        )}
      </div>

      {image ? (
        /* Uploaded Image Card */
        <div className="relative group rounded-xl border border-primary/40 bg-primary/5 p-3 overflow-hidden transition-all shadow-soft">
          <div className="flex items-center space-x-3">
            <div className="relative h-14 w-14 rounded-xl bg-slate-950 overflow-hidden flex-shrink-0 border border-border shadow-inner">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.url}
                alt={image.filename}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center space-x-1.5">
                <span className="text-xs font-bold text-foreground truncate">{image.filename}</span>
                <CheckCircle className="h-3.5 w-3.5 text-emerald-500 flex-shrink-0" />
              </div>
              <div className="flex items-center space-x-2 text-[10px] text-muted-foreground font-mono mt-0.5">
                <span>{image.width}×{image.height} px</span>
                <span>&bull;</span>
                <span>{image.channels} Bands</span>
                <span>&bull;</span>
                <span>{formatBytes(image.file_size_bytes)}</span>
              </div>
              <span className="inline-block mt-1 text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-primary/10 border border-primary/25 text-primary uppercase">
                {image.modality}
              </span>
            </div>

            <div className="flex flex-col space-y-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled}
                className="px-2 py-1 text-[10px] font-semibold text-primary hover:bg-primary/10 rounded-lg transition-colors"
                title={c.replace}
              >
                {c.replace}
              </button>
              <button
                type="button"
                onClick={onImageRemoved}
                disabled={disabled}
                className="p-1 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors flex items-center justify-center"
                title={c.remove}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Drag and Drop Zone */
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-all ${
            isUploading
              ? "border-primary bg-primary/5 cursor-wait"
              : "border-border hover:border-primary/60 hover:bg-primary/5 bg-secondary/30"
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".png,.jpg,.jpeg,.tif,.tiff,.geotiff"
            className="hidden"
            disabled={disabled || isUploading}
          />

          {isUploading ? (
            <div className="flex flex-col items-center space-y-2 py-2">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              <p className="text-xs text-primary font-semibold">{c.profiling}</p>
            </div>
          ) : (
            <div className="flex flex-col items-center space-y-1.5 py-1">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-card text-primary shadow-sm border border-border">
                <UploadCloud className="h-5 w-5" />
              </div>
              <p className="text-xs font-bold text-foreground">
                {c.clickUpload}
              </p>
              <p className="text-[10px] text-muted-foreground font-mono">
                {c.formats}
              </p>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-center space-x-1.5 text-[11px] text-red-500 font-medium">
          <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
