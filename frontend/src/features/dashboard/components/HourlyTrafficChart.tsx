import { useId, useMemo, useState } from "react";
import { Card } from "../../../components/ui/Card";
import { formatLocalHour, formatNumber } from "../../../lib/format";
import { useI18n } from "../../../lib/i18n";
import type { HourlyTrafficBucket } from "../../../types/domain";

interface HourlyTrafficChartProps {
  buckets: HourlyTrafficBucket[];
  className?: string;
  compact?: boolean;
}

interface Point {
  x: number;
  y: number;
}

const CHART_WIDTH = 1040;
const CHART_HEIGHT = 220;
const PAD_TOP = 18;
const PAD_RIGHT = 20;
const PAD_BOTTOM = 28;
const PAD_LEFT = 42;
const PLOT_WIDTH = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
const BASELINE_Y = PAD_TOP + PLOT_HEIGHT;

function niceCeil(rawMax: number): number {
  if (rawMax <= 4) {
    return 4;
  }
  const magnitude = 10 ** Math.floor(Math.log10(rawMax));
  const normalized = rawMax / magnitude;
  if (normalized <= 1.2) return Math.ceil(1.2 * magnitude);
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 2.5) return Math.ceil(2.5 * magnitude);
  if (normalized <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

/**
 * Fritsch-Carlson monotone cubic Bezier spline so curves stay smooth without
 * ever overshooting below the zero baseline or above local peaks.
 */
export function buildMonotoneCurvePath(points: Point[]): string {
  const first = points[0];
  if (!first) {
    return "";
  }
  if (points.length === 1) {
    return `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`;
  }
  const second = points[1];
  if (points.length === 2 && second) {
    const midX = (first.x + second.x) / 2;
    return `M ${first.x.toFixed(2)} ${first.y.toFixed(2)} C ${midX.toFixed(2)} ${first.y.toFixed(2)}, ${midX.toFixed(2)} ${second.y.toFixed(2)}, ${second.x.toFixed(2)} ${second.y.toFixed(2)}`;
  }

  const n = points.length;
  const dx = new Float64Array(n - 1);
  const secant = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    if (!p0 || !p1) continue;
    const deltaX = p1.x - p0.x;
    const deltaY = p1.y - p0.y;
    dx[i] = deltaX;
    secant[i] = deltaX === 0 ? 0 : deltaY / deltaX;
  }

  const tangents = new Float64Array(n);
  tangents[0] = secant[0] ?? 0;
  tangents[n - 1] = secant[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i++) {
    const sPrev = secant[i - 1] ?? 0;
    const sCurr = secant[i] ?? 0;
    tangents[i] = sPrev * sCurr <= 0 ? 0 : (sPrev + sCurr) / 2;
  }

  for (let i = 0; i < n - 1; i++) {
    const s = secant[i] ?? 0;
    if (s === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const alpha = (tangents[i] ?? 0) / s;
    const beta = (tangents[i + 1] ?? 0) / s;
    const hypot = Math.hypot(alpha, beta);
    if (hypot > 3) {
      const scale = 3 / hypot;
      tangents[i] = scale * alpha * s;
      tangents[i + 1] = scale * beta * s;
    }
  }

  let d = `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    if (!p0 || !p1) continue;
    const step = (dx[i] ?? 0) / 3;
    const cp1x = p0.x + step;
    const cp1y = p0.y + (tangents[i] ?? 0) * step;
    const cp2x = p1.x - step;
    const cp2y = p1.y - (tangents[i + 1] ?? 0) * step;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

function buildAreaPath(linePath: string, points: Point[]): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length < 2 || !linePath || !first || !last) {
    return "";
  }
  return `${linePath} L ${last.x.toFixed(2)} ${BASELINE_Y.toFixed(2)} L ${first.x.toFixed(2)} ${BASELINE_Y.toFixed(2)} Z`;
}

export function HourlyTrafficChart({
  buckets,
  className,
  compact = false,
}: HourlyTrafficChartProps) {
  const { locale, t } = useI18n();
  const inLabel = locale === "id" ? "MASUK" : "IN";
  const outLabel = locale === "id" ? "KELUAR" : "OUT";
  const uid = useId().replace(/:/g, "");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const chart = useMemo(() => {
    if (buckets.length === 0) {
      return null;
    }
    const rawMax = Math.max(
      1,
      ...buckets.map((bucket) => Math.max(bucket.count_in, bucket.count_out)),
    );
    const yMax = niceCeil(rawMax);
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      value: Math.round(yMax * ratio),
      y: BASELINE_Y - PLOT_HEIGHT * ratio,
    }));

    const xForIndex = (idx: number): number => {
      if (buckets.length === 1) {
        return PAD_LEFT + PLOT_WIDTH / 2;
      }
      return PAD_LEFT + (idx / (buckets.length - 1)) * PLOT_WIDTH;
    };
    const yForValue = (val: number): number => BASELINE_Y - (val / yMax) * PLOT_HEIGHT;

    const inPoints: Point[] = buckets.map((bucket, idx) => ({
      x: xForIndex(idx),
      y: yForValue(bucket.count_in),
    }));
    const outPoints: Point[] = buckets.map((bucket, idx) => ({
      x: xForIndex(idx),
      y: yForValue(bucket.count_out),
    }));

    const inLinePath = buildMonotoneCurvePath(inPoints);
    const outLinePath = buildMonotoneCurvePath(outPoints);
    const maxLabels = 8;
    const labelStep = Math.max(1, Math.ceil(buckets.length / maxLabels));

    return {
      yTicks,
      inPoints,
      outPoints,
      inLinePath,
      outLinePath,
      inAreaPath: buildAreaPath(inLinePath, inPoints),
      outAreaPath: buildAreaPath(outLinePath, outPoints),
      labelStep,
    };
  }, [buckets]);

  const padClass = compact ? "p-4" : "p-5";

  if (!chart) {
    return (
      <Card className={className ? `${padClass} ${className}` : padClass}>
        <h2 className="text-base font-bold tracking-tight text-[var(--ink-primary)]">
          {t("dash.hourlyTraffic")}
        </h2>
        <p
          className={
            compact
              ? "mt-6 pb-4 text-center text-xs text-[var(--ink-secondary)]"
              : "mt-10 text-center text-xs text-[var(--ink-secondary)]"
          }
        >
          {t("dash.hourlyEmpty")}
        </p>
      </Card>
    );
  }

  const safeActiveIndex =
    activeIndex !== null && activeIndex < buckets.length ? activeIndex : null;
  const activeBucket = safeActiveIndex !== null ? (buckets[safeActiveIndex] ?? null) : null;
  const activeInPoint = safeActiveIndex !== null ? (chart.inPoints[safeActiveIndex] ?? null) : null;
  const activeOutPoint =
    safeActiveIndex !== null ? (chart.outPoints[safeActiveIndex] ?? null) : null;

  const tooltipLeftPct =
    activeInPoint !== null
      ? Math.min(82, Math.max(18, (activeInPoint.x / CHART_WIDTH) * 100))
      : 50;

  return (
    <Card className={className ? `${padClass} ${className}` : padClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[var(--ink-primary)]">
            {t("dash.hourlyTraffic")}
          </h2>
          {!compact && (
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">{t("dash.hourlySubtitle")}</p>
          )}
        </div>
        <div className="flex items-center gap-4 text-xs font-semibold text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[var(--ink-primary)]" aria-hidden="true" />
            {inLabel}
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[var(--gold)]" aria-hidden="true" />
            {outLabel}
          </span>
        </div>
      </div>

      <div
        className={compact ? "relative mt-2.5 select-none" : "relative mt-4 select-none"}
        onMouseLeave={() => setActiveIndex(null)}
      >
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          className={compact ? "h-[146px] w-full overflow-visible" : "h-52 w-full overflow-visible sm:h-60"}
          role="img"
          aria-label={
            locale === "id"
              ? "Grafik garis arus masuk dan keluar kendaraan per jam"
              : "Hourly vehicle inflow and outflow curved line chart"
          }
        >
          <defs>
            <linearGradient id={`in-area-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--ink-primary)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--ink-primary)" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id={`out-area-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gold)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--gold)" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Y-Axis Ticks */}
          {chart.yTicks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={PAD_LEFT}
                y1={tick.y}
                x2={CHART_WIDTH - PAD_RIGHT}
                y2={tick.y}
                stroke="var(--border-subtle)"
                strokeWidth="1"
              />
              <text
                x={PAD_LEFT - 10}
                y={tick.y + 3.5}
                textAnchor="end"
                className="fill-[var(--ink-muted)] text-[10px] font-medium tabular-nums"
              >
                {formatNumber(tick.value)}
              </text>
            </g>
          ))}

          {/* Soft Area Fills */}
          {chart.outAreaPath && <path d={chart.outAreaPath} fill={`url(#out-area-${uid})`} />}
          {chart.inAreaPath && <path d={chart.inAreaPath} fill={`url(#in-area-${uid})`} />}

          {/* Smooth Curved Lines */}
          <path
            d={chart.outLinePath}
            fill="none"
            stroke="var(--gold)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={chart.inLinePath}
            fill="none"
            stroke="var(--ink-primary)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Vertical Hover Crosshair */}
          {activeInPoint && (
            <line
              x1={activeInPoint.x}
              y1={PAD_TOP}
              x2={activeInPoint.x}
              y2={BASELINE_Y}
              stroke="var(--gold)"
              strokeDasharray="3 3"
              strokeWidth="1.2"
            />
          )}

          {/* Data Point Markers */}
          {buckets.map((bucket, idx) => {
            const inPt = chart.inPoints[idx];
            const outPt = chart.outPoints[idx];
            if (!inPt || !outPt) return null;
            const isHovered = idx === safeActiveIndex;
            const showIdleDot = buckets.length <= 12;
            return (
              <g key={bucket.hour}>
                {(isHovered || showIdleDot) && (
                  <>
                    <circle
                      cx={outPt.x}
                      cy={outPt.y}
                      r={isHovered ? 4.5 : 2.8}
                      fill="var(--surface-card)"
                      stroke="var(--gold)"
                      strokeWidth={isHovered ? 2.5 : 2}
                    />
                    <circle
                      cx={inPt.x}
                      cy={inPt.y}
                      r={isHovered ? 4.5 : 2.8}
                      fill="var(--surface-card)"
                      stroke="var(--ink-primary)"
                      strokeWidth={isHovered ? 2.5 : 2}
                    />
                  </>
                )}
              </g>
            );
          })}

          {/* X-Axis Labels */}
          {buckets.map((bucket, idx) => {
            const isLast = idx === buckets.length - 1;
            const pt = chart.inPoints[idx];
            if ((idx % chart.labelStep !== 0 && !isLast) || !pt) {
              return null;
            }
            return (
              <text
                key={`xlabel-${bucket.hour}`}
                x={pt.x}
                y={CHART_HEIGHT - 6}
                textAnchor="middle"
                className="fill-[var(--ink-muted)] text-[10px] font-medium tabular-nums"
              >
                {formatLocalHour(bucket.hour)}
              </text>
            );
          })}

          {/* Full-Height Hit Columns */}
          {buckets.map((bucket, idx) => {
            const pt = chart.inPoints[idx];
            if (!pt) return null;
            const x = pt.x;
            const prevX = idx > 0 ? (chart.inPoints[idx - 1]?.x ?? PAD_LEFT) : PAD_LEFT;
            const nextX =
              idx < buckets.length - 1
                ? (chart.inPoints[idx + 1]?.x ?? CHART_WIDTH - PAD_RIGHT)
                : CHART_WIDTH - PAD_RIGHT;
            const colLeft = idx === 0 ? PAD_LEFT : (prevX + x) / 2;
            const colRight =
              idx === buckets.length - 1 ? CHART_WIDTH - PAD_RIGHT : (x + nextX) / 2;
            return (
              <rect
                key={`hit-${bucket.hour}`}
                x={colLeft}
                y={PAD_TOP}
                width={Math.max(12, colRight - colLeft)}
                height={PLOT_HEIGHT}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setActiveIndex(idx)}
                onFocus={() => setActiveIndex(idx)}
                tabIndex={0}
                aria-label={
                  locale === "id"
                    ? `${formatLocalHour(bucket.hour)}: ${formatNumber(bucket.count_in)} masuk, ${formatNumber(bucket.count_out)} keluar`
                    : `${formatLocalHour(bucket.hour)}: ${formatNumber(bucket.count_in)} in, ${formatNumber(bucket.count_out)} out`
                }
              />
            );
          })}
        </svg>

        {/* Floating Readout Popover */}
        <div
          aria-live="polite"
          className={
            activeBucket && activeInPoint && activeOutPoint
              ? "pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)]/95 px-3 py-1.5 shadow-[var(--shadow-card)] backdrop-blur-xs opacity-100 transition-[opacity,transform] duration-150 ease-[var(--ease-out-expo)]"
              : "pointer-events-none absolute top-1 z-10 -translate-x-1/2 scale-95 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)]/95 px-3 py-1.5 opacity-0 transition-[opacity,transform] duration-150 ease-[var(--ease-out-expo)]"
          }
          style={{ left: `${tooltipLeftPct}%` }}
        >
          {activeBucket && (
            <div className="flex items-center gap-3 text-xs tabular-nums whitespace-nowrap">
              <span className="font-bold text-[var(--ink-primary)]">
                {formatLocalHour(activeBucket.hour)}
              </span>
              <span className="font-semibold text-[var(--ink-primary)]">
                {inLabel} {formatNumber(activeBucket.count_in)}
              </span>
              <span className="font-semibold text-[var(--gold)]">
                {outLabel} {formatNumber(activeBucket.count_out)}
              </span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
