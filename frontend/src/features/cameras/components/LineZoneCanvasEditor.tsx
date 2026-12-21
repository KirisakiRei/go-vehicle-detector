import { ArrowLeftRight, Radio, RotateCcw, Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent, type PointerEvent, type ReactNode } from "react";
import { Button } from "../../../components/ui/Button";
import { cn } from "../../../lib/cn";
import { pixelToNormalized, resolveDirectionMode } from "../../../lib/geometry";
import { useI18n } from "../../../lib/i18n";
import type { CountingZone, NormalizedPoint } from "../../../types/domain";
import { LiveStreamPlayer, type StreamState } from "./LiveStreamPlayer";

type DragHandle =
  | { kind: "entry"; index: 0 | 1 }
  | { kind: "exit"; index: 0 | 1 }
  | { kind: "branch"; branchIndex: number; index: 0 | 1 }
  | { kind: "lane_entry"; laneIndex: number; index: 0 | 1 }
  | { kind: "lane_exit"; laneIndex: number; index: 0 | 1 }
  | { kind: "roi"; index: number };

interface LineZoneCanvasEditorProps {
  webrtcUrl?: string;
  customMedia?: ReactNode;
  mediaBadgeLabel?: string;
  roiPolygon: NormalizedPoint[];
  countingZone: CountingZone;
  onChangeRoi: (next: NormalizedPoint[]) => void;
  onChangeZone: (next: CountingZone) => void;
}

const SVG_W = 1600;
const SVG_H = 900;

const DEFAULT_ROI: NormalizedPoint[] = [
  { x: 0.12, y: 0.2 },
  { x: 0.88, y: 0.2 },
  { x: 0.95, y: 0.95 },
  { x: 0.05, y: 0.95 },
];

interface SvgPoint {
  x: number;
  y: number;
}

function toSvg(pt: NormalizedPoint): SvgPoint {
  return { x: pt.x * SVG_W, y: pt.y * SVG_H };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isSameHandle(a: DragHandle | null, b: DragHandle): boolean {
  if (!a || a.kind !== b.kind) {
    return false;
  }
  if (a.kind === "branch" && b.kind === "branch") {
    return a.branchIndex === b.branchIndex && a.index === b.index;
  }
  if (
    (a.kind === "lane_entry" && b.kind === "lane_entry") ||
    (a.kind === "lane_exit" && b.kind === "lane_exit")
  ) {
    return a.laneIndex === b.laneIndex && a.index === b.index;
  }
  return a.index === b.index;
}

function buildArrowGeometry(from: SvgPoint, to: SvgPoint, lateralOffset: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) {
    return {
      start: from,
      end: to,
      mid: from,
    };
  }
  const ux = dx / len;
  const uy = dy / len;
  // Perpendicular normal so bidirectional arrows stay cleanly side-by-side at any line angle.
  const nx = -uy * lateralOffset;
  const ny = ux * lateralOffset;
  const inset = Math.min(26, len * 0.16);
  const start = { x: from.x + ux * inset + nx, y: from.y + uy * inset + ny };
  const end = { x: to.x - ux * inset + nx, y: to.y - uy * inset + ny };
  return {
    start,
    end,
    mid: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
  };
}

function buildCorridorPolygonPoints(e0: SvgPoint, e1: SvgPoint, x0: SvgPoint, x1: SvgPoint): string {
  const dot = (e1.x - e0.x) * (x1.x - x0.x) + (e1.y - e0.y) * (x1.y - x0.y);
  const ordered = dot >= 0 ? [e0, e1, x1, x0] : [e0, e1, x0, x1];
  return ordered.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
}

function pickLineBadgePosition(a: SvgPoint, b: SvgPoint): SvgPoint {
  const top = a.y <= b.y ? a : b;
  return {
    x: clamp(top.x, 76, SVG_W - 76),
    y: clamp(top.y - 30, 24, SVG_H - 24),
  };
}

