import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  VideoOff,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { cn } from "../../../lib/cn";
import { formatLocalHour, formatNumber } from "../../../lib/format";
import { useI18n } from "../../../lib/i18n";
import type {
  CameraTrafficBreakdown,
  CountingZone,
  HourlyTrafficBucket,
} from "../../../types/domain";
import { LiveStreamPlayer, type StreamState } from "../../cameras/components/LiveStreamPlayer";
import { ZoneOverlaySvg } from "../../cameras/components/ZoneOverlaySvg";
import { useDashboardHourly, useDashboardSummary } from "../hooks/useDashboard";
import { buildMonotoneCurvePath } from "./HourlyTrafficChart";

export interface MonitorRailCamera extends CameraTrafficBreakdown {
  webrtc_url: string;
  counting_zone?: CountingZone;
}

interface LiveMonitorRailProps {
  cameras: MonitorRailCamera[];
  activeCameraId?: string | null;
  onActiveCameraChange?: (cameraId: string) => void;
  intervalMs?: number;
  className?: string;
}

const DEFAULT_INTERVAL_MS = 30_000;

const CHART_W = 340;
const CHART_H = 128;
const PAD_TOP = 12;
const PAD_RIGHT = 10;
const PAD_BOTTOM = 22;
const PAD_LEFT = 28;
const PLOT_W = CHART_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = CHART_H - PAD_TOP - PAD_BOTTOM;
const BASELINE_Y = PAD_TOP + PLOT_H;

function getLocalStartOfTodayIso(): string {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return start.toISOString();
}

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

