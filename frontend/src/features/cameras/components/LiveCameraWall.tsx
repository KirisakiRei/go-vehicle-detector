import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Plus,
  SlidersHorizontal,
  VideoOff,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "../../../lib/cn";
import { formatNumber } from "../../../lib/format";
import { resolveDirectionMode } from "../../../lib/geometry";
import { useI18n } from "../../../lib/i18n";
import type { Camera } from "../../../types/domain";
import { LiveStreamPlayer } from "./LiveStreamPlayer";
import { ZoneOverlaySvg } from "./ZoneOverlaySvg";

export type MatrixLayoutMode = "auto" | "1x1" | "2x2" | "4x2" | "3x3" | "4x4";

export interface ResolvedGridSpec {
  effectiveMode: Exclude<MatrixLayoutMode, "auto">;
  slots: number;
  gridClass: string;
}

/**
 * Standard CCTV matrix sizing:
 * - 1 cam -> 1x1 (1 slot)
 * - 2..4 cams -> 2x2 (4 slots)
 * - 5..8 cams -> 4x2 (8 slots; e.g. 6 cameras show 2 clean placeholders)
 * - 9 cams -> 3x3 (9 slots)
 * - 10..32 cams -> 4x4 (16 slots per page with pagination for 17..32)
 */
export function resolveGridSpec(
  layoutMode: MatrixLayoutMode,
  cameraCount: number,
): ResolvedGridSpec {
  const mode: Exclude<MatrixLayoutMode, "auto"> =
    layoutMode !== "auto"
      ? layoutMode
      : cameraCount <= 1
        ? "1x1"
        : cameraCount <= 4
          ? "2x2"
          : cameraCount <= 8
            ? "4x2"
            : cameraCount === 9
              ? "3x3"
              : "4x4";

  switch (mode) {
    case "1x1":
      return { effectiveMode: "1x1", slots: 1, gridClass: "grid-cols-1" };
    case "2x2":
      return { effectiveMode: "2x2", slots: 4, gridClass: "grid-cols-1 sm:grid-cols-2" };
    case "4x2":
      return {
        effectiveMode: "4x2",
        slots: 8,
        gridClass: "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4",
      };
    case "3x3":
      return {
        effectiveMode: "3x3",
        slots: 9,
        gridClass: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
      };
    case "4x4":
      return {
        effectiveMode: "4x4",
        slots: 16,
        gridClass: "grid-cols-2 md:grid-cols-3 xl:grid-cols-4",
      };
  }
}

function useFlashOnIncrease(value: number): boolean {
  const prevRef = useRef<number>(value);
  const [flashing, setFlashing] = useState(false);

  useEffect(() => {
    if (value > prevRef.current) {
      setFlashing(true);
      const timer = window.setTimeout(() => setFlashing(false), 500);
      prevRef.current = value;
      return () => window.clearTimeout(timer);
    }
    prevRef.current = value;
    return undefined;
  }, [value]);

  return flashing;
}

interface WallTileProps {
  camera: Camera;
  channelNumber: number;
  countIn: number;
  countOut: number;
  showLineOverlay: boolean;
  dense: boolean;
  isSelected: boolean;
  onSelectCamera: (cameraId: string) => void;
  onFocusCamera: (cameraId: string) => void;
}

