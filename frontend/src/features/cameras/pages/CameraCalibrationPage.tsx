import { ArrowLeft, CheckCircle2, ChevronDown, Eye, EyeOff, Save } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState } from "../../../components/ui/States";
import { cn } from "../../../lib/cn";
import { resolveDirectionMode, validateCalibrationGeometry } from "../../../lib/geometry";
import { buildSourceRtspUrl, parseSourceRtspUrl } from "../../../lib/rtsp";
import type {
  Camera,
  CountingZone,
  DirectionMode,
  GateType,
  NormalizedPoint,
} from "../../../types/domain";
import { BranchListEditor } from "../components/BranchListEditor";
import { CameraStatusBadge } from "../components/CameraStatusBadge";
import { LineZoneCanvasEditor } from "../components/LineZoneCanvasEditor";
import { useCameraDetail, useUpdateCameraConfig } from "../hooks/useCameras";

function CalibrationWorkspace({ camera }: { camera: Camera }) {
  const updateConfig = useUpdateCameraConfig(camera.camera_id);
  const parsedSource = parseSourceRtspUrl(camera.source_rtsp_url ?? "");
  const [gateType, setGateType] = useState<GateType>(camera.gate_type);
  const [cameraIp, setCameraIp] = useState(parsedSource?.ip ?? "");
  const [cameraPort] = useState(parsedSource?.port ?? "554");
  const [cameraUsername, setCameraUsername] = useState(parsedSource?.username ?? "admin");
  const [cameraPassword, setCameraPassword] = useState(parsedSource?.password ?? "");
  const [cameraRtspPath, setCameraRtspPath] = useState(parsedSource?.path ?? "/stream1");
  const [showPassword, setShowPassword] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [rtspUrl, setRtspUrl] = useState(camera.rtsp_url);
  const [webrtcUrl, setWebrtcUrl] = useState(camera.webrtc_url);
  const [targetFps, setTargetFps] = useState(camera.target_fps);
  const [confidenceThreshold, setConfidenceThreshold] = useState(camera.confidence_threshold);
  const [minTrackFrames, setMinTrackFrames] = useState(camera.min_track_frames);
  const [roiPolygon, setRoiPolygon] = useState<NormalizedPoint[]>(camera.roi_polygon);
  const [countingZone, setCountingZone] = useState<CountingZone>(() => ({
    ...camera.counting_zone,
    direction_mode: resolveDirectionMode(camera.counting_zone),
    show_lines_overlay: camera.counting_zone.show_lines_overlay ?? true,
  }));
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const directionMode = resolveDirectionMode(countingZone);
  const showLinesOverlay = countingZone.show_lines_overlay ?? true;
  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);
    setSavedBanner(null);
    const geomError = validateCalibrationGeometry(roiPolygon, countingZone);
    if (geomError) {
      setValidationError(geomError);
      return;
    }
    const resolvedSourceRtsp = buildSourceRtspUrl(
      cameraIp,
      cameraUsername,
      cameraPassword,
      cameraRtspPath,
      cameraPort,
    );
    updateConfig.mutate(
      {
        gate_type: gateType,
        source_rtsp_url: resolvedSourceRtsp || undefined,
        rtsp_url: rtspUrl.trim(),
        webrtc_url: webrtcUrl.trim(),
        target_fps: targetFps,
        confidence_threshold: confidenceThreshold,
        min_track_frames: minTrackFrames,
        roi_polygon: roiPolygon,
        counting_zone: {
          ...countingZone,
          direction_mode: directionMode,
          show_lines_overlay: showLinesOverlay,
        },
      },
      {
        onSuccess: (updated) => {
          setSavedBanner(`Calibration saved. Active version is now v${updated.config_version}.`);
        },
        onError: (err) => {
          setValidationError(err.message);
        },
      },
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/cameras"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Cameras
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
              {camera.name}
            </h1>
            <CameraStatusBadge status={camera.status} />
            <span className="rounded-lg bg-[var(--surface-sand)] px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--ink-primary)] tabular-nums">
              v{camera.config_version}
            </span>
          </div>
          <p className="font-mono text-xs text-[var(--ink-muted)]">
            {camera.camera_id} · site: {camera.site_id}
          </p>
        </div>

        <Button type="submit" disabled={updateConfig.isPending}>
          <Save className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
          {updateConfig.isPending ? "Saving..." : "Save Calibration"}
        </Button>
      </div>

      {validationError && <ErrorBanner message={validationError} />}
      {savedBanner && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-2xl border border-[var(--emerald)]/30 bg-[var(--emerald-soft)] px-4 py-3 text-sm font-semibold text-[var(--emerald)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{savedBanner}</span>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <LineZoneCanvasEditor
            webrtcUrl={webrtcUrl}
            roiPolygon={roiPolygon}
            countingZone={countingZone}
            onChangeRoi={setRoiPolygon}
            onChangeZone={setCountingZone}
          />
        </Card>

        <Card className="space-y-4 p-5">
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">Detection Settings</h2>

          <div>
            <label htmlFor="cal-gate-type" className="ll-label">
              Gate Type
            </label>
            <select
              id="cal-gate-type"
              value={gateType}
              onChange={(e) => setGateType(e.target.value as GateType)}
              className="ll-input mt-1.5"
            >
              <option value="four_wheeler">4-Wheeler Gate</option>
              <option value="motorcycle">Motorcycle Gate</option>
              <option value="mixed">Mixed Gate</option>
            </select>
          </div>

          <BranchListEditor countingZone={countingZone} onChangeZone={setCountingZone} />

          {!(countingZone.branches && countingZone.branches.length > 0) && (
            <div>
              <label htmlFor="cal-direction-mode" className="ll-label">
                Lane Direction
              </label>
              <select
                id="cal-direction-mode"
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
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] px-3.5 py-2.5">
            <div className="min-w-0">
              <label
                htmlFor="cal-show-lines"
                className="block cursor-pointer text-xs font-semibold text-[var(--ink-primary)]"
              >
                Show counting lines
              </label>
              <p className="text-[11px] text-[var(--ink-muted)]">Dashboard &amp; Live Monitor</p>
            </div>
            <button
              id="cal-show-lines"
              type="button"
              role="switch"
              aria-checked={showLinesOverlay}
              onClick={() =>
                setCountingZone((prev) => ({
                  ...prev,
                  show_lines_overlay: !(prev.show_lines_overlay ?? true),
                }))
              }
              className={cn(
                "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--navy)]",
                showLinesOverlay ? "bg-[var(--navy)]" : "bg-[var(--border-card)]",
              )}
            >
              <span
                className={cn(
                  "inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform duration-200 ease-[var(--ease-out-expo)]",
                  showLinesOverlay ? "translate-x-[18px]" : "translate-x-[3px]",
                )}
              />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cal-fps" className="ll-label">
                Target FPS
              </label>
              <input
                id="cal-fps"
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
              <label htmlFor="cal-min-frames" className="ll-label">
                Min Track Frames
              </label>
              <input
                id="cal-min-frames"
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
              <label htmlFor="cal-conf" className="ll-label">
                Confidence Threshold
              </label>
              <span className="font-mono text-xs font-bold text-[var(--ink-primary)] tabular-nums">
                {confidenceThreshold.toFixed(2)}
              </span>
            </div>
            <input
              id="cal-conf"
              type="range"
              min={0.15}
              max={0.85}
              step={0.01}
              value={confidenceThreshold}
              onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
              className="mt-2 w-full accent-[var(--navy)]"
            />
          </div>

          <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Camera Connection
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cal-cam-ip" className="ll-label">
                  Camera IP
                </label>
                <input
                  id="cal-cam-ip"
                  value={cameraIp}
                  onChange={(e) => setCameraIp(e.target.value)}
                  placeholder="192.168.1.50"
                  className="ll-input mt-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="cal-cam-path" className="ll-label">
                  Stream Path
                </label>
                <input
                  id="cal-cam-path"
                  value={cameraRtspPath}
                  onChange={(e) => setCameraRtspPath(e.target.value)}
                  placeholder="/stream1"
                  className="ll-input mt-1.5 font-mono text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cal-cam-user" className="ll-label">
                  Username
                </label>
                <input
                  id="cal-cam-user"
                  value={cameraUsername}
                  onChange={(e) => setCameraUsername(e.target.value)}
                  placeholder="admin"
                  className="ll-input mt-1.5 text-xs"
                />
              </div>
              <div>
                <label htmlFor="cal-cam-pass" className="ll-label">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="cal-cam-pass"
                    type={showPassword ? "text" : "password"}
                    value={cameraPassword}
                    onChange={(e) => setCameraPassword(e.target.value)}
                    placeholder="Camera password"
                    className="ll-input pr-9 text-xs"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 flex items-center px-2.5 text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="border-t border-[var(--border-hairline)] pt-3">
            <button
              type="button"
              onClick={() => setShowAdvanced((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
            >
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform duration-150",
                  showAdvanced && "rotate-180",
                )}
                aria-hidden="true"
              />
              Advanced stream settings
            </button>
            {showAdvanced && (
              <div className="mt-3 space-y-3">
                <div>
                  <label htmlFor="cal-rtsp" className="ll-label">
                    Relay RTSP URL
                  </label>
                  <input
                    id="cal-rtsp"
                    value={rtspUrl}
                    onChange={(e) => setRtspUrl(e.target.value)}
                    className="ll-input mt-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="cal-webrtc" className="ll-label">
                    WebRTC Stream URL
                  </label>
                  <input
                    id="cal-webrtc"
                    value={webrtcUrl}
                    onChange={(e) => setWebrtcUrl(e.target.value)}
                    className="ll-input mt-1.5 font-mono text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>
    </form>
  );
}

export function CameraCalibrationPage() {
  const { cameraId = "" } = useParams<{ cameraId: string }>();
  const { data: camera, isLoading, error, refetch } = useCameraDetail(cameraId);

  if (isLoading) {
    return <LoadingState label="Loading camera calibration..." />;
  }
  if (error) {
    return <ErrorBanner message={error.message} onRetry={() => void refetch()} />;
  }
  if (!camera) {
    return <EmptyState title="Camera not found" />;
  }
  return <CalibrationWorkspace key={`${camera.id}-${camera.config_version}`} camera={camera} />;
}