function CompactHourlyChart({
  buckets,
  isLoading,
}: {
  buckets: HourlyTrafficBucket[];
  isLoading: boolean;
}) {
  const { locale, t } = useI18n();
  const gradientId = useId();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const chart = useMemo(() => {
    if (buckets.length === 0) {
      return null;
    }

    const rawMax = Math.max(
      1,
      ...buckets.map((bucket) => Math.max(bucket.count_in, bucket.count_out)),
    );
    const yMax = niceCeil(rawMax);
    const yTicks = [0, Math.round(yMax / 2), yMax];

    const toX = (index: number) => {
      if (buckets.length === 1) {
        return PAD_LEFT + PLOT_W / 2;
      }
      return PAD_LEFT + (index / (buckets.length - 1)) * PLOT_W;
    };

    const toY = (val: number) => BASELINE_Y - (val / yMax) * PLOT_H;

    const inPoints = buckets.map((bucket, idx) => ({ x: toX(idx), y: toY(bucket.count_in) }));
    const outPoints = buckets.map((bucket, idx) => ({ x: toX(idx), y: toY(bucket.count_out) }));

    const inPath = buildMonotoneCurvePath(inPoints);
    const outPath = buildMonotoneCurvePath(outPoints);

    const firstIn = inPoints[0];
    const lastIn = inPoints[inPoints.length - 1];
    const inAreaPath =
      inPoints.length >= 2 && inPath && firstIn && lastIn
        ? `${inPath} L ${lastIn.x.toFixed(2)} ${BASELINE_Y.toFixed(2)} L ${firstIn.x.toFixed(2)} ${BASELINE_Y.toFixed(2)} Z`
        : "";

    const labelStep = buckets.length <= 4 ? 1 : Math.ceil(buckets.length / 4);

    return { yMax, yTicks, toY, inPoints, outPoints, inPath, outPath, inAreaPath, labelStep };
  }, [buckets]);

  const activeBucket = hoverIndex !== null ? (buckets[hoverIndex] ?? null) : null;
  const activeInPt = hoverIndex !== null && chart ? (chart.inPoints[hoverIndex] ?? null) : null;
  const activeOutPt = hoverIndex !== null && chart ? (chart.outPoints[hoverIndex] ?? null) : null;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold tracking-wider text-[var(--ink-secondary)] uppercase">
          {locale === "id" ? "Per Jam Hari Ini" : "Hourly Today"}
        </span>

        {activeBucket ? (
          <span
            aria-live="polite"
            className="text-[11px] font-semibold text-[var(--ink-primary)] tabular-nums"
          >
            {formatLocalHour(activeBucket.hour)} · {t("common.in")}{" "}
            {formatNumber(activeBucket.count_in)} · {t("common.out")}{" "}
            {formatNumber(activeBucket.count_out)}
          </span>
        ) : (
          <div className="flex items-center gap-3 text-[10px] font-bold tracking-wider text-[var(--ink-secondary)] uppercase">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full bg-[var(--ink-primary)]"
                aria-hidden="true"
              />
              {t("common.in")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--gold)]" aria-hidden="true" />
              {t("common.out")}
            </span>
          </div>
        )}
      </div>

      {isLoading && buckets.length === 0 ? (
        <div className="h-[128px] animate-pulse rounded-xl bg-[var(--surface-sand)]" />
      ) : !chart ? (
        <div className="relative flex h-[128px] items-center justify-center px-4 text-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1/3 border-t border-dashed border-[var(--border-card)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-5 border-t border-dashed border-[var(--border-card)]"
          />
          <span className="relative bg-[var(--surface-card)] px-2.5 text-xs font-medium text-[var(--ink-muted)]">
            {t("rail.noCrossingsToday")}
          </span>
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          className="h-auto w-full overflow-visible select-none"
          role="img"
          aria-label={
            locale === "id"
              ? "Grafik arus masuk dan keluar per jam untuk kamera aktif"
              : "Hourly in and out traffic for active camera"
          }
          onMouseLeave={() => setHoverIndex(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--ink-primary)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--ink-primary)" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {chart.yTicks.map((tick) => {
            const y = chart.toY(tick);
            return (
              <g key={tick}>
                <line
                  x1={PAD_LEFT}
                  x2={CHART_W - PAD_RIGHT}
                  y1={y}
                  y2={y}
                  stroke="var(--border-card)"
                  strokeWidth="1"
                />
                <text
                  x={PAD_LEFT - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[var(--ink-muted)] text-[9px] font-medium tabular-nums"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {chart.inAreaPath && <path d={chart.inAreaPath} fill={`url(#${gradientId})`} />}

          {chart.inPath && (
            <path
              d={chart.inPath}
              fill="none"
              stroke="var(--ink-primary)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {chart.outPath && (
            <path
              d={chart.outPath}
              fill="none"
              stroke="var(--gold)"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {activeInPt && (
            <line
              x1={activeInPt.x}
              x2={activeInPt.x}
              y1={PAD_TOP}
              y2={BASELINE_Y}
              stroke="var(--gold)"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.7"
            />
          )}

          {buckets.length === 1 && chart.inPoints[0] && chart.outPoints[0] && (
            <>
              <circle
                cx={chart.inPoints[0].x}
                cy={chart.inPoints[0].y}
                r="3.5"
                fill="var(--ink-primary)"
              />
              <circle
                cx={chart.outPoints[0].x}
                cy={chart.outPoints[0].y}
                r="3"
                fill="var(--gold)"
              />
            </>
          )}

          {activeInPt && activeOutPt && (
            <>
              <circle
                cx={activeInPt.x}
                cy={activeInPt.y}
                r="3.5"
                fill="var(--surface-card)"
                stroke="var(--ink-primary)"
                strokeWidth="2"
              />
              <circle
                cx={activeOutPt.x}
                cy={activeOutPt.y}
                r="3"
                fill="var(--surface-card)"
                stroke="var(--gold)"
                strokeWidth="2"
              />
            </>
          )}

          {buckets.map((bucket, idx) => {
            const isLast = idx === buckets.length - 1;
            const pt = chart.inPoints[idx];
            if ((idx % chart.labelStep !== 0 && !isLast) || !pt) {
              return null;
            }
            return (
              <text
                key={`x-${bucket.hour}`}
                x={pt.x}
                y={CHART_H - 4}
                textAnchor="middle"
                className="fill-[var(--ink-muted)] text-[9px] font-medium tabular-nums"
              >
                {formatLocalHour(bucket.hour)}
              </text>
            );
          })}

          {buckets.map((bucket, idx) => {
            const pt = chart.inPoints[idx];
            if (!pt) return null;
            const prevX = idx > 0 ? (chart.inPoints[idx - 1]?.x ?? PAD_LEFT) : PAD_LEFT;
            const nextX =
              idx < buckets.length - 1
                ? (chart.inPoints[idx + 1]?.x ?? CHART_W - PAD_RIGHT)
                : CHART_W - PAD_RIGHT;
            const colLeft = idx === 0 ? PAD_LEFT : (prevX + pt.x) / 2;
            const colRight = idx === buckets.length - 1 ? CHART_W - PAD_RIGHT : (pt.x + nextX) / 2;

            return (
              <rect
                key={`hit-${bucket.hour}`}
                x={colLeft}
                y={PAD_TOP}
                width={Math.max(12, colRight - colLeft)}
                height={PLOT_H}
                fill="transparent"
                className="cursor-crosshair"
                tabIndex={0}
                onMouseEnter={() => setHoverIndex(idx)}
                onFocus={() => setHoverIndex(idx)}
                onBlur={() => setHoverIndex(null)}
                aria-label={
                  locale === "id"
                    ? `${formatLocalHour(bucket.hour)}: ${formatNumber(bucket.count_in)} masuk, ${formatNumber(bucket.count_out)} keluar`
                    : `${formatLocalHour(bucket.hour)}: ${formatNumber(bucket.count_in)} in, ${formatNumber(bucket.count_out)} out`
                }
              />
            );
          })}
        </svg>
      )}
    </div>
  );
}

export function LiveMonitorRail({
  cameras,
  activeCameraId: controlledCameraId,
  onActiveCameraChange,
  intervalMs = DEFAULT_INTERVAL_MS,
  className,
}: LiveMonitorRailProps) {
  const { locale, t } = useI18n();
  const [uncontrolledCameraId, setUncontrolledCameraId] = useState<string | null>(
    () => cameras[0]?.camera_id ?? null,
  );
  const [isPaused, setIsPaused] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(
    () => typeof document !== "undefined" && document.hidden,
  );
  const [cycleKey, setCycleKey] = useState(0);
  const [streamState, setStreamState] = useState<StreamState>("connecting");
  const [startOfTodayIso, setStartOfTodayIso] = useState(getLocalStartOfTodayIso);
  const [navDir, setNavDir] = useState<"next" | "prev">("next");
  const [explicitNav, setExplicitNav] = useState<{ id: string; dir: "next" | "prev" } | null>(null);
  const [prevTracker, setPrevTracker] = useState<{
    id: string | null;
    idx: number;
    switched: boolean;
  }>(() => ({
    id: cameras[0]?.camera_id ?? null,
    idx: 0,
    switched: false,
  }));

  const selectedCameraId =
    controlledCameraId !== undefined ? controlledCameraId : uncontrolledCameraId;

  const updateSelectedCamera = useCallback(
    (nextId: string) => {
      if (controlledCameraId === undefined) {
        setUncontrolledCameraId(nextId);
      }
      onActiveCameraChange?.(nextId);
    },
    [controlledCameraId, onActiveCameraChange],
  );

  // Resolve active index safely even when filters shrink or reorder the camera list.
  const activeIndex = useMemo(() => {
    if (cameras.length === 0) {
      return -1;
    }
    if (!selectedCameraId) {
      return 0;
    }
    const found = cameras.findIndex((cam) => cam.camera_id === selectedCameraId);
    return found >= 0 ? found : 0;
  }, [cameras, selectedCameraId]);

  const activeCamera = activeIndex >= 0 ? (cameras[activeIndex] ?? null) : null;

  if (activeCamera && activeCamera.camera_id !== prevTracker.id) {
    const resolvedDir =
      explicitNav?.id === activeCamera.camera_id
        ? explicitNav.dir
        : activeIndex < prevTracker.idx
          ? "prev"
          : "next";
    setNavDir(resolvedDir);
    setPrevTracker({
      id: activeCamera.camera_id,
      idx: activeIndex,
      switched: prevTracker.id !== null,
    });
  }

  const todaySummaryQuery = useDashboardSummary(
    {
      camera_id: activeCamera?.camera_id,
      from: startOfTodayIso,
    },
    { enabled: Boolean(activeCamera) },
  );

  const hourlyQuery = useDashboardHourly(
    {
      camera_id: activeCamera?.camera_id,
      from: startOfTodayIso,
    },
    { enabled: Boolean(activeCamera) },
  );

  // Keep local-day boundary fresh on long-running monitoring displays and pause when tab is hidden.
  useEffect(() => {
    const syncDay = () => {
      const next = getLocalStartOfTodayIso();
      setStartOfTodayIso((prev) => (prev === next ? prev : next));
    };

    const handleVisibility = () => {
      setIsTabHidden(document.hidden);
      if (!document.hidden) {
        syncDay();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    const dayTimer = window.setInterval(syncDay, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(dayTimer);
    };
  }, []);

  const canRotate = cameras.length > 1;
  const shouldRotate = canRotate && !isPaused && !isTabHidden;

  useEffect(() => {
    if (!shouldRotate) {
      return;
    }
    const timer = window.setTimeout(() => {
      const nextIndex = (activeIndex + 1) % cameras.length;
      const nextCam = cameras[nextIndex];
      if (nextCam) {
        setExplicitNav({ id: nextCam.camera_id, dir: "next" });
        updateSelectedCamera(nextCam.camera_id);
        setCycleKey((prev) => prev + 1);
      }
    }, intervalMs);

    return () => window.clearTimeout(timer);
  }, [shouldRotate, activeIndex, cameras, intervalMs, cycleKey, updateSelectedCamera]);

  const selectIndex = useCallback(
    (index: number, dirOverride?: "next" | "prev") => {
      const target = cameras[index];
      if (!target) {
        return;
      }
      const dir = dirOverride ?? (index < activeIndex ? "prev" : "next");
      setExplicitNav({ id: target.camera_id, dir });
      updateSelectedCamera(target.camera_id);
      setCycleKey((prev) => prev + 1);
    },
    [cameras, activeIndex, updateSelectedCamera],
  );

  const handleStep = useCallback(
    (delta: number) => {
      if (cameras.length <= 1) {
        return;
      }
      const nextIndex = (activeIndex + delta + cameras.length) % cameras.length;
      selectIndex(nextIndex, delta < 0 ? "prev" : "next");
    },
    [cameras.length, activeIndex, selectIndex],
  );

  const handleTogglePause = useCallback(() => {
    setIsPaused((prev) => {
      const next = !prev;
      if (!next) {
        // Restart progress bar and timer together on resume so they stay in lockstep.
        setCycleKey((key) => key + 1);
      }
      return next;
    });
  }, []);

  if (!activeCamera) {
    return (
      <Card className={cn("overflow-hidden p-5", className)}>
        <div className="flex aspect-video flex-col items-center justify-center gap-2 rounded-xl bg-[var(--surface-sand)] px-4 text-center">
          <VideoOff className="h-6 w-6 text-[var(--ink-muted)]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[var(--ink-primary)]">
            {t("rail.noActiveCamera")}
          </p>
          <p className="text-xs text-[var(--ink-secondary)]">
            {locale === "id"
              ? "Ubah filter atau daftarkan kamera untuk memulai pemantauan langsung."
              : "Adjust filters or register a camera to start live monitoring."}
          </p>
        </div>
      </Card>
    );
  }

  const mode = activeCamera.direction_mode ?? "both";
  const todayIn = todaySummaryQuery.data?.total_in ?? 0;
  const todayOut = todaySummaryQuery.data?.total_out ?? 0;
  const totalIn = activeCamera.count_in;
  const totalOut = activeCamera.count_out;

  const primaryMetric =
    mode === "out"
      ? { value: todayOut, label: t("rail.outToday"), sub: null }
      : mode === "in"
        ? { value: todayIn, label: t("rail.inToday"), sub: null }
        : {
            value: todayIn + todayOut,
            label: locale === "id" ? "HARI INI" : "TODAY",
            sub: `${t("common.in")} ${formatNumber(todayIn)} · ${t("common.out")} ${formatNumber(todayOut)}`,
          };

  const secondaryMetric =
    mode === "out"
      ? { value: totalOut, label: t("rail.outTotal"), sub: null }
      : mode === "in"
        ? { value: totalIn, label: t("rail.inTotal"), sub: null }
        : {
            value: totalIn + totalOut,
            label: "TOTAL",
            sub: `${t("common.in")} ${formatNumber(totalIn)} · ${t("common.out")} ${formatNumber(totalOut)}`,
          };

  const statusTone =
    streamState === "live"
      ? { dot: "bg-[var(--emerald)]", label: t("shell.live").toUpperCase() }
      : activeCamera.status === "reconnecting" || streamState === "reconnecting"
        ? { dot: "bg-[var(--gold)]", label: t("status.reconnecting").toUpperCase() }
        : streamState === "connecting"
          ? { dot: "bg-[var(--gold)]", label: t("status.connecting").toUpperCase() }
          : { dot: "bg-[var(--crimson)]", label: t("status.offline").toUpperCase() };

  const slideAnimClass = prevTracker.switched
    ? navDir === "prev"
      ? "animate-carousel-prev"
      : "animate-carousel-next"
    : "";

  return (
    <Card
      className={cn("overflow-hidden", className)}
      aria-label={
        locale === "id"
          ? "Sorotan pemantauan kamera langsung"
          : "Live camera monitoring spotlight"
      }
    >
      {/* 16:9 Live Video Carousel */}
      <div className="group relative aspect-video w-full overflow-hidden bg-slate-950">
        <div
          key={activeCamera.camera_id}
          className={cn("relative h-full w-full", prevTracker.switched && "animate-carousel-stage")}
        >
          <LiveStreamPlayer
            webrtcUrl={activeCamera.webrtc_url}
            hideStatusBadge
            onStateChange={setStreamState}
            className="h-full w-full"
          />
          {activeCamera.counting_zone &&
            (activeCamera.counting_zone.show_lines_overlay ?? true) && (
              <ZoneOverlaySvg countingZone={activeCamera.counting_zone} compact />
            )}
        </div>

        {/* Smoothly fading status overlay when video frame is not live */}
        {activeCamera.webrtc_url.trim() !== "" && (
          <div
            aria-hidden={streamState === "live"}
            className={cn(
              "pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-950/75 px-4 text-center transition-opacity duration-200 ease-[var(--ease-out-expo)]",
              streamState === "live" ? "opacity-0" : "opacity-100",
            )}
          >
            <VideoOff className="h-5 w-5 text-slate-400" aria-hidden="true" />
            <p className="text-xs font-semibold text-slate-200">
              {streamState === "connecting"
                ? locale === "id"
                  ? "Menghubungkan tayangan langsung..."
                  : "Connecting live stream..."
                : activeCamera.status === "reconnecting"
                  ? t("rail.cameraReconnecting")
                  : locale === "id"
                    ? "Tayangan offline"
                    : "Stream offline"}
            </p>
          </div>
        )}

        {/* Top Corner Pills */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/70 px-2.5 py-1 text-[10px] font-bold tracking-wider text-white backdrop-blur-xs">
            <span className={cn("h-1.5 w-1.5 rounded-full", statusTone.dot)} aria-hidden="true" />
            {statusTone.label}
          </span>

          {canRotate && (
            <span className="rounded-full bg-slate-950/70 px-2.5 py-1 text-[10px] font-bold text-white/90 tabular-nums backdrop-blur-xs">
              {activeIndex + 1} / {cameras.length}
            </span>
          )}
        </div>

        {/* Hover / Focus Carousel Arrows */}
        {canRotate && (
          <>
            <button
              type="button"
              onClick={() => handleStep(-1)}
              aria-label={locale === "id" ? "Kamera sebelumnya" : "Previous camera"}
              className="absolute top-1/2 left-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/65 text-white opacity-0 backdrop-blur-xs transition-[opacity,transform,background-color] duration-150 ease-[var(--ease-out-expo)] group-hover:opacity-100 hover:bg-slate-950/85 focus-visible:opacity-100 active:scale-[0.95]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleStep(1)}
              aria-label={locale === "id" ? "Kamera berikutnya" : "Next camera"}
              className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-950/65 text-white opacity-0 backdrop-blur-xs transition-[opacity,transform,background-color] duration-150 ease-[var(--ease-out-expo)] group-hover:opacity-100 hover:bg-slate-950/85 focus-visible:opacity-100 active:scale-[0.95]"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {/* 30s Auto-Rotate Progress Hairline */}
      <div className="h-[2.5px] w-full bg-[var(--surface-sand)]">
        {canRotate && (
          <div
            key={`${activeCamera.camera_id}-${cycleKey}`}
            className="h-full origin-left bg-[var(--gold)]"
            style={{
              animationName: "carouselProgress",
              animationDuration: `${intervalMs}ms`,
              animationTimingFunction: "linear",
              animationFillMode: "forwards",
              animationPlayState: shouldRotate ? "running" : "paused",
            }}
          />
        )}
      </div>

      {/* Body */}
      <div className="overflow-hidden p-5">
        <div key={activeCamera.camera_id} className={slideAnimClass}>
          {/* Camera Name + Minimal Controls */}
          <div className="flex items-center justify-between gap-2">
            <h2 className="truncate text-[15px] font-bold tracking-tight text-[var(--ink-primary)]">
              {activeCamera.camera_name}
            </h2>

            <div className="flex shrink-0 items-center gap-1">
              {canRotate && (
                <button
                  type="button"
                  onClick={handleTogglePause}
                  aria-label={isPaused ? t("rail.resumeSlideshow") : t("rail.pauseSlideshow")}
                  title={isPaused ? t("rail.resumeSlideshow") : t("rail.pauseSlideshow")}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-[transform,background-color,color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)] active:scale-[0.95]"
                >
                  {isPaused ? (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
              <Link
                to={`/live?camera=${encodeURIComponent(activeCamera.camera_id)}`}
                aria-label={
                  locale === "id"
                    ? `Buka ${activeCamera.camera_name} di Live Monitor`
                    : `Open ${activeCamera.camera_name} in Live Monitor`
                }
                title={t("rail.openInLiveMonitor")}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-[transform,background-color,color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)] active:scale-[0.95]"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Clean 2-Column Today / Total Counters */}
          <div className="mt-5 grid grid-cols-2 divide-x divide-[var(--border-card)] text-center">
            <div className="px-2">
              <p className="text-3xl font-bold tracking-tight text-[var(--ink-primary)] tabular-nums">
                {formatNumber(primaryMetric.value)}
              </p>
              <p className="mt-1 text-[11px] font-bold tracking-wider text-[var(--ink-secondary)] uppercase">
                {primaryMetric.label}
              </p>
              {primaryMetric.sub && (
                <p className="mt-1 text-[11px] font-medium text-[var(--ink-muted)] tabular-nums">
                  {primaryMetric.sub}
                </p>
              )}
            </div>

            <div className="px-2">
              <p className="text-3xl font-bold tracking-tight text-[var(--ink-primary)] tabular-nums">
                {formatNumber(secondaryMetric.value)}
              </p>
              <p className="mt-1 text-[11px] font-bold tracking-wider text-[var(--ink-secondary)] uppercase">
                {secondaryMetric.label}
              </p>
              {secondaryMetric.sub && (
                <p className="mt-1 text-[11px] font-medium text-[var(--ink-muted)] tabular-nums">
                  {secondaryMetric.sub}
                </p>
              )}
            </div>
          </div>

          {/* Realtime Hourly In / Out Chart for Active Camera */}
          <div className="mt-5 border-t border-[var(--border-card)] pt-4">
            <CompactHourlyChart
              buckets={hourlyQuery.data ?? []}
              isLoading={hourlyQuery.isLoading}
            />
          </div>
        </div>

        {/* Carousel Indicator Dots */}
        {canRotate && (
          <div
            className="mt-4 flex items-center justify-center gap-1.5"
            role="tablist"
            aria-label={locale === "id" ? "Pilih kamera pemantauan" : "Select monitoring camera"}
          >
            {cameras.map((cam, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={cam.camera_id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={
                    locale === "id" ? `Tampilkan ${cam.camera_name}` : `Show ${cam.camera_name}`
                  }
                  onClick={() => selectIndex(idx)}
                  className={cn(
                    "h-1.5 rounded-full transition-[width,background-color] duration-200 ease-[var(--ease-out-expo)]",
                    selected
                      ? "w-5 bg-[var(--gold)]"
                      : "w-1.5 bg-[var(--border-strong)] hover:bg-[var(--ink-muted)]",
                  )}
                />
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