function WallCameraTile({
  camera,
  channelNumber,
  countIn,
  countOut,
  showLineOverlay,
  dense,
  isSelected,
  onSelectCamera,
  onFocusCamera,
}: WallTileProps) {
  const { locale, t } = useI18n();
  const flashIn = useFlashOnIncrease(countIn);
  const flashOut = useFlashOnIncrease(countOut);
  const isFlashing = flashIn || flashOut;

  const mode = resolveDirectionMode(camera.counting_zone);
  const showIn = mode === "in" || mode === "both";
  const showOut = mode === "out" || mode === "both";
  const chLabel = `CH ${String(channelNumber).padStart(2, "0")}`;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      aria-label={locale === "id" ? `Periksa ${camera.name}` : `Inspect ${camera.name}`}
      data-testid={`wall-camera-tile-${camera.camera_id}`}
      onClick={() => onSelectCamera(camera.camera_id)}
      onDoubleClick={() => onFocusCamera(camera.camera_id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelectCamera(camera.camera_id);
        }
      }}
      className={cn(
        "group relative aspect-video cursor-pointer overflow-hidden rounded-xl border bg-[#070d1a] transition-[border-color,box-shadow] duration-200",
        isFlashing
          ? "border-emerald-400 shadow-[0_4px_18px_-4px_rgba(16,185,129,0.45)]"
          : isSelected
            ? "border-[var(--gold)] ring-2 ring-[var(--gold)]/60"
            : "border-slate-800/90 hover:border-slate-600",
      )}
    >
      <LiveStreamPlayer
        webrtcUrl={camera.webrtc_url}
        hideStatusBadge
        className="h-full w-full"
      />

      {showLineOverlay && (
        <ZoneOverlaySvg
          countingZone={camera.counting_zone}
          compact
          exitOnly
          flash={isFlashing}
        />
      )}

      {/* Top gradient scrim for clean HUD legibility */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-11 bg-gradient-to-b from-black/75 via-black/35 to-transparent"
        aria-hidden="true"
      />

      {/* Top-Left: Channel + Status + Camera Name */}
      <div className="pointer-events-none absolute top-2 left-2 flex max-w-[60%] items-center gap-1.5">
        <span
          className={cn(
            "h-2 w-2 shrink-0 rounded-full",
            camera.status === "online"
              ? "bg-emerald-400"
              : camera.status === "reconnecting"
                ? "bg-amber-400"
                : "bg-rose-500",
          )}
          aria-hidden="true"
        />
        <span
          className={cn(
            "shrink-0 rounded bg-black/55 px-1.5 py-0.5 font-mono font-semibold text-slate-300",
            dense ? "text-[10px]" : "text-[11px]",
          )}
        >
          {chLabel}
        </span>
        <span
          className={cn(
            "truncate font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]",
            dense ? "text-[11px]" : "text-xs",
          )}
          title={camera.name}
        >
          {camera.name}
        </span>
      </div>

      {/* Top-Right: Compact Real-Time Crossing Counter Pill */}
      <div
        className={cn(
          "pointer-events-none absolute top-2 right-2 flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-mono font-bold tabular-nums backdrop-blur-sm transition-colors duration-200",
          dense ? "text-[10px]" : "text-[11px]",
          isFlashing
            ? "border-emerald-300/80 bg-emerald-500/85 text-white"
            : "border-white/10 bg-[#0b1324]/80 text-white",
        )}
      >
        {showIn && (
          <span className="flex items-center gap-1">
            <span className="text-emerald-300">{locale === "id" ? "MASUK" : "IN"}</span>
            <span>{formatNumber(countIn)}</span>
          </span>
        )}
        {showIn && showOut && <span className="text-white/30">·</span>}
        {showOut && (
          <span className="flex items-center gap-1">
            <span className="text-amber-300">{locale === "id" ? "KELUAR" : "OUT"}</span>
            <span>{formatNumber(countOut)}</span>
          </span>
        )}
      </div>

      {/* Hover Actions (Bottom-Right) */}
      <div className="absolute right-2 bottom-2 flex items-center gap-1.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
        <Link
          to={`/cameras/${encodeURIComponent(camera.camera_id)}/calibrate`}
          onClick={(e) => e.stopPropagation()}
          title={t("live.calibrateLines")}
          aria-label={locale === "id" ? `Kalibrasi ${camera.name}` : `Calibrate ${camera.name}`}
          className="inline-flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-[11px] font-semibold text-slate-200 backdrop-blur-sm transition hover:bg-black/90 hover:text-white"
        >
          <SlidersHorizontal className="h-3 w-3 text-[var(--gold)]" aria-hidden="true" />
          {!dense && <span>{t("cam.calibrate")}</span>}
        </Link>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onFocusCamera(camera.camera_id);
          }}
          title={locale === "id" ? `Fokus ${camera.name}` : `Focus ${camera.name}`}
          aria-label={locale === "id" ? `Fokus ${camera.name}` : `Focus ${camera.name}`}
          className="inline-flex items-center gap-1 rounded-lg bg-[var(--navy)]/90 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-sm transition hover:bg-[var(--navy)]"
        >
          <Maximize2 className="h-3 w-3" aria-hidden="true" />
          {!dense && <span>{locale === "id" ? "Fokus" : "Focus"}</span>}
        </button>
      </div>
    </div>
  );
}

