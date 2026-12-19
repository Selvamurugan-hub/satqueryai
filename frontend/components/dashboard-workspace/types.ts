import { AnalysisResponse, BoundingBox, ImageMetadata } from "@/types";

export interface WorkspaceMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  analysis?: AnalysisResponse;
  error?: boolean;
  retryQuery?: string;
}

export type CanvasViewMode = "swipe" | "change_map" | "side_by_side" | "sar";

export interface WorkspaceMetrics {
  changedAreaLabel?: string;
  changedArea: string;
  lossLabel?: string;
  lossHectares: string;
  confidence: string;
  latency: string;
}

export interface CanvasRegion {
  id: number;
  label: string;
  pct: string;
  areaText: string;
  box: [number, number, number, number];
  confidence?: number;
}

export function extractWorkspaceMetrics(analysis: AnalysisResponse | null): WorkspaceMetrics {
  if (!analysis) {
    return {
      changedArea: "—",
      lossHectares: "—",
      confidence: "—",
      latency: "—",
    };
  }

  const stats = analysis.statistics || {};
  const breakdown = stats.breakdown || {};

  const rawChangedHa =
    stats.hectares_available === false
      ? null
      : (stats.total_changed_hectares ?? stats.changed_area_ha ?? null);

  const rawChangedPct =
    stats.total_change_percentage ??
    stats.changed_area_pct ??
    stats.total_coverage_pct ??
    stats.water_area_pct ??
    stats.vegetation_pct ??
    breakdown.structural_or_urban_change_pct;

  const changedArea =
    typeof rawChangedHa === "number" && Number.isFinite(rawChangedHa)
      ? `${rawChangedHa.toFixed(1)} ha`
      : typeof rawChangedPct === "number" && Number.isFinite(rawChangedPct)
        ? `${rawChangedPct.toFixed(1)}%`
        : "—";

  const rawLossHa =
    stats.hectares_available === false
      ? null
      : (stats.total_changed_hectares ??
        stats.vegetation_loss_hectares ??
        stats.loss_hectares ??
        stats.vegetation_loss_ha ??
        stats.changed_area_ha ??
        stats.target_area_hectares ??
        stats.water_area_hectares ??
        stats.vegetation_area_hectares ??
        stats.total_area_hectares ??
        stats.total_area_ha ??
        stats.area_ha);

  const lossHectares =
    typeof rawLossHa === "number" && Number.isFinite(rawLossHa)
      ? `${Math.round(rawLossHa)} ha`
      : stats.hectares_available === false
        ? "Hectares unavailable"
        : typeof breakdown.vegetation_loss_pct === "number"
          ? `${breakdown.vegetation_loss_pct.toFixed(1)}%`
          : "—";

  const rawConf = analysis.confidence;
  const confidence =
    typeof rawConf === "number" && Number.isFinite(rawConf)
      ? `${Math.round(rawConf <= 1 ? rawConf * 100 : rawConf)}%`
      : "—";

  const rawLat = analysis.execution_summary?.execution_time_seconds;
  const latency =
    typeof rawLat === "number" && Number.isFinite(rawLat)
      ? `${rawLat.toFixed(1)}s`
      : "—";

  const isChangeTask =
    analysis.task_type === "CHANGE_DETECTION" || analysis.task_type === "CROSS_SENSOR";

  if (!isChangeTask) {
    const qLower = (analysis.user_query || "").toLowerCase();
    const targetCls = String(stats.target_class || "").toLowerCase();
    const isWater = targetCls.includes("water") || /water|river|lake|flood|paani|neeru|jal/.test(qLower);
    const isVeg = targetCls.includes("veg") || /veg|forest|tree|crop|ndvi/.test(qLower);
    const isBuilt = targetCls.includes("build") || /build|urban|struct/.test(qLower);

    const changedAreaLabel = isBuilt
      ? "Built-up area (ha)"
      : isWater
        ? "Water area (ha)"
        : isVeg
          ? "Vegetation area (ha)"
          : "Target area (ha)";

    const singleHa = isBuilt
      ? (stats.target_area_hectares ?? stats.urban_area_hectares ?? null)
      : isWater
        ? (stats.target_area_hectares ?? stats.water_area_hectares ?? null)
        : isVeg
          ? (stats.target_area_hectares ?? stats.vegetation_area_hectares ?? null)
          : (stats.target_area_hectares ?? stats.total_area_hectares ?? null);

    const singlePct =
      stats.total_coverage_pct ??
      (isWater ? (stats.water_bodies_pct ?? stats.estimated_water_coverage_pct) : null) ??
      (isVeg ? (stats.vegetation_pct ?? stats.estimated_vegetation_coverage_pct) : null) ??
      (isBuilt ? stats.urban_structures_pct : null);

    const areaDisplay =
      typeof singleHa === "number" && Number.isFinite(singleHa)
        ? `${singleHa} ha`
        : typeof singlePct === "number" && Number.isFinite(singlePct)
          ? `${singlePct.toFixed(1)}%`
          : "—";

    const regionCount =
      analysis.bounding_boxes?.length ?? stats.detected_instances_count ?? 0;

    return {
      changedAreaLabel,
      changedArea: areaDisplay,
      lossLabel: "Regions",
      lossHectares: String(regionCount),
      confidence,
      latency,
    };
  }

  const queryIntent = String(stats.query_intent || "");
  const isUrbanChange = isChangeTask && queryIntent === "urban";
  const structuralDisplay =
    stats.hectares_available === false
      ? typeof breakdown.structural_or_urban_change_pct === "number"
        ? `${breakdown.structural_or_urban_change_pct.toFixed(1)}%`
        : lossHectares
      : typeof stats.structural_change_hectares === "number"
        ? `${Math.round(stats.structural_change_hectares)} ha`
        : lossHectares;

  return {
    changedAreaLabel: "Total change",
    changedArea,
    lossLabel: isUrbanChange ? "Structural/built-up change" : "Loss",
    lossHectares: isUrbanChange ? structuralDisplay : lossHectares,
    confidence,
    latency,
  };
}

export function mapBoundingBoxesToRegions(
  boxes: BoundingBox[] | undefined,
  image: ImageMetadata | null
): CanvasRegion[] {
  if (!boxes || boxes.length === 0) return [];
  const totalPixels =
    image && image.width > 0 && image.height > 0 ? image.width * image.height : 0;

  return boxes.map((b, idx) => {
    const [xmin, ymin, xmax, ymax] = b.box;
    const fallbackArea = Math.max(0, (xmax - xmin) * (ymax - ymin));
    const areaPx = b.area_pixels ?? fallbackArea;
    const pctNum = totalPixels > 0 ? (areaPx / totalPixels) * 100 : null;
    const gsd = image?.gsd_m ?? 10;
    const areaHa = (areaPx * gsd * gsd) / 10000;

    return {
      id: idx + 1,
      label: b.label || `Region ${idx + 1}`,
      pct: pctNum !== null && Number.isFinite(pctNum) ? `${pctNum.toFixed(1)}%` : "—",
      areaText: `${areaHa >= 1 ? areaHa.toFixed(1) + " ha" : areaPx.toLocaleString() + " px"}`,
      box: b.box,
      confidence: b.confidence,
    };
  });
}
