import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Scissors,
} from "lucide-react";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "../../../lib/cn";
import { useI18n } from "../../../lib/i18n";

const MIN_TRIM_GAP_SEC = 1;

export interface VideoTrimmerProps {
  duration: number;
  currentTime: number;
  startSec: number;
  endSec: number;
  isPlaying: boolean;
  disabled?: boolean;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onChangeRange: (startSec: number, endSec: number) => void;
}

type DragTarget =
  | { kind: "start" }
  | { kind: "end" }
  | { kind: "playhead" }
  | { kind: "window"; offsetStart: number; span: number };

export function formatVideoTime(seconds: number, showTenths = false): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return showTenths ? "00:00.0" : "00:00";
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const base = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  if (!showTenths) {
    return base;
  }
  const tenths = Math.floor((seconds % 1) * 10);
  return `${base}.${tenths}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

export function VideoTrimmer({
  duration,
  currentTime,
  startSec,
  endSec,
  isPlaying,
  disabled = false,
  onTogglePlay,
  onSeek,
  onChangeRange,
}: VideoTrimmerProps) {
  const { t, locale } = useI18n();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const minGap = safeDuration > MIN_TRIM_GAP_SEC ? MIN_TRIM_GAP_SEC : safeDuration * 0.25;
  const clampedStart = safeDuration > 0 ? clamp(startSec, 0, Math.max(0, safeDuration - minGap)) : 0;
  const clampedEnd =
    safeDuration > 0 ? clamp(endSec, Math.min(safeDuration, clampedStart + minGap), safeDuration) : 0;
  const clampedCurrent = safeDuration > 0 ? clamp(currentTime, 0, safeDuration) : 0;

  const startPct = safeDuration > 0 ? (clampedStart / safeDuration) * 100 : 0;
  const endPct = safeDuration > 0 ? (clampedEnd / safeDuration) * 100 : 100;
  const currentPct = safeDuration > 0 ? (clampedCurrent / safeDuration) * 100 : 0;
  const clipDuration = Math.max(0, clampedEnd - clampedStart);
  const isTrimmed = safeDuration > 0 && (clampedStart > 0.1 || clampedEnd < safeDuration - 0.1);

  function clientXToTime(clientX: number): number {
    const track = trackRef.current;
    if (!track || safeDuration <= 0) {
      return 0;
    }
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) {
      return 0;
    }
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    return roundTenth(ratio * safeDuration);
  }

  function startDrag(target: DragTarget, event: PointerEvent<HTMLElement>) {
    if (disabled || safeDuration <= 0) {
      return;
    }
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragTarget(target);
  }

  function handleTrackPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || safeDuration <= 0) {
      return;
    }
    const time = clientXToTime(event.clientX);
    onSeek(time);
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragTarget({ kind: "playhead" });
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
    if (!dragTarget || safeDuration <= 0) {
      return;
    }
    const pointerTime = clientXToTime(event.clientX);

    if (dragTarget.kind === "playhead") {
      onSeek(pointerTime);
      return;
    }

    if (dragTarget.kind === "start") {
      const nextStart = roundTenth(clamp(pointerTime, 0, clampedEnd - minGap));
      onChangeRange(nextStart, clampedEnd);
      onSeek(nextStart);
      return;
    }

    if (dragTarget.kind === "end") {
      const nextEnd = roundTenth(clamp(pointerTime, clampedStart + minGap, safeDuration));
      onChangeRange(clampedStart, nextEnd);
      onSeek(nextEnd);
      return;
    }

    if (dragTarget.kind === "window") {
      const nextStart = roundTenth(
        clamp(pointerTime - dragTarget.offsetStart, 0, Math.max(0, safeDuration - dragTarget.span)),
      );
      const nextEnd = roundTenth(Math.min(safeDuration, nextStart + dragTarget.span));
      onChangeRange(nextStart, nextEnd);
      if (clampedCurrent < nextStart || clampedCurrent > nextEnd) {
        onSeek(nextStart);
      }
    }
  }

  function handlePointerUp() {
    setDragTarget(null);
  }

  function handleHandleKeyDown(kind: "start" | "end", event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled || safeDuration <= 0) {
      return;
    }
    const step = event.shiftKey ? 5 : 1;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
      return;
    }
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? step : -step;
    if (kind === "start") {
      const nextStart = roundTenth(clamp(clampedStart + delta, 0, clampedEnd - minGap));
      onChangeRange(nextStart, clampedEnd);
      onSeek(nextStart);
    } else {
      const nextEnd = roundTenth(clamp(clampedEnd + delta, clampedStart + minGap, safeDuration));
      onChangeRange(clampedStart, nextEnd);
      onSeek(nextEnd);
    }
  }

  function setInToPlayhead() {
    if (safeDuration <= 0) return;
    const nextStart = roundTenth(clamp(clampedCurrent, 0, clampedEnd - minGap));
    onChangeRange(nextStart, clampedEnd);
  }

  function setOutToPlayhead() {
    if (safeDuration <= 0) return;
    const nextEnd = roundTenth(clamp(clampedCurrent, clampedStart + minGap, safeDuration));
    onChangeRange(clampedStart, nextEnd);
  }

  function nudgePlayhead(deltaSec: number) {
    if (safeDuration <= 0) return;
    onSeek(roundTenth(clamp(clampedCurrent + deltaSec, 0, safeDuration)));
  }

  const tickMarks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div
      className={cn(
        "space-y-3 rounded-2xl border border-[var(--border-card)] bg-[var(--surface-input)] p-3.5",
        disabled && "pointer-events-none opacity-60",
      )}
    >
      {/* Top Playback & Trim Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={safeDuration <= 0}
            aria-label={
              isPlaying
                ? locale === "id"
                  ? "Jeda video"
                  : "Pause video"
                : locale === "id"
                  ? "Putar video"
                  : "Play video"
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[var(--navy)] px-3 text-xs font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--navy-hover)] active:scale-[0.97] disabled:opacity-45"
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
            )}
            <span>{isPlaying ? t("lab.pause") : t("lab.play")}</span>
          </button>

          <button
            type="button"
            onClick={() => nudgePlayhead(-1)}
            disabled={safeDuration <= 0}
            title={locale === "id" ? "Mundur 1 detik" : "Step back 1 second"}
            aria-label={locale === "id" ? "Mundur 1 detik" : "Step back 1 second"}
            className="inline-flex h-8 items-center gap-0.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-2 text-[11px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand)] disabled:opacity-45"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            1s
          </button>
          <button
            type="button"
            onClick={() => nudgePlayhead(1)}
            disabled={safeDuration <= 0}
            title={locale === "id" ? "Maju 1 detik" : "Step forward 1 second"}
            aria-label={locale === "id" ? "Maju 1 detik" : "Step forward 1 second"}
            className="inline-flex h-8 items-center gap-0.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-2 text-[11px] font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand)] disabled:opacity-45"
          >
            1s
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <span className="ml-1 font-mono text-xs font-semibold text-[var(--ink-primary)] tabular-nums">
            {formatVideoTime(clampedCurrent, true)}
            <span className="text-[var(--ink-muted)]"> / {formatVideoTime(safeDuration)}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--ink-primary)] tabular-nums">
            <Scissors className="h-3 w-3 text-[var(--gold)]" aria-hidden="true" />
            {formatVideoTime(clampedStart)} – {formatVideoTime(clampedEnd)}
            <span className="text-[var(--ink-muted)]">({formatVideoTime(clipDuration)})</span>
          </span>

          <button
            type="button"
            onClick={setInToPlayhead}
            disabled={safeDuration <= 0}
            title={
              locale === "id"
                ? "Tetapkan awal klip pada posisi saat ini"
                : "Set clip start to current playhead"
            }
            className="rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)] disabled:opacity-45"
          >
            {locale === "id" ? t("lab.setStart") : "Set In"}
          </button>
          <button
            type="button"
            onClick={setOutToPlayhead}
            disabled={safeDuration <= 0}
            title={
              locale === "id"
                ? "Tetapkan akhir klip pada posisi saat ini"
                : "Set clip end to current playhead"
            }
            className="rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)] disabled:opacity-45"
          >
            {locale === "id" ? t("lab.setEnd") : "Set Out"}
          </button>
          {isTrimmed && (
            <button
              type="button"
              onClick={() => onChangeRange(0, roundTenth(safeDuration))}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              {t("lab.fullClip")}
            </button>
          )}
        </div>
      </div>

      {/* Dual-Handle Range Timeline Track */}
      <div className="select-none px-1.5">
        <div
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative h-11 w-full cursor-pointer rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] touch-none"
          aria-label={locale === "id" ? "Linimasa pemotongan video" : "Video trim timeline"}
        >
          {/* Inner clipped layer for ticks and shaded regions */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[11px]">
            {/* Subtle ruler ticks */}
            <div className="absolute inset-0 flex items-end justify-between px-2 pb-1">
              {Array.from({ length: 25 }).map((_, idx) => (
                <span
                  key={idx}
                  className={cn(
                    "w-px bg-[var(--border-card)]",
                    idx % 4 === 0 ? "h-3.5" : "h-2 opacity-70",
                  )}
                />
              ))}
            </div>

            {/* Excluded regions (left & right of trim window) */}
            <div
              className="absolute inset-y-0 left-0 bg-[var(--ink-primary)]/10"
              style={{ width: `${startPct}%` }}
            />
            <div
              className="absolute inset-y-0 right-0 bg-[var(--ink-primary)]/10"
              style={{ width: `${Math.max(0, 100 - endPct)}%` }}
            />
          </div>

          {/* Active Selected Clip Range Window (draggable to pan the window) */}
          <div
            onPointerDown={(event) => {
              if (safeDuration <= 0) return;
              const pointerTime = clientXToTime(event.clientX);
              startDrag(
                {
                  kind: "window",
                  offsetStart: pointerTime - clampedStart,
                  span: clampedEnd - clampedStart,
                },
                event,
              );
            }}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="absolute inset-y-0 cursor-grab border-y-2 border-[var(--gold)] bg-[var(--navy)]/12 active:cursor-grabbing"
            style={{
              left: `${startPct}%`,
              width: `${Math.max(0, endPct - startPct)}%`,
            }}
            title={
              locale === "id"
                ? "Seret untuk memindahkan rentang potongan"
                : "Drag to move selected trim window"
            }
          />

          {/* Left Trim Start Handle */}
          <button
            type="button"
            role="slider"
            aria-label={locale === "id" ? "Waktu awal potongan" : "Trim start time"}
            aria-valuemin={0}
            aria-valuemax={Math.round(clampedEnd)}
            aria-valuenow={Math.round(clampedStart)}
            aria-valuetext={formatVideoTime(clampedStart, true)}
            onPointerDown={(e) => startDrag({ kind: "start" }, e)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={(e) => handleHandleKeyDown("start", e)}
            className="absolute inset-y-0 z-20 flex w-3.5 -translate-x-1/2 cursor-ew-resize items-center justify-center rounded-l-md border border-[var(--gold)] bg-[var(--navy)] shadow-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--gold)]"
            style={{ left: `${startPct}%` }}
          >
            <span className="h-4 w-0.5 rounded-full bg-[var(--gold)]" aria-hidden="true" />
          </button>

          {/* Right Trim End Handle */}
          <button
            type="button"
            role="slider"
            aria-label={locale === "id" ? "Waktu akhir potongan" : "Trim end time"}
            aria-valuemin={Math.round(clampedStart)}
            aria-valuemax={Math.round(safeDuration)}
            aria-valuenow={Math.round(clampedEnd)}
            aria-valuetext={formatVideoTime(clampedEnd, true)}
            onPointerDown={(e) => startDrag({ kind: "end" }, e)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={(e) => handleHandleKeyDown("end", e)}
            className="absolute inset-y-0 z-20 flex w-3.5 -translate-x-1/2 cursor-ew-resize items-center justify-center rounded-r-md border border-[var(--gold)] bg-[var(--navy)] shadow-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--gold)]"
            style={{ left: `${endPct}%` }}
          >
            <span className="h-4 w-0.5 rounded-full bg-[var(--gold)]" aria-hidden="true" />
          </button>

          {/* Playhead Scrub Needle */}
          {safeDuration > 0 && (
            <div
              className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-[var(--crimson)]"
              style={{ left: `${currentPct}%` }}
            >
              <span className="absolute -top-0.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full border-2 border-white bg-[var(--crimson)] shadow-xs" />
            </div>
          )}
        </div>

        {/* Scale Time Labels */}
        <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
          {tickMarks.map((ratio) => (
            <span key={ratio}>{formatVideoTime(safeDuration * ratio)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