function EmptyChannelPlaceholder({ channelNumber, dense }: { channelNumber: number; dense: boolean }) {
  const { locale, t } = useI18n();
  const chLabel = `CH ${String(channelNumber).padStart(2, "0")}`;
  return (
    <div
      data-testid={`wall-placeholder-${channelNumber}`}
      className="group relative flex aspect-video flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-800/80 bg-[#070d1a]/75 text-slate-500 transition-colors hover:border-slate-700"
    >
      <span className="absolute top-2 left-2 rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
        {chLabel}
      </span>
      <VideoOff className={dense ? "h-4 w-4 text-slate-700" : "h-5 w-5 text-slate-700"} aria-hidden="true" />
      <span className={dense ? "text-[10px] font-medium text-slate-500" : "text-xs font-medium text-slate-500"}>
        {locale === "id" ? "Slot Kosong" : "Empty Slot"}
      </span>
      <Link
        to="/cameras"
        className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 px-2 py-0.5 text-[10px] font-semibold text-slate-400 opacity-0 transition hover:border-slate-600 hover:text-white group-hover:opacity-100 focus:opacity-100"
      >
        <Plus className="h-3 w-3" aria-hidden="true" />
        {t("cam.addCamera")}
      </Link>
    </div>
  );
}

interface LiveCameraWallProps {
  cameras: Camera[];
  layoutMode: MatrixLayoutMode;
  page: number;
  onPageChange: (nextPage: number) => void;
  countsByCamera: Map<string, { in: number; out: number }>;
  showLineOverlay: boolean;
  isFullscreen: boolean;
  wallRef: React.RefObject<HTMLDivElement | null>;
  selectedCameraId?: string | null;
  onSelectCamera: (cameraId: string) => void;
  onFocusCamera: (cameraId: string) => void;
}

export function LiveCameraWall({
  cameras,
  layoutMode,
  page,
  onPageChange,
  countsByCamera,
  showLineOverlay,
  isFullscreen,
  wallRef,
  selectedCameraId,
  onSelectCamera,
  onFocusCamera,
}: LiveCameraWallProps) {
  const { locale, t } = useI18n();
  const spec = resolveGridSpec(layoutMode, cameras.length);
  const totalPages = Math.max(1, Math.ceil(cameras.length / spec.slots));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const startIdx = safePage * spec.slots;
  const pageCameras = cameras.slice(startIdx, startIdx + spec.slots);
  const placeholderCount = Math.max(0, spec.slots - pageCameras.length);
  const dense = spec.slots >= 9;

  const rangeStart = startIdx + 1;
  const rangeEnd = startIdx + spec.slots;

  return (
    <div
      ref={wallRef}
      className={cn(
        "flex flex-col gap-3",
        isFullscreen && "fixed inset-0 z-50 overflow-auto bg-[#050912] p-3",
      )}
    >
      <div
        data-testid="live-camera-wall-grid"
        data-layout={spec.effectiveMode}
        className={cn("grid gap-2", spec.gridClass)}
      >
        {pageCameras.map((camera, idx) => {
          const counts = countsByCamera.get(camera.camera_id) ?? { in: 0, out: 0 };
          return (
            <WallCameraTile
              key={camera.camera_id}
              camera={camera}
              channelNumber={startIdx + idx + 1}
              countIn={counts.in}
              countOut={counts.out}
              showLineOverlay={showLineOverlay}
              dense={dense}
              isSelected={selectedCameraId === camera.camera_id}
              onSelectCamera={onSelectCamera}
              onFocusCamera={onFocusCamera}
            />
          );
        })}

        {Array.from({ length: placeholderCount }, (_, idx) => {
          const chNum = startIdx + pageCameras.length + idx + 1;
          return <EmptyChannelPlaceholder key={`empty-${chNum}`} channelNumber={chNum} dense={dense} />;
        })}
      </div>

      {/* Pagination Bar (visible when fleet exceeds current grid slots, e.g. 17..32 cameras on 4x4) */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-3 py-2 text-xs">
          <span className="font-medium text-[var(--ink-secondary)]">
            {t("wall.showingChannels", {
              start: String(rangeStart).padStart(2, "0"),
              end: String(rangeEnd).padStart(2, "0"),
              total: cameras.length,
            })}{" "}
            {cameras.length === 1 ? t("common.camera") : t("common.cameras")}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onPageChange(Math.max(0, safePage - 1))}
              disabled={safePage === 0}
              aria-label={locale === "id" ? "Halaman wall sebelumnya" : "Previous wall page"}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-card)] px-2.5 py-1 font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--surface-sand)] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {t("common.prev")}
            </button>
            <span className="px-2 font-mono font-semibold text-[var(--ink-primary)]">
              {t("common.pageOf", { page: safePage + 1, total: totalPages })}
            </span>
            <button
              type="button"
              onClick={() => onPageChange(Math.min(totalPages - 1, safePage + 1))}
              disabled={safePage >= totalPages - 1}
              aria-label={locale === "id" ? "Halaman wall berikutnya" : "Next wall page"}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-card)] px-2.5 py-1 font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--surface-sand)] disabled:opacity-40"
            >
              {t("common.next")}
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
