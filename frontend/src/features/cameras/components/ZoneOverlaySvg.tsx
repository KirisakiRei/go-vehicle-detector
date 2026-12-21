import { resolveDirectionMode } from "../../../lib/geometry";
import type { CountingZone, NormalizedPoint } from "../../../types/domain";

interface ZoneOverlaySvgProps {
  countingZone: CountingZone;
  /** Slightly thicker stroke for compact 16:9 preview frames (e.g. dashboard rail or multi-view wall). */
  compact?: boolean;
  /** Render only the 2nd (counting/exit) line in standard 2-line mode for clean multi-camera wall feeds. */
  exitOnly?: boolean;
  /** Briefly highlights the counting line when a vehicle crossing increments the camera count. */
  flash?: boolean;
}

const SVG_W = 1600;
const SVG_H = 900;

function toSvg(pt: NormalizedPoint) {
  return { x: pt.x * SVG_W, y: pt.y * SVG_H };
}

/**
 * Clean read-only overlay rendering only the active trigger counting line(s)
 * (1 line for one-way gates, 2 lines for two-way gates, or each branch line in multi-branch mode;
 * no ROI box or text labels).
 */
export function ZoneOverlaySvg({
  countingZone,
  compact = false,
  exitOnly = false,
  flash = false,
}: ZoneOverlaySvgProps) {
  const linesToRender: Array<{
    key: string;
    segment: [NormalizedPoint, NormalizedPoint];
    color: string;
  }> = [];

  if (countingZone.lanes && countingZone.lanes.length > 0) {
    for (const lane of countingZone.lanes) {
      linesToRender.push({
        key: `lane-${lane.id}`,
        segment: lane.exit_line,
        color: lane.color || (lane.direction === "out" ? "#f59e0b" : "#10b981"),
      });
    }
  } else if (countingZone.branches && countingZone.branches.length > 0) {
    for (const branch of countingZone.branches) {
      linesToRender.push({
        key: branch.id,
        segment: branch.line,
        color: branch.color || "#10b981",
      });
    }
  } else if (exitOnly) {
    const mode = resolveDirectionMode(countingZone);
    const entryToExit = countingZone.in_direction === "entry_to_exit";
    const secondLine = entryToExit ? countingZone.exit_line : countingZone.entry_line;
    linesToRender.push({
      key: "counting-line",
      segment: secondLine,
      color: mode === "out" ? "#f59e0b" : "#10b981",
    });
  } else {
    const mode = resolveDirectionMode(countingZone);
    const entryToExit = countingZone.in_direction === "entry_to_exit";
    const inTriggerLine = entryToExit ? countingZone.exit_line : countingZone.entry_line;
    const outTriggerLine = entryToExit ? countingZone.entry_line : countingZone.exit_line;

    if (mode === "in" || mode === "both") {
      linesToRender.push({ key: "in", segment: inTriggerLine, color: "#10b981" });
    }
    if (mode === "out" || mode === "both") {
      linesToRender.push({ key: "out", segment: outTriggerLine, color: "#f59e0b" });
    }
  }

  const haloWidth = (compact ? 11 : 7) + (flash ? 6 : 0);
  const lineWidth = (compact ? 6 : 4) + (flash ? 3 : 0);

  return (
    <svg
      viewBox={`0 0 ${SVG_W} ${SVG_H}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      data-testid="counting-lines-overlay"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {linesToRender.map(({ key, segment, color }) => {
        const s0 = toSvg(segment[0]);
        const s1 = toSvg(segment[1]);
        return (
          <g key={key}>
            <line
              x1={s0.x}
              y1={s0.y}
              x2={s1.x}
              y2={s1.y}
              stroke={flash ? "rgba(16, 185, 129, 0.55)" : "rgba(11, 19, 36, 0.55)"}
              strokeWidth={haloWidth}
              strokeLinecap="round"
            />
            <line
              x1={s0.x}
              y1={s0.y}
              x2={s1.x}
              y2={s1.y}
              stroke={flash ? "#6ee7b7" : color}
              strokeWidth={lineWidth}
              strokeLinecap="round"
            />
          </g>
        );
      })}
    </svg>
  );
}