export function LineZoneCanvasEditor({
  webrtcUrl,
  customMedia,
  mediaBadgeLabel,
  roiPolygon,
  countingZone,
  onChangeRoi,
  onChangeZone,
}: LineZoneCanvasEditorProps) {
  const { t } = useI18n();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [activeHandle, setActiveHandle] = useState<DragHandle | null>(null);
  const [hoveredHandle, setHoveredHandle] = useState<DragHandle | null>(null);
  const [referenceImageUrl, setReferenceImageUrl] = useState<string | null>(null);
  const [streamState, setStreamState] = useState<StreamState>("idle");

  const lanes = countingZone.lanes ?? [];
  const isMultiLane = lanes.length > 0;
  const branches = isMultiLane ? [] : (countingZone.branches ?? []);
  const isMultiBranch = branches.length > 0;

  function handleUploadReference(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setReferenceImageUrl((prev) => {
      if (prev) {
        URL.revokeObjectURL(prev);
      }
      return objectUrl;
    });
  }

  function handleClearSnapshot() {
    setReferenceImageUrl((prev) => {
      if (prev) {
        URL.revokeObjectURL(prev);
      }
      return null;
    });
  }

  function handlePointerDown(handle: DragHandle, event: PointerEvent<SVGGElement>) {
    if (activeHandle) {
      return;
    }
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setActiveHandle(handle);
  }

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    if (!activeHandle) {
      return;
    }
    const svg = svgRef.current;
    if (!svg) {
      return;
    }
    const bounds = svg.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) {
      return;
    }

    const nextPoint = pixelToNormalized(
      event.clientX - bounds.left,
      event.clientY - bounds.top,
      bounds.width,
      bounds.height,
    );

    if (activeHandle.kind === "entry") {
      const nextEntry: [NormalizedPoint, NormalizedPoint] = [
        countingZone.entry_line[0],
        countingZone.entry_line[1],
      ];
      nextEntry[activeHandle.index] = nextPoint;
      onChangeZone({ ...countingZone, entry_line: nextEntry });
      return;
    }

    if (activeHandle.kind === "exit") {
      const nextExit: [NormalizedPoint, NormalizedPoint] = [
        countingZone.exit_line[0],
        countingZone.exit_line[1],
      ];
      nextExit[activeHandle.index] = nextPoint;
      onChangeZone({ ...countingZone, exit_line: nextExit });
      return;
    }

    if (activeHandle.kind === "branch") {
      const nextBranches = branches.map((branch, idx) => {
        if (idx !== activeHandle.branchIndex) {
          return branch;
        }
        const nextLine: [NormalizedPoint, NormalizedPoint] = [branch.line[0], branch.line[1]];
        nextLine[activeHandle.index] = nextPoint;
        return { ...branch, line: nextLine };
      });
      onChangeZone({ ...countingZone, branches: nextBranches });
      return;
    }

    if (activeHandle.kind === "lane_entry" || activeHandle.kind === "lane_exit") {
      const field = activeHandle.kind === "lane_entry" ? "entry_line" : "exit_line";
      const nextLanes = lanes.map((lane, idx) => {
        if (idx !== activeHandle.laneIndex) {
          return lane;
        }
        const nextLine: [NormalizedPoint, NormalizedPoint] = [lane[field][0], lane[field][1]];
        nextLine[activeHandle.index] = nextPoint;
        return { ...lane, [field]: nextLine };
      });
      onChangeZone({ ...countingZone, lanes: nextLanes });
      return;
    }

    const nextRoi = roiPolygon.map((pt, idx) => (idx === activeHandle.index ? nextPoint : pt));
    onChangeRoi(nextRoi);
  }

  function handlePointerUp() {
    setActiveHandle(null);
  }

  function toggleDirection() {
    onChangeZone({
      ...countingZone,
      in_direction:
        countingZone.in_direction === "entry_to_exit" ? "exit_to_entry" : "entry_to_exit",
    });
  }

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
  const directionMode = resolveDirectionMode(countingZone);
  const lateralOffset = directionMode === "both" ? 30 : 0;
  const inArrow = buildArrowGeometry(inOrigin, inTarget, -lateralOffset);
  const outArrow = buildArrowGeometry(inTarget, inOrigin, -lateralOffset);

  const roiSvgPoints = roiPolygon
    .map((pt) => {
      const p = toSvg(pt);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(" ");

  const corridorPoints = buildCorridorPolygonPoints(se0, se1, sx0, sx1);
  const line1Badge = pickLineBadgePosition(se0, se1);
  const line2Badge = pickLineBadgePosition(sx0, sx1);

  const activeNormalizedPoint: NormalizedPoint | null = activeHandle
    ? activeHandle.kind === "entry"
      ? countingZone.entry_line[activeHandle.index]
      : activeHandle.kind === "exit"
        ? countingZone.exit_line[activeHandle.index]
        : activeHandle.kind === "branch"
          ? (branches[activeHandle.branchIndex]?.line[activeHandle.index] ?? null)
          : activeHandle.kind === "lane_entry"
            ? (lanes[activeHandle.laneIndex]?.entry_line[activeHandle.index] ?? null)
            : activeHandle.kind === "lane_exit"
              ? (lanes[activeHandle.laneIndex]?.exit_line[activeHandle.index] ?? null)
              : (roiPolygon[activeHandle.index] ?? null)
    : null;
  const activeSvgPoint = activeNormalizedPoint ? toSvg(activeNormalizedPoint) : null;

  function handleInsertRoiPoint(afterIndex: number, event: PointerEvent<SVGGElement>) {
    event.stopPropagation();
    if (roiPolygon.length < 3 || roiPolygon.length >= 16) {
      return;
    }
    const a = roiPolygon[afterIndex];
    const b = roiPolygon[(afterIndex + 1) % roiPolygon.length];
    if (!a || !b) {
      return;
    }
    const mid: NormalizedPoint = {
      x: clamp((a.x + b.x) * 0.5, 0.0, 1.0),
      y: clamp((a.y + b.y) * 0.5, 0.0, 1.0),
    };
    const insertIdx = afterIndex + 1;
    const nextRoi = [
      ...roiPolygon.slice(0, insertIdx),
      mid,
      ...roiPolygon.slice(insertIdx),
    ];
    onChangeRoi(nextRoi);
    event.currentTarget.setPointerCapture(event.pointerId);
    setActiveHandle({ kind: "roi", index: insertIdx });
  }

  function handleRemoveRoiPoint(index: number) {
    if (roiPolygon.length <= 3) {
      return;
    }
    setActiveHandle(null);
    setHoveredHandle(null);
    onChangeRoi(roiPolygon.filter((_, idx) => idx !== index));
  }

  return (
    <div className="space-y-3.5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-secondary)]">
          {isMultiLane ? (
            lanes.map((lane, idx) => (
              <span
                key={`legend-lane-${lane.id}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--surface-input)] px-2.5 py-1 font-medium text-[var(--ink-primary)]"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: lane.color || "#10b981" }}
                  aria-hidden="true"
                />
                <span>{lane.label || `Lane ${idx + 1}`}</span>
                <span className="text-[10px] font-bold uppercase opacity-75">
                  {lane.direction}
                </span>
              </span>
            ))
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--surface-input)] px-2.5 py-1 font-medium text-[var(--ink-primary)]">
                <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                {isMultiBranch ? t("cal.entryLine") : t("cal.line1")}
              </span>
              {isMultiBranch ? (
                branches.map((branch, idx) => (
                  <span
                    key={`${branch.id}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--surface-input)] px-2.5 py-1 font-medium text-[var(--ink-primary)]"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: branch.color || "#10b981" }}
                      aria-hidden="true"
                    />
                    {branch.label || `Lane ${idx + 1}`}
                  </span>
                ))
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--surface-input)] px-2.5 py-1 font-medium text-[var(--ink-primary)]">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                  {t("cal.line2")}
                </span>
              )}
            </>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--surface-input)] px-2.5 py-1 font-medium text-[var(--ink-primary)]">
            <span className="h-2 w-2 rounded-full bg-sky-400" aria-hidden="true" />
            {t("cal.detectionArea")}
            {roiPolygon.length >= 3 && (
              <span className="text-[11px] font-normal text-[var(--ink-muted)]">
                ({t("cal.points", { count: roiPolygon.length })})
              </span>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!customMedia &&
            (referenceImageUrl ? (
              <Button variant="secondary" size="sm" onClick={handleClearSnapshot}>
                <Radio className="h-3.5 w-3.5 text-[var(--emerald)]" aria-hidden="true" />
                {t("cal.useLiveFeed")}
              </Button>
            ) : (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--surface-sand)] active:scale-[0.97]">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {t("cal.uploadPhoto")}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadReference}
                  className="sr-only"
                />
              </label>
            ))}

          {!isMultiBranch && !isMultiLane && (
            <Button variant="secondary" size="sm" onClick={toggleDirection}>
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              {t("cal.reverseDirection")}
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={() => onChangeRoi(roiPolygon.length > 0 ? [] : DEFAULT_ROI)}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {roiPolygon.length > 0 ? t("cal.hideArea") : t("cal.showArea")}
          </Button>
        </div>
      </div>

      {/* True 16:9 canvas with matching 1600x900 SVG coordinate space so handles, arrows, and labels never stretch */}
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[#0b1324] shadow-[var(--shadow-card)] select-none">
        {customMedia ? (
          customMedia
        ) : referenceImageUrl ? (
          <img
            src={referenceImageUrl}
            alt="Camera calibration reference frame"
            className="h-full w-full object-contain"
            draggable={false}
          />
        ) : (
          <LiveStreamPlayer
            webrtcUrl={webrtcUrl ?? ""}
            hideStatusBadge
            onStateChange={setStreamState}
            className="h-full w-full"
          />
        )}

        {/* Subtle status pill */}
        <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#152850]/82 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                customMedia
                  ? "bg-[var(--gold)]"
                  : referenceImageUrl
                    ? "bg-sky-400"
                    : streamState === "live"
                      ? "bg-emerald-400"
                      : streamState === "connecting" || streamState === "reconnecting"
                        ? "bg-[var(--gold)]"
                        : "bg-rose-400",
              )}
              aria-hidden="true"
            />
            {customMedia
              ? (mediaBadgeLabel ?? "VIDEO")
              : referenceImageUrl
                ? "SNAPSHOT"
                : streamState === "live"
                  ? "LIVE"
                  : streamState.toUpperCase()}
          </span>
        </div>

        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          preserveAspectRatio="xMidYMid meet"
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={cn(
            "absolute inset-0 h-full w-full touch-none",
            activeHandle ? "cursor-grabbing" : "cursor-default",
          )}
          aria-label="Virtual line and ROI calibration canvas"
        >
          <defs>
            <marker
              id="cal-in-arrow"
              viewBox="0 0 22 22"
              markerWidth="22"
              markerHeight="22"
              refX="17"
              refY="11"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <path
                d="M 3 3.5 L 19 11 L 3 18.5 L 7.2 11 z"
                fill="#34d399"
                stroke="rgba(11, 19, 36, 0.72)"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </marker>
            <marker
              id="cal-out-arrow"
              viewBox="0 0 22 22"
              markerWidth="22"
              markerHeight="22"
              refX="17"
              refY="11"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <path
                d="M 3 3.5 L 19 11 L 3 18.5 L 7.2 11 z"
                fill="#fbbf24"
                stroke="rgba(11, 19, 36, 0.72)"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </marker>
            {branches.map((branch, idx) => (
              <marker
                key={`marker-${branch.id}-${idx}`}
                id={`cal-branch-arrow-${idx}`}
                viewBox="0 0 22 22"
                markerWidth="20"
                markerHeight="20"
                refX="17"
                refY="11"
                orient="auto"
                markerUnits="userSpaceOnUse"
              >
                <path
                  d="M 3 3.5 L 19 11 L 3 18.5 L 7.2 11 z"
                  fill={branch.color || "#10b981"}
                  stroke="rgba(11, 19, 36, 0.72)"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </marker>
            ))}
            {lanes.map((lane, idx) => (
              <marker
                key={`marker-lane-${lane.id}-${idx}`}
                id={`cal-lane-arrow-${idx}`}
                viewBox="0 0 22 22"
                markerWidth="20"
                markerHeight="20"
                refX="17"
                refY="11"
                orient="auto"
                markerUnits="userSpaceOnUse"
              >
                <path
                  d="M 3 3.5 L 19 11 L 3 18.5 L 7.2 11 z"
                  fill={lane.color || "#10b981"}
                  stroke="rgba(11, 19, 36, 0.72)"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </marker>
            ))}
            <filter id="cal-soft-shadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#0b1324" floodOpacity="0.55" />
            </filter>
          </defs>

          {/* ROI Detection Polygon */}
          {roiPolygon.length >= 3 && (
            <polygon
              points={roiSvgPoints}
              fill="rgba(56, 189, 248, 0.08)"
              stroke="#38bdf8"
              strokeWidth="2.5"
              strokeDasharray="12 8"
              strokeLinejoin="round"
            />
          )}

          {/* Soft translucent corridor connecting Line 1 and Line 2 (2-line mode only) */}
          {!isMultiBranch && !isMultiLane && (
            <polygon
              points={corridorPoints}
              fill={
                directionMode === "out"
                  ? "rgba(251, 191, 36, 0.09)"
                  : "rgba(52, 211, 153, 0.08)"
              }
            />
          )}

          {/* Line 1 / Shared IN 1 with dark casing (2-line & Split 1->N modes) */}
          {!isMultiLane && (
            <>
              <line
                x1={se0.x}
                y1={se0.y}
                x2={se1.x}
                y2={se1.y}
                stroke="rgba(11, 19, 36, 0.62)"
                strokeWidth="8"
                strokeLinecap="round"
              />
              <line
                x1={se0.x}
                y1={se0.y}
                x2={se1.x}
                y2={se1.y}
                stroke="#f59e0b"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </>
          )}

          {/* Standard 2-line Mode: Line 2 + IN/OUT arrows */}
          {!isMultiBranch && !isMultiLane && (
            <>
              <line
                x1={sx0.x}
                y1={sx0.y}
                x2={sx1.x}
                y2={sx1.y}
                stroke="rgba(11, 19, 36, 0.62)"
                strokeWidth="8"
                strokeLinecap="round"
              />
              <line
                x1={sx0.x}
                y1={sx0.y}
                x2={sx1.x}
                y2={sx1.y}
                stroke="#10b981"
                strokeWidth="4"
                strokeLinecap="round"
              />

              {(directionMode === "in" || directionMode === "both") && (
                <g className="pointer-events-none">
                  <line
                    x1={inArrow.start.x}
                    y1={inArrow.start.y}
                    x2={inArrow.end.x}
                    y2={inArrow.end.y}
                    stroke="rgba(11, 19, 36, 0.55)"
                    strokeWidth="7"
                    strokeLinecap="round"
                  />
                  <line
                    x1={inArrow.start.x}
                    y1={inArrow.start.y}
                    x2={inArrow.end.x}
                    y2={inArrow.end.y}
                    stroke="#34d399"
                    strokeWidth="3.5"
                    strokeDasharray="10 8"
                    strokeLinecap="round"
                    markerEnd="url(#cal-in-arrow)"
                  />
                  <g
                    transform={`translate(${inArrow.mid.x}, ${inArrow.mid.y})`}
                    filter="url(#cal-soft-shadow)"
                  >
                    <rect
                      x="-30"
                      y="-17"
                      width="60"
                      height="34"
                      rx="17"
                      fill="rgba(15, 29, 58, 0.92)"
                      stroke="#34d399"
                      strokeWidth="2"
                    />
                    <text
                      x="0"
                      y="6"
                      textAnchor="middle"
                      fill="#6ee7b7"
                      fontSize="17"
                      fontWeight="700"
                      letterSpacing="0.06em"
                    >
                      IN
                    </text>
                  </g>
                </g>
              )}

              {(directionMode === "out" || directionMode === "both") && (
                <g className="pointer-events-none">
                  <line
                    x1={outArrow.start.x}
                    y1={outArrow.start.y}
                    x2={outArrow.end.x}
                    y2={outArrow.end.y}
                    stroke="rgba(11, 19, 36, 0.55)"
                    strokeWidth="7"
                    strokeLinecap="round"
                  />
                  <line
                    x1={outArrow.start.x}
                    y1={outArrow.start.y}
                    x2={outArrow.end.x}
                    y2={outArrow.end.y}
                    stroke="#fbbf24"
                    strokeWidth="3.5"
                    strokeDasharray="10 8"
                    strokeLinecap="round"
                    markerEnd="url(#cal-out-arrow)"
                  />
                  <g
                    transform={`translate(${outArrow.mid.x}, ${outArrow.mid.y})`}
                    filter="url(#cal-soft-shadow)"
                  >
                    <rect
                      x="-35"
                      y="-17"
                      width="70"
                      height="34"
                      rx="17"
                      fill="rgba(15, 29, 58, 0.92)"
                      stroke="#fbbf24"
                      strokeWidth="2"
                    />
                    <text
                      x="0"
                      y="6"
                      textAnchor="middle"
                      fill="#fde68a"
                      fontSize="17"
                      fontWeight="700"
                      letterSpacing="0.06em"
                    >
                      OUT
                    </text>
                  </g>
                </g>
              )}
            </>
          )}

          {/* Multi-Branch Mode: dashed flow arrows + colored branch trigger lines + badges */}
          {isMultiBranch &&
            branches.map((branch, branchIndex) => {
              const b0 = toSvg(branch.line[0]);
              const b1 = toSvg(branch.line[1]);
              const branchMid = { x: (b0.x + b1.x) / 2, y: (b0.y + b1.y) / 2 };
              const arrow = buildArrowGeometry(entryMid, branchMid, 0);
              const badgePos = pickLineBadgePosition(b0, b1);
              const color = branch.color || "#10b981";
              const label = (branch.label || `Lane ${branchIndex + 1}`).toUpperCase();
              const badgeW = Math.max(106, label.length * 11 + 42);

              return (
                <g key={`branch-line-${branch.id}-${branchIndex}`}>
                  <line
                    x1={arrow.start.x}
                    y1={arrow.start.y}
                    x2={arrow.end.x}
                    y2={arrow.end.y}
                    stroke="rgba(11, 19, 36, 0.5)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    className="pointer-events-none"
                  />
                  <line
                    x1={arrow.start.x}
                    y1={arrow.start.y}
                    x2={arrow.end.x}
                    y2={arrow.end.y}
                    stroke={color}
                    strokeWidth="3"
                    strokeDasharray="10 8"
                    strokeLinecap="round"
                    markerEnd={`url(#cal-branch-arrow-${branchIndex})`}
                    className="pointer-events-none"
                  />
                  <line
                    x1={b0.x}
                    y1={b0.y}
                    x2={b1.x}
                    y2={b1.y}
                    stroke="rgba(11, 19, 36, 0.65)"
                    strokeWidth="8"
                    strokeLinecap="round"
                  />
                  <line
                    x1={b0.x}
                    y1={b0.y}
                    x2={b1.x}
                    y2={b1.y}
                    stroke={color}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  <g
                    transform={`translate(${badgePos.x}, ${badgePos.y})`}
                    filter="url(#cal-soft-shadow)"
                    className="pointer-events-none"
                  >
                    <rect
                      x={-badgeW / 2}
                      y="-17"
                      width={badgeW}
                      height="34"
                      rx="17"
                      fill="rgba(15, 29, 58, 0.92)"
                      stroke={color}
                      strokeWidth="1.9"
                    />
                    <circle cx={-badgeW / 2 + 20} cy="0" r="5" fill={color} />
                    <text
                      x="8"
                      y="5.5"
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="15.5"
                      fontWeight="700"
                      letterSpacing="0.05em"
                    >
                      {label}
                    </text>
                  </g>
                </g>
              );
            })}

          {/* Multi-Lane Pairs Mode: independent Line 1 -> Line 2 pairs with corridors & arrows */}
          {isMultiLane &&
            lanes.map((lane, laneIndex) => {
              const le0 = toSvg(lane.entry_line[0]);
              const le1 = toSvg(lane.entry_line[1]);
              const lx0 = toSvg(lane.exit_line[0]);
              const lx1 = toSvg(lane.exit_line[1]);
              const lEntryMid = { x: (le0.x + le1.x) / 2, y: (le0.y + le1.y) / 2 };
              const lExitMid = { x: (lx0.x + lx1.x) / 2, y: (lx0.y + lx1.y) / 2 };
              const arrow = buildArrowGeometry(lEntryMid, lExitMid, 0);
              const lCorridor = buildCorridorPolygonPoints(le0, le1, lx0, lx1);
              const entryBadge = pickLineBadgePosition(le0, le1);
              const exitBadge = pickLineBadgePosition(lx0, lx1);
              const color = lane.color || (lane.direction === "out" ? "#f59e0b" : "#10b981");
              const shortName = (lane.label || `Lane ${laneIndex + 1}`).toUpperCase();
              const entryTag = `${shortName} START`;
              const exitTag = `${shortName} · ${lane.direction.toUpperCase()}`;
              const entryBadgeW = Math.max(96, entryTag.length * 10.5 + 36);
              const exitBadgeW = Math.max(118, exitTag.length * 10.5 + 42);

              return (
                <g key={`lane-pair-${lane.id}-${laneIndex}`}>
                  <polygon points={lCorridor} fill={color} fillOpacity={0.07} />
                  {/* Directional flow arrow */}
                  <line
                    x1={arrow.start.x}
                    y1={arrow.start.y}
                    x2={arrow.end.x}
                    y2={arrow.end.y}
                    stroke="rgba(11, 19, 36, 0.52)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    className="pointer-events-none"
                  />
                  <line
                    x1={arrow.start.x}
                    y1={arrow.start.y}
                    x2={arrow.end.x}
                    y2={arrow.end.y}
                    stroke={color}
                    strokeWidth="3"
                    strokeDasharray="10 8"
                    strokeLinecap="round"
                    markerEnd={`url(#cal-lane-arrow-${laneIndex})`}
                    className="pointer-events-none"
                  />
                  {/* Lane Line 1 (arming line — dashed) */}
                  <line
                    x1={le0.x}
                    y1={le0.y}
                    x2={le1.x}
                    y2={le1.y}
                    stroke="rgba(11, 19, 36, 0.6)"
                    strokeWidth="7"
                    strokeLinecap="round"
                  />
                  <line
                    x1={le0.x}
                    y1={le0.y}
                    x2={le1.x}
                    y2={le1.y}
                    stroke={color}
                    strokeWidth="3.5"
                    strokeDasharray="12 7"
                    strokeLinecap="round"
                  />
                  {/* Lane Line 2 (trigger line — solid bold) */}
                  <line
                    x1={lx0.x}
                    y1={lx0.y}
                    x2={lx1.x}
                    y2={lx1.y}
                    stroke="rgba(11, 19, 36, 0.68)"
                    strokeWidth="8.5"
                    strokeLinecap="round"
                  />
                  <line
                    x1={lx0.x}
                    y1={lx0.y}
                    x2={lx1.x}
                    y2={lx1.y}
                    stroke={color}
                    strokeWidth="4.4"
                    strokeLinecap="round"
                  />
                  {/* Line 1 Pill Badge */}
                  <g
                    transform={`translate(${entryBadge.x}, ${entryBadge.y})`}
                    filter="url(#cal-soft-shadow)"
                    className="pointer-events-none"
                  >
                    <rect
                      x={-entryBadgeW / 2}
                      y="-15"
                      width={entryBadgeW}
                      height="30"
                      rx="15"
                      fill="rgba(15, 29, 58, 0.88)"
                      stroke={color}
                      strokeOpacity={0.75}
                      strokeWidth="1.6"
                      strokeDasharray="5 3"
                    />
                    <text
                      x="0"
                      y="5"
                      textAnchor="middle"
                      fill="#e2e8f0"
                      fontSize="13.5"
                      fontWeight="700"
                      letterSpacing="0.04em"
                    >
                      {entryTag}
                    </text>
                  </g>
                  {/* Line 2 Trigger Pill Badge */}
                  <g
                    transform={`translate(${exitBadge.x}, ${exitBadge.y})`}
                    filter="url(#cal-soft-shadow)"
                    className="pointer-events-none"
                  >
                    <rect
                      x={-exitBadgeW / 2}
                      y="-17"
                      width={exitBadgeW}
                      height="34"
                      rx="17"
                      fill="rgba(15, 29, 58, 0.94)"
                      stroke={color}
                      strokeWidth="1.9"
                    />
                    <circle cx={-exitBadgeW / 2 + 19} cy="0" r="5" fill={color} />
                    <text
                      x="8"
                      y="5.5"
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="14.5"
                      fontWeight="700"
                      letterSpacing="0.04em"
                    >
                      {exitTag}
                    </text>
                  </g>
                </g>
              );
            })}

          {/* Compact Pill Badge for Line 1 / IN 1 */}
          {!isMultiLane && (
            <g
              transform={`translate(${line1Badge.x}, ${line1Badge.y})`}
              filter="url(#cal-soft-shadow)"
              className="pointer-events-none"
            >
              <rect
                x="-58"
                y="-17"
                width="116"
                height="34"
                rx="17"
                fill="rgba(15, 29, 58, 0.9)"
                stroke="rgba(245, 158, 11, 0.78)"
                strokeWidth="1.8"
              />
              <circle cx="-36" cy="0" r="5" fill="#f59e0b" />
              <text
                x="8"
                y="5.5"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="16"
                fontWeight="700"
                letterSpacing="0.05em"
              >
                {isMultiBranch ? "ENTRY" : "LINE 1"}
              </text>
            </g>
          )}

          {/* Compact Pill Badge for Line 2 (2-line mode only) */}
          {!isMultiBranch && !isMultiLane && (
            <g
              transform={`translate(${line2Badge.x}, ${line2Badge.y})`}
              filter="url(#cal-soft-shadow)"
              className="pointer-events-none"
            >
              <rect
                x="-54"
                y="-17"
                width="108"
                height="34"
                rx="17"
                fill="rgba(15, 29, 58, 0.9)"
                stroke="rgba(16, 185, 129, 0.78)"
                strokeWidth="1.8"
              />
              <circle cx="-33" cy="0" r="5" fill="#10b981" />
              <text
                x="8"
                y="5.5"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="16"
                fontWeight="700"
                letterSpacing="0.05em"
              >
                LINE 2
              </text>
            </g>
          )}

          {/* ROI Edge Midpoint "+" Handles to Insert New Vertices */}
          {roiPolygon.length >= 3 &&
            roiPolygon.length < 16 &&
            roiPolygon.map((pt, idx) => {
              const nextPt = roiPolygon[(idx + 1) % roiPolygon.length];
              if (!nextPt) {
                return null;
              }
              const a = toSvg(pt);
              const b = toSvg(nextPt);
              const mx = (a.x + b.x) * 0.5;
              const my = (a.y + b.y) * 0.5;
              return (
                <g
                  key={`roi-mid-${idx}`}
                  transform={`translate(${mx}, ${my})`}
                  className="cursor-copy opacity-75 transition-opacity duration-150 hover:opacity-100"
                  onPointerDown={(e) => handleInsertRoiPoint(idx, e)}
                >
                  <title>Click or drag to add ROI vertex</title>
                  <circle r="20" fill="transparent" />
                  <circle
                    r="8"
                    fill="rgba(15, 29, 58, 0.88)"
                    stroke="#38bdf8"
                    strokeWidth="2"
                  />
                  <path
                    d="M -3.5 0 L 3.5 0 M 0 -3.5 L 0 3.5"
                    stroke="#7dd3fc"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </g>
              );
            })}
          {/* ROI Polygon Vertex Handles */}
          {roiPolygon.map((pt, idx) => {
            const p = toSvg(pt);
            const handle: DragHandle = { kind: "roi", index: idx };
            const isActive = isSameHandle(activeHandle, handle);
            const isHovered = isSameHandle(hoveredHandle, handle);
            return (
              <g
                key={`roi-${idx}`}
                transform={`translate(${p.x}, ${p.y})`}
                className="cursor-grab active:cursor-grabbing"
                onPointerEnter={() => setHoveredHandle(handle)}
                onPointerLeave={() => setHoveredHandle(null)}
                onPointerDown={(e) => handlePointerDown(handle, e)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  handleRemoveRoiPoint(idx);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleRemoveRoiPoint(idx);
                }}
              >
                <title>
                  {roiPolygon.length > 3
                    ? "Drag to move · Double-click or right-click to remove"
                    : "Drag to move"}
                </title>
                <circle r="24" fill="transparent" />
                <circle
                  r={isActive ? 18 : isHovered ? 15 : 10}
                  fill="rgba(56, 189, 248, 0.24)"
                  className="transition-[r,opacity] duration-150 ease-[var(--ease-out-expo)]"
                  opacity={isActive || isHovered ? 1 : 0}
                />
                <circle
                  r={isActive ? 9.5 : 8}
                  fill="#0ea5e9"
                  stroke="#ffffff"
                  strokeWidth="2.8"
                  filter="url(#cal-soft-shadow)"
                />
              </g>
            );
          })}

          {/* Line 1 Endpoint Handles (2-line & Split 1->N modes) */}
          {!isMultiLane &&
            countingZone.entry_line.map((pt, idx) => {
            const p = toSvg(pt);
            const handle: DragHandle = { kind: "entry", index: idx as 0 | 1 };
            const isActive = isSameHandle(activeHandle, handle);
            const isHovered = isSameHandle(hoveredHandle, handle);
            return (
              <g
                key={`entry-${idx}`}
                transform={`translate(${p.x}, ${p.y})`}
                className="cursor-grab active:cursor-grabbing"
                onPointerEnter={() => setHoveredHandle(handle)}
                onPointerLeave={() => setHoveredHandle(null)}
                onPointerDown={(e) => handlePointerDown(handle, e)}
              >
                <circle r="26" fill="transparent" />
                <circle
                  r={isActive ? 20 : isHovered ? 17 : 12}
                  fill="rgba(245, 158, 11, 0.26)"
                  className="transition-[r,opacity] duration-150 ease-[var(--ease-out-expo)]"
                  opacity={isActive || isHovered ? 1 : 0}
                />
                <circle
                  r={isActive ? 11.5 : 10}
                  fill="#f59e0b"
                  stroke="#ffffff"
                  strokeWidth="3"
                  filter="url(#cal-soft-shadow)"
                />
              </g>
            );
          })}

          {/* Line 2 Endpoint Handles (2-line mode) */}
          {!isMultiBranch && !isMultiLane &&
            countingZone.exit_line.map((pt, idx) => {
              const p = toSvg(pt);
              const handle: DragHandle = { kind: "exit", index: idx as 0 | 1 };
              const isActive = isSameHandle(activeHandle, handle);
              const isHovered = isSameHandle(hoveredHandle, handle);
              return (
                <g
                  key={`exit-${idx}`}
                  transform={`translate(${p.x}, ${p.y})`}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerEnter={() => setHoveredHandle(handle)}
                  onPointerLeave={() => setHoveredHandle(null)}
                  onPointerDown={(e) => handlePointerDown(handle, e)}
                >
                  <circle r="26" fill="transparent" />
                  <circle
                    r={isActive ? 20 : isHovered ? 17 : 12}
                    fill="rgba(16, 185, 129, 0.26)"
                    className="transition-[r,opacity] duration-150 ease-[var(--ease-out-expo)]"
                    opacity={isActive || isHovered ? 1 : 0}
                  />
                  <circle
                    r={isActive ? 11.5 : 10}
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth="3"
                    filter="url(#cal-soft-shadow)"
                  />
                </g>
              );
            })}

          {/* Branch Endpoint Handles (multi-branch mode) */}
          {isMultiBranch &&
            branches.map((branch, branchIndex) => {
              const color = branch.color || "#10b981";
              return branch.line.map((pt, idx) => {
                const p = toSvg(pt);
                const handle: DragHandle = {
                  kind: "branch",
                  branchIndex,
                  index: idx as 0 | 1,
                };
                const isActive = isSameHandle(activeHandle, handle);
                const isHovered = isSameHandle(hoveredHandle, handle);
                return (
                  <g
                    key={`branch-${branchIndex}-${idx}`}
                    transform={`translate(${p.x}, ${p.y})`}
                    className="cursor-grab active:cursor-grabbing"
                    onPointerEnter={() => setHoveredHandle(handle)}
                    onPointerLeave={() => setHoveredHandle(null)}
                    onPointerDown={(e) => handlePointerDown(handle, e)}
                  >
                    <circle r="26" fill="transparent" />
                    <circle
                      r={isActive ? 20 : isHovered ? 17 : 12}
                      fill={color}
                      fillOpacity={0.28}
                      className="transition-[r,opacity] duration-150 ease-[var(--ease-out-expo)]"
                      opacity={isActive || isHovered ? 1 : 0}
                    />
                    <circle
                      r={isActive ? 11.5 : 10}
                      fill={color}
                      stroke="#ffffff"
                      strokeWidth="3"
                      filter="url(#cal-soft-shadow)"
                    />
                  </g>
                );
              });
            })}

          {/* Multi-Lane Pairs Endpoint Handles */}
          {isMultiLane &&
            lanes.map((lane, laneIndex) => {
              const color = lane.color || (lane.direction === "out" ? "#f59e0b" : "#10b981");
              return (
                <g key={`lane-handles-${lane.id}-${laneIndex}`}>
                  {lane.entry_line.map((pt, idx) => {
                    const p = toSvg(pt);
                    const handle: DragHandle = {
                      kind: "lane_entry",
                      laneIndex,
                      index: idx as 0 | 1,
                    };
                    const isActive = isSameHandle(activeHandle, handle);
                    const isHovered = isSameHandle(hoveredHandle, handle);
                    return (
                      <g
                        key={`lane-entry-${laneIndex}-${idx}`}
                        transform={`translate(${p.x}, ${p.y})`}
                        className="cursor-grab active:cursor-grabbing"
                        onPointerEnter={() => setHoveredHandle(handle)}
                        onPointerLeave={() => setHoveredHandle(null)}
                        onPointerDown={(e) => handlePointerDown(handle, e)}
                      >
                        <circle r="26" fill="transparent" />
                        <circle
                          r={isActive ? 20 : isHovered ? 17 : 12}
                          fill={color}
                          fillOpacity={0.25}
                          className="transition-[r,opacity] duration-150 ease-[var(--ease-out-expo)]"
                          opacity={isActive || isHovered ? 1 : 0}
                        />
                        {/* Ringed handle for Line 1 (arming line) */}
                        <circle
                          r={isActive ? 10.5 : 9}
                          fill="#0f1d3a"
                          stroke={color}
                          strokeWidth="3.5"
                          filter="url(#cal-soft-shadow)"
                        />
                      </g>
                    );
                  })}
                  {lane.exit_line.map((pt, idx) => {
                    const p = toSvg(pt);
                    const handle: DragHandle = {
                      kind: "lane_exit",
                      laneIndex,
                      index: idx as 0 | 1,
                    };
                    const isActive = isSameHandle(activeHandle, handle);
                    const isHovered = isSameHandle(hoveredHandle, handle);
                    return (
                      <g
                        key={`lane-exit-${laneIndex}-${idx}`}
                        transform={`translate(${p.x}, ${p.y})`}
                        className="cursor-grab active:cursor-grabbing"
                        onPointerEnter={() => setHoveredHandle(handle)}
                        onPointerLeave={() => setHoveredHandle(null)}
                        onPointerDown={(e) => handlePointerDown(handle, e)}
                      >
                        <circle r="26" fill="transparent" />
                        <circle
                          r={isActive ? 20 : isHovered ? 17 : 12}
                          fill={color}
                          fillOpacity={0.28}
                          className="transition-[r,opacity] duration-150 ease-[var(--ease-out-expo)]"
                          opacity={isActive || isHovered ? 1 : 0}
                        />
                        {/* Solid handle for Line 2 (counting trigger line) */}
                        <circle
                          r={isActive ? 11.5 : 10}
                          fill={color}
                          stroke="#ffffff"
                          strokeWidth="3"
                          filter="url(#cal-soft-shadow)"
                        />
                      </g>
                    );
                  })}
                </g>
              );
            })}

          {/* Precision live coordinate readout while actively dragging a handle */}
          {activeSvgPoint && activeNormalizedPoint && (
            <g
              transform={`translate(${clamp(activeSvgPoint.x, 90, SVG_W - 90)}, ${
                activeSvgPoint.y > 82 ? activeSvgPoint.y - 44 : activeSvgPoint.y + 46
              })`}
              filter="url(#cal-soft-shadow)"
              className="pointer-events-none"
            >
              <rect
                x="-78"
                y="-18"
                width="156"
                height="36"
                rx="18"
                fill="rgba(15, 29, 58, 0.94)"
                stroke="rgba(201, 162, 95, 0.8)"
                strokeWidth="1.8"
              />
              <text
                x="0"
                y="6"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="16.5"
                fontWeight="600"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
              >
                {activeNormalizedPoint.x.toFixed(3)}, {activeNormalizedPoint.y.toFixed(3)}
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Coordinate Readout */}
      {isMultiLane ? (
        <div className="grid gap-px overflow-hidden rounded-xl border border-[var(--border-card)] bg-[var(--border-card)] sm:grid-cols-2">
          {lanes.map((lane, idx) => (
            <div
              key={`coord-lane-${lane.id}-${idx}`}
              className="flex flex-col gap-1 bg-[var(--surface-input)] px-3.5 py-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-[var(--ink-primary)]">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: lane.color || "#10b981" }}
                    aria-hidden="true"
                  />
                  {lane.label || `Lane ${idx + 1}`}
                </span>
                <span className="font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                  {lane.direction}
                </span>
              </div>
              <div className="flex items-center justify-between font-mono text-[10.5px] text-[var(--ink-secondary)] tabular-nums">
                <span>
                  Start: {lane.entry_line[0].x.toFixed(3)}, {lane.entry_line[0].y.toFixed(3)} to{" "}
                  {lane.entry_line[1].x.toFixed(3)}, {lane.entry_line[1].y.toFixed(3)}
                </span>
              </div>
              <div className="flex items-center justify-between font-mono text-[10.5px] text-[var(--ink-secondary)] tabular-nums">
                <span>
                  Count: {lane.exit_line[0].x.toFixed(3)}, {lane.exit_line[0].y.toFixed(3)} to{" "}
                  {lane.exit_line[1].x.toFixed(3)}, {lane.exit_line[1].y.toFixed(3)}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : isMultiBranch ? (
        <div className="grid gap-px overflow-hidden rounded-xl border border-[var(--border-card)] bg-[var(--border-card)] sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 bg-[var(--surface-input)] px-3.5 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--ink-primary)]">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              {t("cal.entryLine")}
            </span>
            <span className="font-mono text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums">
              {e0.x.toFixed(3)}, {e0.y.toFixed(3)} → {e1.x.toFixed(3)}, {e1.y.toFixed(3)}
            </span>
          </div>
          {branches.map((branch, idx) => (
            <div
              key={`coord-${branch.id}-${idx}`}
              className="flex items-center justify-between gap-3 bg-[var(--surface-input)] px-3.5 py-2 text-xs"
            >
              <span className="inline-flex items-center gap-1.5 font-bold text-[var(--ink-primary)]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: branch.color || "#10b981" }}
                  aria-hidden="true"
                />
                {branch.label || `Lane ${idx + 1}`}
              </span>
              <span className="font-mono text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums">
                {branch.line[0].x.toFixed(3)}, {branch.line[0].y.toFixed(3)} →{" "}
                {branch.line[1].x.toFixed(3)}, {branch.line[1].y.toFixed(3)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid divide-y divide-[var(--border-card)] rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--ink-primary)]">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              {t("cal.line1")}
            </span>
            <span className="font-mono text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums">
              {e0.x.toFixed(3)}, {e0.y.toFixed(3)} → {e1.x.toFixed(3)}, {e1.y.toFixed(3)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--ink-primary)]">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              {t("cal.line2")}
            </span>
            <span className="font-mono text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums">
              {x0.x.toFixed(3)}, {x0.y.toFixed(3)} → {x1.x.toFixed(3)}, {x1.y.toFixed(3)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
