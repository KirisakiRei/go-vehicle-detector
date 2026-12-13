import { z } from "zod";
import type { CountingZone, DirectionMode, NormalizedPoint } from "../types/domain";
import type { Locale } from "./i18n";

const MIN_SEGMENT_LENGTH_SQ = 1e-6;

export function resolveDirectionMode(zone?: CountingZone | null): DirectionMode {
  if (zone?.lanes && zone.lanes.length > 0) {
    const hasIn = zone.lanes.some((l) => l.direction === "in");
    const hasOut = zone.lanes.some((l) => l.direction === "out");
    if (hasIn && hasOut) return "both";
    if (hasOut) return "out";
    return "in";
  }
  if (
    zone?.direction_mode === "in" ||
    zone?.direction_mode === "out" ||
    zone?.direction_mode === "both"
  ) {
    return zone.direction_mode;
  }
  return "both";
}

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

export function roundNormalized(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(clampUnit(value) * factor) / factor;
}

export function pixelToNormalized(
  px: number,
  py: number,
  width: number,
  height: number,
): NormalizedPoint {
  if (width <= 0 || height <= 0) {
    throw new Error("container width and height must be positive");
  }
  return {
    x: roundNormalized(px / width),
    y: roundNormalized(py / height),
  };
}

export function normalizedToPixel(
  point: NormalizedPoint,
  width: number,
  height: number,
): { x: number; y: number } {
  if (width <= 0 || height <= 0) {
    throw new Error("container width and height must be positive");
  }
  return {
    x: clampUnit(point.x) * width,
    y: clampUnit(point.y) * height,
  };
}

export const normalizedPointSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

const virtualLineSchema = z
  .tuple([normalizedPointSchema, normalizedPointSchema])
  .refine(([a, b]) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return dx * dx + dy * dy >= MIN_SEGMENT_LENGTH_SQ;
  }, "LINE_TOO_SHORT");

export const countingBranchSchema = z.object({
  id: z.string().trim().min(1, "LANE_NAME_REQUIRED"),
  label: z.string().trim().min(1, "LANE_NAME_REQUIRED"),
  color: z.string().trim().min(1),
  line: virtualLineSchema,
});

export const countingLaneSchema = z.object({
  id: z.string().trim().min(1, "LANE_NAME_REQUIRED"),
  label: z.string().trim().min(1, "LANE_NAME_REQUIRED"),
  direction: z.enum(["in", "out"]),
  color: z.string().trim().min(1),
  entry_line: virtualLineSchema,
  exit_line: virtualLineSchema,
});

export const countingZoneSchema = z.object({
  entry_line: virtualLineSchema,
  exit_line: virtualLineSchema,
  in_direction: z.enum(["entry_to_exit", "exit_to_entry"]),
  direction_mode: z.enum(["in", "out", "both"]).optional(),
  show_lines_overlay: z.boolean().optional(),
  branches: z
    .array(countingBranchSchema)
    .max(6, "MAX_LANES_EXCEEDED")
    .refine((items) => {
      const ids = new Set(items.map((item) => item.id.toLowerCase()));
      return ids.size === items.length;
    }, "DUPLICATE_LANE_NAME")
    .optional(),
  lanes: z
    .array(countingLaneSchema)
    .max(6, "MAX_LANES_EXCEEDED")
    .refine((items) => {
      const ids = new Set(items.map((item) => item.id.toLowerCase()));
      return ids.size === items.length;
    }, "DUPLICATE_LANE_NAME")
    .optional(),
});

export const roiPolygonSchema = z
  .array(normalizedPointSchema)
  .refine(
    (points) => points.length === 0 || points.length >= 3,
    "AREA_MIN_POINTS",
  );

function formatGeometryErrorCode(code: string | undefined, locale: Locale): string {
  const id = locale === "id";
  switch (code) {
    case "LINE_TOO_SHORT":
      return id
        ? "Pastikan setiap garis hitung memiliki dua titik yang terpisah."
        : "Make sure every counting line has two separate points.";
    case "AREA_MIN_POINTS":
      return id
        ? "Area deteksi minimal memiliki 3 titik, atau hapus untuk memakai seluruh layar."
        : "Detection area needs at least 3 points, or clear it to use the full frame.";
    case "LANE_NAME_REQUIRED":
      return id ? "Setiap jalur harus memiliki nama." : "Each lane needs a name.";
    case "MAX_LANES_EXCEEDED":
      return id ? "Maksimal 6 jalur yang dapat digunakan." : "Maximum 6 lanes are supported.";
    case "DUPLICATE_LANE_NAME":
      return id
        ? "Nama setiap jalur harus berbeda."
        : "Each lane must have a different name.";
    default:
      return id
        ? "Periksa kembali garis hitung dan area deteksi."
        : "Check the counting lines and detection area.";
  }
}

export function validateCalibrationGeometry(
  roiPolygon: NormalizedPoint[],
  countingZone: CountingZone,
  locale: Locale = "en",
): string | null {
  const roiResult = roiPolygonSchema.safeParse(roiPolygon);
  if (!roiResult.success) {
    return formatGeometryErrorCode(roiResult.error.issues[0]?.message, locale);
  }

  const zoneResult = countingZoneSchema.safeParse(countingZone);
  if (!zoneResult.success) {
    return formatGeometryErrorCode(zoneResult.error.issues[0]?.message, locale);
  }

  return null;
}
