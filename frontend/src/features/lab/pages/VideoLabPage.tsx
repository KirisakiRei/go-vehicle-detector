import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Film,
  FlaskConical,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Play,
  RotateCcw,
  Square,
  Table2,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { SnapshotLightbox, type LightboxItem } from "../../../components/ui/SnapshotLightbox";
import { EmptyState, ErrorBanner, LoadingState } from "../../../components/ui/States";
import { useAuth } from "../../auth/AuthGate";
import { PERMISSIONS } from "../../auth/authTypes";
import { cn } from "../../../lib/cn";
import { formatLocalDateTime, formatNumber, formatVehicleType } from "../../../lib/format";
import { resolveDirectionMode, validateCalibrationGeometry } from "../../../lib/geometry";
import type { CountingZone, DirectionMode, GateType, NormalizedPoint } from "../../../types/domain";
import { BranchListEditor } from "../../cameras/components/BranchListEditor";
import { LineZoneCanvasEditor } from "../../cameras/components/LineZoneCanvasEditor";
import {
  labApi,
  resolveBackendMediaUrl,
  type LabRunEvent,
  type LabRunRecord,
  type LabRunStatus,
  type LabVideoAsset,
} from "../api/labApi";
import { VideoTrimmer, formatVideoTime } from "../components/VideoTrimmer";
import {
  labKeys,
  useCancelLabRun,
  useDeleteLabRun,
  useDeleteUploadedVideo,
  useLabRunDetail,
  useLabRuns,
  useLabVideos,
  useStartLabRun,
} from "../hooks/useVideoLab";

const DEFAULT_ROI: NormalizedPoint[] = [
  { x: 0.08, y: 0.18 },
  { x: 0.92, y: 0.18 },
  { x: 0.96, y: 0.96 },
  { x: 0.04, y: 0.96 },
];

const DEFAULT_ZONE: CountingZone = {
  entry_line: [
    { x: 0.18, y: 0.44 },
    { x: 0.82, y: 0.44 },
  ],
  exit_line: [
    { x: 0.18, y: 0.68 },
    { x: 0.82, y: 0.68 },
  ],
  in_direction: "entry_to_exit",
  direction_mode: "in",
  show_lines_overlay: true,
};

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
}

function statusBadgeTone(status: LabRunStatus): "emerald" | "gold" | "rose" | "navy" | "neutral" {
  switch (status) {
    case "completed":
      return "emerald";
    case "running":
    case "queued":
      return "gold";
    case "failed":
      return "rose";
    default:
      return "neutral";
  }
}

function videoAssetKey(asset: LabVideoAsset): string {
  return `${asset.source}:${asset.name}`;
}

