import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number, decimals = 2) {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
}

export function formatTaskName(taskType: string): string {
  switch (taskType) {
    case "SINGLE_IMAGE_ANALYSIS":
      return "Single Raster Profiling";
    case "CHANGE_DETECTION":
      return "Bi-Temporal Change Detection";
    case "OPTICAL_SAR_ANALYSIS":
      return "Optical + SAR Microwave Fusion";
    case "CROSS_SENSOR":
      return "Cross-Sensor Intelligence";
    case "OBJECT_LOCALIZATION":
      return "Object Grounding & Localization";
    case "VISUAL_QUESTION_ANSWERING":
      return "Visual Question Answering (VQA)";
    case "GENERAL_IMAGE_ANALYSIS":
      return "General Satellite Intelligence";
    default:
      return taskType.replace(/_/g, " ");
  }
}

export const DIFFERENCE_MAP_TOOLTIP =
  "Shows how much each pixel changed between the two dates. Red = large change, blue = little change. Not a temperature map.";

export function isDifferenceMapEvidence(
  title?: string,
  layerType?: string,
  taskType?: string
): boolean {
  const lower = (title || "").toLowerCase();
  if (lower.includes("attention") || lower.includes("grounding")) {
    return false;
  }
  if (
    lower.includes("difference map") ||
    lower.includes("dissimilarity") ||
    lower.includes("discrepancy") ||
    lower.includes("change heatmap")
  ) {
    return true;
  }
  return layerType === "heatmap" && taskType !== "VISUAL_QUESTION_ANSWERING";
}

export function formatEvidenceTitle(
  title: string,
  layerType?: string,
  taskType?: string
): string {
  const lower = (title || "").toLowerCase();
  if (lower.includes("grounding heatmap") || (lower.includes("attention") && lower.includes("heatmap"))) {
    return "Visual Evidence & Query Attention map";
  }
  if (lower.includes("discrepancy heatmap")) {
    return "Cross-Modality Difference map";
  }
  if (lower.includes("dissimilarity heatmap") || lower.includes("change heatmap")) {
    return "Difference map (change intensity, 1 - SSIM)";
  }
  if (isDifferenceMapEvidence(title, layerType, taskType) && lower.includes("heatmap")) {
    return "Difference map";
  }
  return title;
}

export function formatEvidenceChipLabel(
  title: string,
  layerType?: string,
  taskType?: string
): string {
  if (isDifferenceMapEvidence(title, layerType, taskType)) {
    return "Difference map";
  }
  const formatted = formatEvidenceTitle(title, layerType, taskType);
  if (formatted.toLowerCase().includes("attention map")) {
    return "Attention map";
  }
  return `${formatted.split(" ")[0]} Overlay`;
}
