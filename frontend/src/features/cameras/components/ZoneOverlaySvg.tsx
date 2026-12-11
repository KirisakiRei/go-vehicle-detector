import { resolveDirectionMode } from "../../../lib/geometry";
import type { CountingZone, NormalizedPoint } from "../../../types/domain";

interface ZoneOverlaySvgProps {
  roiPolygon: NormalizedPoint[];
  countingZone: CountingZone;
}

const SVG_W = 1600;
const SVG_H = 900;

interface SvgPoint {
  x: number;
  y: number;
}

function toSvg(pt: NormalizedPoint): SvgPoint {
  return { x: pt.x * SVG_W, y: pt.y * SVG_H };
}

function buildArrow(from: SvgPoint, to: SvgPoint, lateralOffset: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) {
    return { start: from, end: to };
  }
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy * lateralOffset;
  const ny = ux * lateralOffset;
  const inset = Math.min(24, len * 0.16);
  return {
    start: { x: from.x + ux * inset + nx, y: from.y + uy * inset + ny },
    end: { x: to.x - ux * inset + nx, y: to.y - uy * inset + ny },
  };
}

/**
 * Read-only vector overlay showing the camera's normalized ROI polygon and counting lines
 * directly over the live 16:9 WebRTC stream without aspect distortion.
 */
export function ZoneOverlaySvg({ roiPolygon, countingZone }: ZoneOverlaySvgProps) {
  const [e0, e1] = countingZone.entry_line;
  const [x0, x1] = countingZone.exit_line;
  const se0 = toSvg(e0);
  const se1 = toSvg(e1);
  const sx0 = toSvg(x0);
  const sx1 = toSvg(x1);

  const entryMid = { x: (se0.x + se1.x) / 2, y: (se0.y + se1.y) / 2 };
  const exitMid = { x: (sx0.x + sx1.x) / 2, y: (sx0.y + sx1.y) / 2 };
  const inOrigin = countingZone.in_direction === "entry_to_exit" ? entryMid : exitMid;
  const inTarget = countingZone.in_direction === "entry_to_exit" ? exitMid : entryMid;
  const mode = resolveDirectionMode(countingZone);
  const lateralOffset = mode === "both" ? 26 : 0;

  const inArrow = buildArrow(inOrigin, inTarget, -lateralOffset);
  const outArrow = buildArrow(inTarget, inOrigin, -lateralOffset);

  const roiPointsAttr = roiPolygon
    .map((pt) => {
      const p = toSvg(pt);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${SVG_W} ${SVG_H}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      <defs>
        <marker
          id="live-in-arrow"
          viewBox="0 0 22 22"
          refX="17"
          refY="11"
          markerWidth="20"
          markerHeight="20"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M 3 3.5 L 19 11 L 3 18.5 L 7.2 11 z" fill="#34d399" />
        </marker>
        <marker
          id="live-out-arrow"
          viewBox="0 0 22 22"
          refX="17"
          refY="11"
          markerWidth="20"
          markerHeight="20"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M 3 3.5 L 19 11 L 3 18.5 L 7.2 11 z" fill="#fbbf24" />
        </marker>
      </defs>

      {roiPolygon.length >= 3 && (
        <polygon
          points={roiPointsAttr}
          fill="rgba(56, 189, 248, 0.06)"
          stroke="rgba(56, 189, 248, 0.72)"
          strokeWidth="2.2"
          strokeDasharray="12 8"
          strokeLinejoin="round"
        />
      )}

      <line
        x1={se0.x}
        y1={se0.y}
        x2={se1.x}
        y2={se1.y}
        stroke="rgba(11, 19, 36, 0.55)"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <line
        x1={se0.x}
        y1={se0.y}
        x2={se1.x}
        y2={se1.y}
        stroke="#f59e0b"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx={se0.x} cy={se0.y} r="6.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />
      <circle cx={se1.x} cy={se1.y} r="6.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />

      <line
        x1={sx0.x}
        y1={sx0.y}
        x2={sx1.x}
        y2={sx1.y}
        stroke="rgba(11, 19, 36, 0.55)"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <line
        x1={sx0.x}
        y1={sx0.y}
        x2={sx1.x}
        y2={sx1.y}
        stroke="#10b981"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx={sx0.x} cy={sx0.y} r="6.5" fill="#10b981" stroke="#ffffff" strokeWidth="2" />
      <circle cx={sx1.x} cy={sx1.y} r="6.5" fill="#10b981" stroke="#ffffff" strokeWidth="2" />

      {(mode === "in" || mode === "both") && (
        <line
          x1={inArrow.start.x}
          y1={inArrow.start.y}
          x2={inArrow.end.x}
          y2={inArrow.end.y}
          stroke="rgba(52, 211, 153, 0.9)"
          strokeWidth="3"
          strokeDasharray="10 8"
          strokeLinecap="round"
          markerEnd="url(#live-in-arrow)"
        />
      )}

      {(mode === "out" || mode === "both") && (
        <line
          x1={outArrow.start.x}
          y1={outArrow.start.y}
          x2={outArrow.end.x}
          y2={outArrow.end.y}
          stroke="rgba(251, 191, 36, 0.92)"
          strokeWidth="3"
          strokeDasharray="10 8"
          strokeLinecap="round"
          markerEnd="url(#live-out-arrow)"
        />
      )}
    </svg>
  );
}
