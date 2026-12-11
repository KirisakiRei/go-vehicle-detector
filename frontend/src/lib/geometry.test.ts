import { describe, expect, it } from "vitest";
import {
  clampUnit,
  normalizedToPixel,
  pixelToNormalized,
  validateCalibrationGeometry,
} from "./geometry";

describe("geometry helpers", () => {
  it("clamps values strictly within [0, 1]", () => {
    expect(clampUnit(-0.5)).toBe(0);
    expect(clampUnit(1.8)).toBe(1);
    expect(clampUnit(0.42)).toBe(0.42);
    expect(clampUnit(Number.NaN)).toBe(0);
  });

  it("round-trips pixel <-> normalized coordinates cleanly across container sizes", () => {
    const norm = pixelToNormalized(640, 360, 1280, 720);
    expect(norm).toEqual({ x: 0.5, y: 0.5 });

    const px = normalizedToPixel(norm, 1920, 1080);
    expect(px).toEqual({ x: 960, y: 540 });

    expect(pixelToNormalized(-50, 9999, 1280, 720)).toEqual({ x: 0, y: 1 });
  });

  it("validates double-line and ROI polygon geometry", () => {
    const valid = validateCalibrationGeometry(
      [
        { x: 0.1, y: 0.2 },
        { x: 0.9, y: 0.2 },
        { x: 0.9, y: 0.9 },
      ],
      {
        entry_line: [
          { x: 0.1, y: 0.55 },
          { x: 0.9, y: 0.55 },
        ],
        exit_line: [
          { x: 0.1, y: 0.68 },
          { x: 0.9, y: 0.68 },
        ],
        in_direction: "entry_to_exit",
      },
    );
    expect(valid).toBeNull();

    const twoPointRoi = validateCalibrationGeometry(
      [
        { x: 0.1, y: 0.2 },
        { x: 0.9, y: 0.9 },
      ],
      {
        entry_line: [
          { x: 0.1, y: 0.55 },
          { x: 0.9, y: 0.55 },
        ],
        exit_line: [
          { x: 0.1, y: 0.68 },
          { x: 0.9, y: 0.68 },
        ],
        in_direction: "entry_to_exit",
      },
    );
    expect(twoPointRoi).toMatch(/at least 3 points/i);

    const degenerateLine = validateCalibrationGeometry([], {
      entry_line: [
        { x: 0.5, y: 0.5 },
        { x: 0.5, y: 0.5 },
      ],
      exit_line: [
        { x: 0.1, y: 0.68 },
        { x: 0.9, y: 0.68 },
      ],
      in_direction: "entry_to_exit",
    });
    expect(degenerateLine).toMatch(/coincide/i);
  });
});
