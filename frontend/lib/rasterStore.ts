import { ImageMetadata } from "@/types";

export type RasterSlot = "primary" | "secondary";

export interface RasterSlotState {
  primary: ImageMetadata | null;
  secondary: ImageMetadata | null;
}

export type SlotAction =
  | { type: "SET_SLOT"; slot: RasterSlot; image: ImageMetadata }
  | { type: "CLEAR_SLOT"; slot: RasterSlot }
  | { type: "CLEAR_ALL" };

export const RASTER_SLOTS_STORAGE_KEY = "satquery_raster_slots_v1";

export function createEmptySlotState(): RasterSlotState {
  return { primary: null, secondary: null };
}

/**
 * Determine which slot an import should target.
 * - If explicitSlot is provided, use it.
 * - If Primary is empty -> "primary".
 * - If Primary is filled and Secondary is empty -> "secondary".
 * - If both are filled -> "confirm_replace" (never silently overwrite).
 */
export function resolveTargetSlot(
  state: RasterSlotState,
  explicitSlot?: RasterSlot
): RasterSlot | "confirm_replace" {
  if (explicitSlot) return explicitSlot;
  if (!state.primary) return "primary";
  if (!state.secondary) return "secondary";
  return "confirm_replace";
}

/** Pure reducer that guarantees modifying one slot never clears the other. */
export function applySlotAction(state: RasterSlotState, action: SlotAction): RasterSlotState {
  switch (action.type) {
    case "SET_SLOT":
      return action.slot === "primary"
        ? { ...state, primary: action.image }
        : { ...state, secondary: action.image };
    case "CLEAR_SLOT":
      return action.slot === "primary"
        ? { ...state, primary: null }
        : { ...state, secondary: null };
    case "CLEAR_ALL":
      return createEmptySlotState();
  }
}

export function loadRasterSlots(): RasterSlotState {
  if (typeof window === "undefined") return createEmptySlotState();
  try {
    const raw = window.sessionStorage.getItem(RASTER_SLOTS_STORAGE_KEY);
    if (!raw) return createEmptySlotState();
    const parsed = JSON.parse(raw) as Partial<RasterSlotState>;
    return {
      primary: parsed.primary ?? null,
      secondary: parsed.secondary ?? null,
    };
  } catch {
    return createEmptySlotState();
  }
}

export function saveRasterSlots(state: RasterSlotState): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(RASTER_SLOTS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function clearRasterSlots(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(RASTER_SLOTS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function isTooSmallForChange(img: ImageMetadata | null): boolean {
  if (!img) return false;
  return (img.width || 0) < 64 || (img.height || 0) < 64;
}

/** Compute intersection-over-union style overlap fraction relative to Primary's bbox. */
function bboxOverlapFraction(a: number[], b: number[]): number {
  const ix1 = Math.max(a[0], b[0]);
  const iy1 = Math.max(a[1], b[1]);
  const ix2 = Math.min(a[2], b[2]);
  const iy2 = Math.min(a[3], b[3]);
  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const interArea = iw * ih;
  const primaryArea = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
  if (primaryArea <= 0) return 0;
  return interArea / primaryArea;
}

/** Return plain-English compatibility warnings when Primary and Secondary differ. */
export function computeRasterCompatibilityWarnings(
  primary: ImageMetadata | null,
  secondary: ImageMetadata | null
): string[] {
  if (!primary || !secondary) return [];
  const warnings: string[] = [];

  if (primary.crs && secondary.crs && primary.crs !== secondary.crs) {
    warnings.push(
      `Different CRS (${primary.crs} vs ${secondary.crs}). The pipeline will reproject Date 2 onto Primary's grid.`
    );
  }

  if (
    typeof primary.gsd_m === "number" &&
    typeof secondary.gsd_m === "number" &&
    Math.abs(primary.gsd_m - secondary.gsd_m) > 0.1
  ) {
    warnings.push(
      `Different pixel size (${primary.gsd_m} m vs ${secondary.gsd_m} m). The pipeline will resample Date 2 onto Primary's grid.`
    );
  }

  if (primary.bounds?.length === 4 && secondary.bounds?.length === 4) {
    const overlap = bboxOverlapFraction(primary.bounds, secondary.bounds);
    if (overlap < 0.9) {
      warnings.push(
        `Footprint overlap is ${(overlap * 100).toFixed(0)}% (< 90%). The pipeline will reproject onto Primary's grid.`
      );
    }
  }

  return warnings;
}
