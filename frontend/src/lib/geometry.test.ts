import { describe, expect, it } from "vitest";
import type { CountingLane, CountingZone } from "../types/domain";
import {
  clampUnit,
  normalizedToPixel,
  pixelToNormalized,
  resolveDirectionMode,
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
    expect(degenerateLine).toMatch(/two separate points/i);
  });

  it("validates independent multi-lane pairs and derives direction_mode", () => {
    const laneIn: CountingLane = {
      id: "gate_in",
      label: "Gate IN",
      direction: "in",
      color: "#10b981",
      entry_line: [
        { x: 0.1, y: 0.4 },
        { x: 0.45, y: 0.4 },
      ],
      exit_line: [
        { x: 0.1, y: 0.7 },
        { x: 0.45, y: 0.7 },
      ],
    };
    const laneOut: CountingLane = {
      id: "gate_out",
      label: "Gate OUT",
      direction: "out",
      color: "#f59e0b",
      entry_line: [
        { x: 0.55, y: 0.7 },
        { x: 0.9, y: 0.7 },
      ],
      exit_line: [
        { x: 0.55, y: 0.4 },
        { x: 0.9, y: 0.4 },
      ],
    };
    const zone: CountingZone = {
      entry_line: [
        { x: 0.1, y: 0.4 },
        { x: 0.9, y: 0.4 },
      ],
      exit_line: [
        { x: 0.1, y: 0.7 },
        { x: 0.9, y: 0.7 },
      ],
      in_direction: "entry_to_exit",
      lanes: [laneIn, laneOut],
    };

    expect(validateCalibrationGeometry([], zone)).toBeNull();
    expect(resolveDirectionMode(zone)).toBe("both");
    expect(resolveDirectionMode({ ...zone, lanes: [laneIn] })).toBe("in");
    expect(resolveDirectionMode({ ...zone, lanes: [laneOut] })).toBe("out");

    const dup = validateCalibrationGeometry([], {
      ...zone,
      lanes: [laneIn, { ...laneOut, id: "GATE_IN" }],
    });
    expect(dup).toMatch(/different name/i);
  });
});