export function VideoLabPage() {
  const { can } = useAuth();
  const canCreateLab = can(PERMISSIONS.VIDEO_LAB_CREATE);
  const canDeleteLab = can(PERMISSIONS.VIDEO_LAB_DELETE);
  const queryClient = useQueryClient();
  const videosQuery = useLabVideos();
  const runsQuery = useLabRuns();
  const startRun = useStartLabRun();
  const cancelRun = useCancelLabRun();
  const deleteRun = useDeleteLabRun();
  const deleteUploadedVideo = useDeleteUploadedVideo();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [selectedVideoKey, setSelectedVideoKey] = useState<string>("");
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Video playback & trim state
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoDims, setVideoDims] = useState<{ w: number; h: number } | null>(null);

  // Calibration & run parameters
  const [gateName, setGateName] = useState("gate-motor-lab");
  const [gateType, setGateType] = useState<GateType>("motorcycle");
  const [targetFps, setTargetFps] = useState(12);
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.35);
  const [minTrackFrames, setMinTrackFrames] = useState(4);
  const [generateDebugVideo, setGenerateDebugVideo] = useState(true);
  const [roiPolygon, setRoiPolygon] = useState<NormalizedPoint[]>(DEFAULT_ROI);
  const [countingZone, setCountingZone] = useState<CountingZone>(DEFAULT_ZONE);
  const [formError, setFormError] = useState<string | null>(null);

  // Active run & audit view state
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [auditTab, setAuditTab] = useState<"events" | "video">("events");
  const [eventsView, setEventsView] = useState<"grid" | "table">("grid");
  const [laneFilter, setLaneFilter] = useState<string>("all");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const videos = useMemo(() => videosQuery.data ?? [], [videosQuery.data]);
  const runs = useMemo(() => runsQuery.data ?? [], [runsQuery.data]);

  // Auto-select first available video once loaded
  const effectiveVideoKey =
    selectedVideoKey && videos.some((v) => videoAssetKey(v) === selectedVideoKey)
      ? selectedVideoKey
      : videos[0]
        ? videoAssetKey(videos[0])
        : "";

  const selectedVideo = useMemo(
    () => videos.find((v) => videoAssetKey(v) === effectiveVideoKey) ?? null,
    [videos, effectiveVideoKey],
  );
  const selectedVideoUrl = resolveBackendMediaUrl(selectedVideo?.stream_url);

  // Auto-select most recent run if none explicitly selected
  const effectiveRunId =
    selectedRunId && runs.some((r) => r.run_id === selectedRunId)
      ? selectedRunId
      : (runs[0]?.run_id ?? null);

  const runDetailQuery = useLabRunDetail(effectiveRunId);
  const activeRun: LabRunRecord | null =
    runDetailQuery.data ?? runs.find((r) => r.run_id === effectiveRunId) ?? null;

  // Reset trim/playback when switching source video
  useEffect(() => {
    setDuration(0);
    setCurrentTime(0);
    setTrimStart(0);
    setTrimEnd(0);
    setIsPlaying(false);
    setVideoDims(null);
  }, [effectiveVideoKey]);

  // Reset lane filter & lightbox when switching inspected run
  useEffect(() => {
    setLaneFilter("all");
    setLightboxIndex(null);
    setAuditTab("events");
  }, [effectiveRunId]);

  const branches = countingZone.branches ?? [];
  const isMultiBranch = branches.length > 0;
  const directionMode = resolveDirectionMode(countingZone);

  function handleVideoLoadedMetadata() {
    const el = videoRef.current;
    if (!el) return;
    const dur = Number.isFinite(el.duration) ? el.duration : 0;
    setDuration(dur);
    setTrimStart(0);
    setTrimEnd(Math.round(dur * 10) / 10);
    setCurrentTime(0);
    if (el.videoWidth > 0 && el.videoHeight > 0) {
      setVideoDims({ w: el.videoWidth, h: el.videoHeight });
    }
  }

  function handleVideoTimeUpdate() {
    const el = videoRef.current;
    if (!el) return;
    const now = el.currentTime;
    setCurrentTime(now);
    if (!el.paused && trimEnd > 0 && now >= trimEnd) {
      el.pause();
      el.currentTime = trimEnd;
      setCurrentTime(trimEnd);
      setIsPlaying(false);
    }
  }

  function handleTogglePlay() {
    const el = videoRef.current;
    if (!el || duration <= 0) return;
    if (el.paused) {
      if (el.currentTime < trimStart || el.currentTime >= trimEnd - 0.08) {
        el.currentTime = trimStart;
      }
      void el.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      el.pause();
    }
  }

  function handleSeek(nextSec: number) {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = nextSec;
    setCurrentTime(nextSec);
  }

  function handleChangeTrimRange(nextStart: number, nextEnd: number) {
    setTrimStart(nextStart);
    setTrimEnd(nextEnd);
  }

  async function handleUploadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadError(null);
    setUploadPercent(0);
    try {
      const uploaded = await labApi.uploadVideo(file, (pct) => setUploadPercent(pct));
      await queryClient.invalidateQueries({ queryKey: labKeys.videos() });
      setSelectedVideoKey(videoAssetKey(uploaded));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to upload video.");
    } finally {
      setUploadPercent(null);
    }
  }

  function handleDeleteCurrentUpload() {
    if (!selectedVideo || selectedVideo.source !== "uploaded") return;
    deleteUploadedVideo.mutate(selectedVideo.name, {
      onSuccess: () => setSelectedVideoKey(""),
      onError: (err) => setUploadError(err.message),
    });
  }

  function handleStartRun() {
    setFormError(null);
    if (!selectedVideo) {
      setFormError("Select or upload a video before running analysis.");
      return;
    }
    const cleanGate = gateName.trim();
    if (cleanGate.length < 2) {
      setFormError("Gate name must be at least 2 characters.");
      return;
    }
    const geomError = validateCalibrationGeometry(roiPolygon, countingZone);
    if (geomError) {
      setFormError(geomError);
      return;
    }

    const isTrimmedStart = duration > 0 && trimStart > 0.1;
    const isTrimmedEnd = duration > 0 && trimEnd > 0 && trimEnd < duration - 0.1;

    startRun.mutate(
      {
        video_source: selectedVideo.source,
        video_name: selectedVideo.name,
        gate_name: cleanGate,
        gate_type: gateType,
        target_fps: targetFps,
        confidence_threshold: confidenceThreshold,
        min_track_frames: minTrackFrames,
        start_seconds: isTrimmedStart ? trimStart : undefined,
        end_seconds: isTrimmedEnd ? trimEnd : undefined,
        generate_debug_video: generateDebugVideo,
        roi_polygon: roiPolygon,
        counting_zone: {
          ...countingZone,
          direction_mode: isMultiBranch ? "in" : directionMode,
        },
      },
      {
        onSuccess: (created) => {
          setSelectedRunId(created.run_id);
        },
        onError: (err) => {
          setFormError(err.message);
        },
      },
    );
  }

  function handleLoadRunConfig(run: LabRunRecord) {
    setGateName(run.gate_name);
    setGateType(run.gate_type);
    setTargetFps(run.target_fps);
    setConfidenceThreshold(run.confidence_threshold);
    setMinTrackFrames(run.min_track_frames);
    setGenerateDebugVideo(run.generate_debug_video);
    setRoiPolygon(run.roi_polygon);
    setCountingZone(run.counting_zone);
    const matchingVideo = videos.find(
      (v) => v.source === run.video_source && v.name === run.video_name,
    );
    if (matchingVideo) {
      setSelectedVideoKey(videoAssetKey(matchingVideo));
    }
  }

  // Filter & prepare audit events for the selected run
  const runEvents: LabRunEvent[] = useMemo(() => activeRun?.events ?? [], [activeRun]);
  const branchColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const branch of activeRun?.counting_zone.branches ?? []) {
      map.set(branch.id, branch.color);
      map.set(branch.label, branch.color);
    }
    return map;
  }, [activeRun]);

  const availableLaneFilters = useMemo(() => {
    const labels = new Map<string, { label: string; count: number; color?: string }>();
    for (const evt of runEvents) {
      const key = evt.lane_code || evt.direction;
      const label = evt.lane_label || evt.direction.toUpperCase();
      const prev = labels.get(key);
      labels.set(key, {
        label,
        count: (prev?.count ?? 0) + 1,
        color: branchColorMap.get(key) ?? branchColorMap.get(label),
      });
    }
    return Array.from(labels.entries()).map(([key, info]) => ({ key, ...info }));
  }, [runEvents, branchColorMap]);

  const filteredEvents = useMemo(() => {
    if (laneFilter === "all") return runEvents;
    return runEvents.filter((evt) => (evt.lane_code || evt.direction) === laneFilter);
  }, [runEvents, laneFilter]);

  const lightboxItems: LightboxItem[] = useMemo(() => {
    return filteredEvents
      .map((evt) => {
        const imageUrl = resolveBackendMediaUrl(evt.snapshot_url);
        if (!imageUrl) return null;
        const laneText = evt.lane_label || evt.direction.toUpperCase();
        const tsText =
          evt.video_timestamp_seconds != null
            ? `@ ${formatVideoTime(evt.video_timestamp_seconds, true)}`
            : formatLocalDateTime(evt.crossed_at);
        return {
          id: evt.event_id,
          imageUrl,
          title: `${formatVehicleType(evt.vehicle_type)} · Track #${evt.track_id}`,
          subtitle: tsText,
          badgeLabel: laneText,
          badgeTone: evt.direction === "in" ? "emerald" : "gold",
          meta: [
            `Confidence: ${(evt.confidence * 100).toFixed(1)}%`,
            `Direction: ${evt.direction.toUpperCase()}`,
            evt.snapshot_path ? `File: ${evt.snapshot_path}` : "",
          ].filter(Boolean),
        } as LightboxItem;
      })
      .filter((item): item is LightboxItem => item !== null);
  }, [filteredEvents]);

  function openLightboxForEvent(eventId: string) {
    const idx = lightboxItems.findIndex((item) => item.id === eventId);
    if (idx >= 0) {
      setLightboxIndex(idx);
    }
  }

  const isRunningActive = activeRun?.status === "queued" || activeRun?.status === "running";
  const debugVideoUrl = resolveBackendMediaUrl(activeRun?.debug_video_url);
  const rawVideos = videos.filter((v) => v.source === "raw-footage");
  const uploadedVideos = videos.filter((v) => v.source === "uploaded");

  const mediaBadgeLabel = selectedVideo
    ? videoDims
      ? `${videoDims.h}p · ${formatVideoTime(duration)}`
      : "VIDEO"
    : "NO VIDEO";

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">Video Lab</h1>
          <p className="text-sm text-[var(--ink-secondary)]">
            Test virtual lines, multi-branch splits, and 1:1 vehicle snapshots on sample footage without affecting production tables.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] tabular-nums">
            <FlaskConical className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
            Isolated Sandbox · {runs.length} {runs.length === 1 ? "run" : "runs"}
          </span>
        </div>
      </div>

      {uploadError && <ErrorBanner message={uploadError} />}
      {formError && <ErrorBanner message={formError} />}

      {/* Main Calibration & Trimmer Workspace */}
      <div className="grid gap-6 xl:grid-cols-3">
        {/* Left: Video Picker + Canvas + Trimmer */}
        <Card className="space-y-4 p-5 xl:col-span-2">
          {/* Source Video Selector & Upload */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Film className="h-4 w-4 shrink-0 text-[var(--gold)]" aria-hidden="true" />
              <select
                aria-label="Select sample video"
                value={effectiveVideoKey}
                onChange={(e) => setSelectedVideoKey(e.target.value)}
                disabled={videosQuery.isLoading || videos.length === 0}
                className="min-w-0 flex-1 rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] focus:border-[var(--gold)] focus:outline-none"
              >
                {videos.length === 0 && <option value="">No videos found — upload an MP4</option>}
                {rawVideos.length > 0 && (
                  <optgroup label="Local Sample Footage (raw-footage/)">
                    {rawVideos.map((v) => (
                      <option key={videoAssetKey(v)} value={videoAssetKey(v)}>
                        {v.name} ({formatFileSize(v.size_bytes)})
                      </option>
                    ))}
                  </optgroup>
                )}
                {uploadedVideos.length > 0 && (
                  <optgroup label="Uploaded Videos">
                    {uploadedVideos.map((v) => (
                      <option key={videoAssetKey(v)} value={videoAssetKey(v)}>
                        {v.name} ({formatFileSize(v.size_bytes)})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              {canDeleteLab && selectedVideo?.source === "uploaded" && (
                <button
                  type="button"
                  title="Delete uploaded video"
                  aria-label={`Delete uploaded video ${selectedVideo.name}`}
                  onClick={handleDeleteCurrentUpload}
                  disabled={deleteUploadedVideo.isPending}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] text-[var(--ink-muted)] transition-colors hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {canCreateLab && (
              <label
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-[transform,background-color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--surface-sand)] active:scale-[0.97]",
                  uploadPercent !== null && "pointer-events-none opacity-65",
                )}
              >
                <Upload className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                <span>{uploadPercent !== null ? `Uploading ${uploadPercent}%` : "Upload MP4"}</span>
                <input
                  type="file"
                  accept=".mp4,.mov,.mkv,.avi,video/mp4"
                  onChange={(e) => void handleUploadFile(e)}
                  disabled={uploadPercent !== null}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          {uploadPercent !== null && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-sand)]">
              <div
                className="h-full rounded-full bg-[var(--navy)] transition-[width] duration-150"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
          )}

          {/* Calibration Canvas with HTML5 Video */}
          <LineZoneCanvasEditor
            roiPolygon={roiPolygon}
            countingZone={countingZone}
            onChangeRoi={setRoiPolygon}
            onChangeZone={setCountingZone}
            mediaBadgeLabel={mediaBadgeLabel}
            customMedia={
              selectedVideoUrl ? (
                <video
                  ref={videoRef}
                  key={selectedVideoUrl}
                  src={selectedVideoUrl}
                  preload="metadata"
                  playsInline
                  muted
                  onLoadedMetadata={handleVideoLoadedMetadata}
                  onTimeUpdate={handleVideoTimeUpdate}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  className="h-full w-full object-contain"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-center text-slate-300">
                  <Film className="h-8 w-8 text-[var(--gold)] opacity-80" aria-hidden="true" />
                  <p className="text-sm font-semibold text-white">No video selected</p>
                  <p className="text-xs text-slate-400">
                    Choose a local sample clip or upload an MP4 to calibrate lines.
                  </p>
                </div>
              )
            }
          />

          {/* Dual-Handle Video Trimmer */}
          <VideoTrimmer
            duration={duration}
            currentTime={currentTime}
            startSec={trimStart}
            endSec={trimEnd}
            isPlaying={isPlaying}
            disabled={!selectedVideoUrl || duration <= 0}
            onTogglePlay={handleTogglePlay}
            onSeek={handleSeek}
            onChangeRange={handleChangeTrimRange}
          />
        </Card>

        {/* Right: Detection & Multi-Branch Run Settings */}
        <Card className="flex flex-col justify-between space-y-4 p-5">
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">Run Configuration</h2>

            <div>
              <label htmlFor="lab-gate-name" className="ll-label">
                Gate Label (Snapshot Folder)
              </label>
              <input
                id="lab-gate-name"
                type="text"
                value={gateName}
                onChange={(e) => setGateName(e.target.value)}
                placeholder="gate-motor-north"
                maxLength={80}
                className="ll-input mt-1.5 text-xs"
              />
            </div>

            <div>
              <label htmlFor="lab-gate-type" className="ll-label">
                Gate Type
              </label>
              <select
                id="lab-gate-type"
                value={gateType}
                onChange={(e) => setGateType(e.target.value as GateType)}
                className="ll-input mt-1.5"
              >
                <option value="motorcycle">Motorcycle Gate</option>
                <option value="four_wheeler">4-Wheeler Gate</option>
                <option value="mixed">Mixed Gate</option>
              </select>
            </div>

            <BranchListEditor countingZone={countingZone} onChangeZone={setCountingZone} />

            {!isMultiBranch && (
              <div>
                <label htmlFor="lab-direction-mode" className="ll-label">
                  Lane Direction
                </label>
                <select
                  id="lab-direction-mode"
                  value={directionMode}
                  onChange={(e) =>
                    setCountingZone((prev) => ({
                      ...prev,
                      direction_mode: e.target.value as DirectionMode,
                    }))
                  }
                  className="ll-input mt-1.5"
                >
                  <option value="in">Entry Only</option>
                  <option value="out">Exit Only</option>
                  <option value="both">Two-Way</option>
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="lab-fps" className="ll-label">
                  Target FPS
                </label>
                <input
                  id="lab-fps"
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  value={targetFps}
                  onChange={(e) => setTargetFps(Number(e.target.value))}
                  className="ll-input mt-1.5 font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="lab-min-frames" className="ll-label">
                  Min Track Frames
                </label>
                <input
                  id="lab-min-frames"
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  value={minTrackFrames}
                  onChange={(e) => setMinTrackFrames(Number(e.target.value))}
                  className="ll-input mt-1.5 font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="lab-conf" className="ll-label">
                  Confidence Threshold
                </label>
                <span className="font-mono text-xs font-bold text-[var(--ink-primary)] tabular-nums">
                  {confidenceThreshold.toFixed(2)}
                </span>
              </div>
              <input
                id="lab-conf"
                type="range"
                min={0.15}
                max={0.85}
                step={0.01}
                value={confidenceThreshold}
                onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
                className="mt-2 w-full accent-[var(--navy)]"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] px-3 py-2.5">
              <input
                type="checkbox"
                checked={generateDebugVideo}
                onChange={(e) => setGenerateDebugVideo(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[var(--navy)]"
              />
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-[var(--ink-primary)]">
                  Generate annotated debug video
                </span>
                <span className="block text-[11px] text-[var(--ink-muted)]">
                  Saves H.264 MP4 overlay with boxes &amp; live counters
                </span>
              </span>
            </label>
          </div>

          {canCreateLab && (
            <div className="space-y-2.5 border-t border-[var(--border-card)] pt-4">
              <Button
                type="button"
                onClick={handleStartRun}
                disabled={!selectedVideo || startRun.isPending || uploadPercent !== null}
                className="w-full justify-center py-2.5"
              >
                {startRun.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--gold)]" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
                )}
                <span>
                  {startRun.isPending
                    ? "Starting Analysis..."
                    : duration > 0 && (trimStart > 0.1 || trimEnd < duration - 0.1)
                      ? `Run Analysis (${formatVideoTime(trimEnd - trimStart)} clip)`
                      : "Run Analysis"}
                </span>
              </Button>
            </div>
          )}
        </Card>
      </div>

      {/* Run History Strip + Active Run Results */}
      {runsQuery.isLoading && <LoadingState label="Loading lab run history..." />}

      {!runsQuery.isLoading && runs.length > 0 && (
        <div className="space-y-4">
          {/* Compact Run History Picker */}
          <Card className="p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
                Run History ({runs.length})
              </h2>
              <span className="text-[11px] text-[var(--ink-muted)]">
                Select any run to audit snapshots or reload its calibration
              </span>
            </div>
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {runs.map((run) => {
                const isSelected = run.run_id === activeRun?.run_id;
                const total = run.summary?.total_events ?? run.progress.count_in + run.progress.count_out;
                return (
                  <button
                    key={run.run_id}
                    type="button"
                    onClick={() => setSelectedRunId(run.run_id)}
                    className={cn(
                      "flex min-w-[215px] shrink-0 flex-col gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors",
                      isSelected
                        ? "border-[var(--navy)] bg-[var(--surface-sand)]"
                        : "border-[var(--border-card)] bg-[var(--surface-input)] hover:bg-[var(--surface-sand)]/60",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-[var(--ink-primary)]">
                        {run.gate_name}
                      </span>
                      <Badge tone={statusBadgeTone(run.status)}>{run.status}</Badge>
                    </div>
                    <span className="truncate font-mono text-[11px] text-[var(--ink-secondary)]">
                      {run.video_name}
                    </span>
                    <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
                      <span>{formatLocalDateTime(run.created_at)}</span>
                      <span className="font-mono font-bold text-[var(--ink-primary)]">
                        {formatNumber(total)} evt
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Active Run Audit Panel */}
          {activeRun && (
            <Card className="space-y-5 p-5">
              {/* Run Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-card)] pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-base font-bold text-[var(--ink-primary)]">
                      {activeRun.gate_name}
                    </h2>
                    <Badge tone={statusBadgeTone(activeRun.status)}>
                      {activeRun.status.toUpperCase()}
                    </Badge>
                    <span className="font-mono text-xs text-[var(--ink-muted)]">
                      {activeRun.video_name}
                    </span>
                    {(activeRun.start_seconds != null || activeRun.end_seconds != null) && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--surface-sand)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink-primary)] tabular-nums">
                        <Clock className="h-3 w-3 text-[var(--gold)]" aria-hidden="true" />
                        {formatVideoTime(activeRun.start_seconds ?? 0)} –{" "}
                        {activeRun.end_seconds != null ? formatVideoTime(activeRun.end_seconds) : "End"}
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                    Run ID: {activeRun.run_id} · {activeRun.gate_type} · {activeRun.target_fps} FPS · conf ≥{" "}
                    {activeRun.confidence_threshold.toFixed(2)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleLoadRunConfig(activeRun)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Load Config
                  </Button>
                  {isRunningActive ? (
                    canCreateLab ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={cancelRun.isPending}
                        onClick={() => cancelRun.mutate(activeRun.run_id)}
                      >
                        <Square className="h-3.5 w-3.5 text-[var(--crimson)]" aria-hidden="true" />
                        Cancel
                      </Button>
                    ) : null
                  ) : canDeleteLab ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={deleteRun.isPending}
                      onClick={() => {
                        deleteRun.mutate(activeRun.run_id, {
                          onSuccess: () => setSelectedRunId(null),
                        });
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[var(--crimson)]" aria-hidden="true" />
                      Delete Run
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Error Message */}
              {activeRun.status === "failed" && (
                <ErrorBanner
                  message={activeRun.error_message || "Analysis worker exited with an error."}
                />
              )}

              {/* Live Progress Panel */}
              {isRunningActive && (
                <div className="space-y-2.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
                      <Loader2 className="h-4 w-4 animate-spin text-[var(--gold)]" aria-hidden="true" />
                      {activeRun.status === "queued"
                        ? "Queued for GPU worker..."
                        : `Analyzing frames (${formatNumber(activeRun.progress.frames_processed)} / ${formatNumber(activeRun.progress.total_frames)})`}
                    </span>
                    <span className="font-mono font-bold text-[var(--ink-primary)] tabular-nums">
                      {activeRun.progress.percent.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-sand)]">
                    <div
                      className="h-full rounded-full bg-[var(--navy)] transition-[width] duration-300"
                      style={{ width: `${Math.min(100, Math.max(2, activeRun.progress.percent))}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--ink-secondary)] tabular-nums">
                    <span>
                      IN: <strong className="text-[var(--ink-primary)]">{activeRun.progress.count_in}</strong>
                    </span>
                    <span>
                      OUT: <strong className="text-[var(--ink-primary)]">{activeRun.progress.count_out}</strong>
                    </span>
                    {activeRun.progress.counts_by_lane &&
                      Object.entries(activeRun.progress.counts_by_lane).map(([lane, count]) => (
                        <span key={lane}>
                          {lane}: <strong className="text-[var(--ink-primary)]">{count}</strong>
                        </span>
                      ))}
                  </div>
                </div>
              )}

              {/* KPI Summary Strip */}
              {activeRun.summary && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] px-4 py-3">
                    <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
                      Total Crossings
                    </span>
                    <p className="mt-1 font-mono text-2xl font-bold text-[var(--ink-primary)] tabular-nums">
                      {formatNumber(activeRun.summary.total_events)}
                    </p>
                  </div>

                  {Object.keys(activeRun.summary.counts_by_lane ?? {}).length > 0 ? (
                    Object.entries(activeRun.summary.counts_by_lane).map(([laneCode, count]) => {
                      const branchMeta = activeRun.counting_zone.branches?.find(
                        (b) => b.id === laneCode,
                      );
                      return (
                        <div
                          key={laneCode}
                          className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] px-4 py-3"
                        >
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ink-muted)]">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: branchMeta?.color ?? "#10b981" }}
                              aria-hidden="true"
                            />
                            {branchMeta?.label ?? laneCode}
                          </span>
                          <p className="mt-1 font-mono text-2xl font-bold text-[var(--ink-primary)] tabular-nums">
                            {formatNumber(count)}
                          </p>
                        </div>
                      );
                    })
                  ) : (
                    <>
                      <div className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] px-4 py-3">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--emerald)]">
                          <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          Count IN
                        </span>
                        <p className="mt-1 font-mono text-2xl font-bold text-[var(--ink-primary)] tabular-nums">
                          {formatNumber(activeRun.summary.count_in)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] px-4 py-3">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--gold)]">
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          Count OUT
                        </span>
                        <p className="mt-1 font-mono text-2xl font-bold text-[var(--ink-primary)] tabular-nums">
                          {formatNumber(activeRun.summary.count_out)}
                        </p>
                      </div>
                    </>
                  )}

                  <div className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] px-4 py-3">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--emerald)]" aria-hidden="true" />
                      Frames Processed
                    </span>
                    <p className="mt-1 font-mono text-2xl font-bold text-[var(--ink-primary)] tabular-nums">
                      {formatNumber(activeRun.summary.frames_processed)}
                    </p>
                  </div>
                </div>
              )}

              {/* Audit Tabs: Events & Snapshots vs Annotated Video */}
              {activeRun.status === "completed" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-card)] pb-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAuditTab("events")}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors",
                          auditTab === "events"
                            ? "bg-[var(--navy)] text-white"
                            : "bg-[var(--surface-input)] text-[var(--ink-secondary)] hover:bg-[var(--surface-sand)]",
                        )}
                      >
                        <ImageIcon className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                        Events &amp; Snapshots ({runEvents.length})
                      </button>

                      {debugVideoUrl && (
                        <button
                          type="button"
                          onClick={() => setAuditTab("video")}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors",
                            auditTab === "video"
                              ? "bg-[var(--navy)] text-white"
                              : "bg-[var(--surface-input)] text-[var(--ink-secondary)] hover:bg-[var(--surface-sand)]",
                          )}
                        >
                          <Film className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                          Annotated Video
                        </button>
                      )}
                    </div>

                    {auditTab === "events" && runEvents.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Branch / Lane Filter Pills */}
                        {availableLaneFilters.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setLaneFilter("all")}
                              className={cn(
                                "rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors",
                                laneFilter === "all"
                                  ? "bg-[var(--navy)] text-white"
                                  : "bg-[var(--surface-input)] text-[var(--ink-secondary)] hover:bg-[var(--surface-sand)]",
                              )}
                            >
                              All ({runEvents.length})
                            </button>
                            {availableLaneFilters.map((item) => (
                              <button
                                key={item.key}
                                type="button"
                                onClick={() => setLaneFilter(item.key)}
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors tabular-nums",
                                  laneFilter === item.key
                                    ? "bg-[var(--navy)] text-white"
                                    : "bg-[var(--surface-input)] text-[var(--ink-secondary)] hover:bg-[var(--surface-sand)]",
                                )}
                              >
                                {item.color && (
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: item.color }}
                                    aria-hidden="true"
                                  />
                                )}
                                {item.label} ({item.count})
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Grid vs Table Toggle */}
                        <div className="inline-flex rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] p-0.5">
                          <button
                            type="button"
                            onClick={() => setEventsView("grid")}
                            aria-label="Photo grid view"
                            className={cn(
                              "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors",
                              eventsView === "grid"
                                ? "bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-2xs"
                                : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]",
                            )}
                          >
                            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                            Grid
                          </button>
                          <button
                            type="button"
                            onClick={() => setEventsView("table")}
                            aria-label="Table view"
                            className={cn(
                              "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors",
                              eventsView === "table"
                                ? "bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-2xs"
                                : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]",
                            )}
                          >
                            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Table
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Events & Snapshots Content */}
                  {auditTab === "events" &&
                    (filteredEvents.length === 0 ? (
                      <EmptyState
                        title="No crossing events detected"
                        description="Adjust the virtual lines, lower the confidence threshold, or expand the trim range and run again."
                      />
                    ) : eventsView === "grid" ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                        {filteredEvents.map((evt) => {
                          const thumbUrl = resolveBackendMediaUrl(evt.snapshot_url);
                          const laneColor =
                            (evt.lane_code ? branchColorMap.get(evt.lane_code) : undefined) ??
                            (evt.lane_label ? branchColorMap.get(evt.lane_label) : undefined);
                          return (
                            <div
                              key={evt.event_id}
                              className="overflow-hidden rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)]"
                            >
                              <button
                                type="button"
                                disabled={!thumbUrl}
                                onClick={() => openLightboxForEvent(evt.event_id)}
                                className="group relative block aspect-square w-full overflow-hidden bg-[#0b1324] disabled:cursor-default"
                              >
                                {thumbUrl ? (
                                  <img
                                    src={thumbUrl}
                                    alt={`${formatVehicleType(evt.vehicle_type)} track ${evt.track_id}`}
                                    loading="lazy"
                                    className="h-full w-full object-cover transition-transform duration-200 ease-[var(--ease-out-expo)] group-hover:scale-105"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                                    No crop
                                  </div>
                                )}
                                <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-[#152850]/85 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                                  {laneColor && (
                                    <span
                                      className="h-1.5 w-1.5 rounded-full"
                                      style={{ backgroundColor: laneColor }}
                                      aria-hidden="true"
                                    />
                                  )}
                                  {evt.lane_label || evt.direction.toUpperCase()}
                                </span>
                                <span className="absolute right-2 bottom-2 rounded-md bg-slate-950/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                                  {evt.video_timestamp_seconds != null
                                    ? formatVideoTime(evt.video_timestamp_seconds, true)
                                    : `#${evt.track_id}`}
                                </span>
                              </button>
                              <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px]">
                                <span className="truncate font-semibold text-[var(--ink-primary)]">
                                  #{evt.track_id} · {formatVehicleType(evt.vehicle_type)}
                                </span>
                                <span className="font-mono font-semibold text-[var(--ink-secondary)] tabular-nums">
                                  {(evt.confidence * 100).toFixed(0)}%
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-[var(--border-card)]">
                        <table className="min-w-full divide-y divide-[var(--border-card)] text-left text-xs">
                          <thead className="bg-[var(--surface-input)] text-[11px] font-bold tracking-wider text-[var(--ink-muted)] uppercase">
                            <tr>
                              <th className="px-4 py-3">Snapshot</th>
                              <th className="px-4 py-3">Video Time</th>
                              <th className="px-4 py-3">Lane / Branch</th>
                              <th className="px-4 py-3">Vehicle</th>
                              <th className="px-4 py-3">Direction</th>
                              <th className="px-4 py-3">Track</th>
                              <th className="px-4 py-3 text-right">Confidence</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--surface-card)]">
                            {filteredEvents.map((evt) => {
                              const thumbUrl = resolveBackendMediaUrl(evt.snapshot_url);
                              const laneColor =
                                (evt.lane_code ? branchColorMap.get(evt.lane_code) : undefined) ??
                                (evt.lane_label ? branchColorMap.get(evt.lane_label) : undefined);
                              return (
                                <tr
                                  key={evt.event_id}
                                  className="transition-colors hover:bg-[var(--surface-input)]"
                                >
                                  <td className="px-4 py-2">
                                    {thumbUrl ? (
                                      <button
                                        type="button"
                                        onClick={() => openLightboxForEvent(evt.event_id)}
                                        className="block h-11 w-11 overflow-hidden rounded-lg border border-[var(--border-card)] bg-[#0b1324] transition-transform hover:scale-105"
                                        title={evt.snapshot_path ?? "View vehicle snapshot"}
                                      >
                                        <img
                                          src={thumbUrl}
                                          alt={`Track ${evt.track_id}`}
                                          loading="lazy"
                                          className="h-full w-full object-cover"
                                        />
                                      </button>
                                    ) : (
                                      <span className="text-[var(--ink-muted)]">—</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-2 font-mono font-semibold text-[var(--ink-primary)] tabular-nums">
                                    {evt.video_timestamp_seconds != null
                                      ? formatVideoTime(evt.video_timestamp_seconds, true)
                                      : formatLocalDateTime(evt.crossed_at)}
                                  </td>
                                  <td className="px-4 py-2">
                                    {evt.lane_label ? (
                                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--surface-input)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ink-primary)]">
                                        {laneColor && (
                                          <span
                                            className="h-2 w-2 rounded-full"
                                            style={{ backgroundColor: laneColor }}
                                            aria-hidden="true"
                                          />
                                        )}
                                        {evt.lane_label}
                                      </span>
                                    ) : (
                                      <span className="text-[var(--ink-muted)]">Standard</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-2 font-semibold text-[var(--ink-primary)]">
                                    {formatVehicleType(evt.vehicle_type)}
                                  </td>
                                  <td className="px-4 py-2">
                                    <Badge tone={evt.direction === "in" ? "emerald" : "gold"}>
                                      {evt.direction.toUpperCase()}
                                    </Badge>
                                  </td>
                                  <td className="px-4 py-2 font-mono text-[var(--ink-secondary)] tabular-nums">
                                    #{evt.track_id}
                                  </td>
                                  <td className="px-4 py-2 text-right font-mono font-semibold text-[var(--ink-primary)] tabular-nums">
                                    {(evt.confidence * 100).toFixed(1)}%
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ))}

                  {/* Annotated Debug Video Player */}
                  {auditTab === "video" && debugVideoUrl && (
                    <div className="space-y-3">
                      <div className="overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[#0b1324]">
                        <video
                          key={debugVideoUrl}
                          src={debugVideoUrl}
                          controls
                          playsInline
                          className="aspect-video w-full object-contain"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
                        <span>Annotated overlay with bounding boxes, track IDs, and branch counters.</span>
                        <a
                          href={debugVideoUrl}
                          download={`${activeRun.gate_name}-${activeRun.run_id.slice(0, 8)}.mp4`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-3 py-1.5 font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand)]"
                        >
                          <Download className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                          Download MP4
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* Snapshot Zoom Lightbox */}
      <SnapshotLightbox
        items={lightboxItems}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onNavigate={setLightboxIndex}
      />
    </div>
  );
}
