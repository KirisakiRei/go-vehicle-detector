import { z } from "zod";
import type { CountingZone, DirectionMode, NormalizedPoint } from "../types/domain";

const MIN_SEGMENT_LENGTH_SQ = 1e-6;

export function resolveDirectionMode(zone?: CountingZone | null): DirectionMode {
  if (zone?.direction_mode === "in" || zone?.direction_mode === "out" || zone?.direction_mode === "both") {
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
  }, "Virtual line endpoints must not coincide");

export const countingZoneSchema = z.object({
  entry_line: virtualLineSchema,
  exit_line: virtualLineSchema,
  in_direction: z.enum(["entry_to_exit", "exit_to_entry"]),
  direction_mode: z.enum(["in", "out", "both"]).optional(),
});

export const roiPolygonSchema = z
  .array(normalizedPointSchema)
  .refine(
    (points) => points.length === 0 || points.length >= 3,
    "ROI polygon must be empty or contain at least 3 points",
  );

export function validateCalibrationGeometry(
  roiPolygon: NormalizedPoint[],
  countingZone: CountingZone,
): string | null {
  const roiResult = roiPolygonSchema.safeParse(roiPolygon);
  if (!roiResult.success) {
    return roiResult.error.issues[0]?.message ?? "Invalid ROI polygon";
  }

  const zoneResult = countingZoneSchema.safeParse(countingZone);
  if (!zoneResult.success) {
    return zoneResult.error.issues[0]?.message ?? "Invalid counting zone";
  }

  return null;
}
