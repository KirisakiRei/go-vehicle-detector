import { resolveDirectionMode } from "../../../lib/geometry";
import type { CountingZone, NormalizedPoint } from "../../../types/domain";

interface ZoneOverlaySvgProps {
  countingZone: CountingZone;
  /** Slightly thicker stroke for compact 16:9 preview frames (e.g. dashboard rail). */
  compact?: boolean;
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
export function ZoneOverlaySvg({ countingZone, compact = false }: ZoneOverlaySvgProps) {
  const linesToRender: Array<{
    key: string;
    segment: [NormalizedPoint, NormalizedPoint];
    color: string;
  }> = [];

  if (countingZone.branches && countingZone.branches.length > 0) {
    for (const branch of countingZone.branches) {
      linesToRender.push({
        key: branch.id,
        segment: branch.line,
        color: branch.color || "#10b981",
      });
    }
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

  const haloWidth = compact ? 10 : 7;
  const lineWidth = compact ? 6 : 4;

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
              stroke="rgba(11, 19, 36, 0.55)"
              strokeWidth={haloWidth}
              strokeLinecap="round"
            />
            <line
              x1={s0.x}
              y1={s0.y}
              x2={s1.x}
              y2={s1.y}
              stroke={color}
              strokeWidth={lineWidth}
              strokeLinecap="round"
            />
          </g>
        );
      })}
    </svg>
  );
}
