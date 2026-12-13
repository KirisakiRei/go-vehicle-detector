import {
  AlertTriangle,
  ChevronDown,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Radar,
  Radio,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState } from "../../../components/ui/States";
import { cn } from "../../../lib/cn";
import { formatDirectionMode, formatGateType } from "../../../lib/format";
import { resolveDirectionMode } from "../../../lib/geometry";
import { buildSourceRtspUrl } from "../../../lib/rtsp";
import type { Camera, DirectionMode, DiscoveredCamera, GateType } from "../../../types/domain";
import { useSites } from "../../sites/hooks/useSites";
import { CameraStatusBadge } from "../components/CameraStatusBadge";
import { useAuth } from "../../auth/AuthGate";
import { PERMISSIONS } from "../../auth/authTypes";
import {
  useCameras,
  useCreateCamera,
  useDeleteCamera,
  useDiscoverCameras,
} from "../hooks/useCameras";

const createCameraSchema = z.object({
  camera_id: z
    .string()
    .trim()
    .min(2, "Camera ID must be at least 2 characters")
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens only"),
  site_id: z.string().trim().min(1, "Select a site"),
  name: z.string().trim().min(2, "Camera name is required").max(120),
  gate_type: z.enum(["four_wheeler", "motorcycle", "mixed"]),
  direction_mode: z.enum(["in", "out", "both"]),
  source_rtsp_url: z.string().trim().max(512),
  rtsp_url: z.string().trim().max(512),
  webrtc_url: z.string().trim().max(512),
});

function slugifyCameraId(rawName: string): string {
  const base = rawName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  if (!base) {
    return "";
  }
  return base.startsWith("cam-") ? base : `cam-${base}`;
}

export function CamerasPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const canCreate = can(PERMISSIONS.CAMERAS_CREATE);
  const canEdit = can(PERMISSIONS.CAMERAS_EDIT);
  const canDelete = can(PERMISSIONS.CAMERAS_DELETE);
  const sitesQuery = useSites();
  const camerasQuery = useCameras();
  const createCamera = useCreateCamera();
  const deleteCamera = useDeleteCamera();
  const discoverCameras = useDiscoverCameras();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Camera | null>(null);

  const [siteId, setSiteId] = useState("");
  const [name, setName] = useState("");
  const [cameraId, setCameraId] = useState("");
  const [customCameraId, setCustomCameraId] = useState(false);
  const [gateType, setGateType] = useState<GateType>("four_wheeler");
  const [directionMode, setDirectionMode] = useState<DirectionMode>("in");

  // Stream source: direct RTSP URL or guided IP + credentials from LAN scan.
  const [selectedDiscovered, setSelectedDiscovered] = useState<DiscoveredCamera | null>(null);
  const [sourceRtspUrl, setSourceRtspUrl] = useState("");
  const [cameraUsername, setCameraUsername] = useState("admin");
  const [cameraPassword, setCameraPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [cameraRtspPath, setCameraRtspPath] = useState("/stream1");

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [rtspUrl, setRtspUrl] = useState("");
  const [webrtcUrl, setWebrtcUrl] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const sites = sitesQuery.data?.items ?? [];
  const effectiveSiteId = siteId || (sites[0]?.code ?? "");
  const effectiveCameraId = customCameraId ? cameraId : slugifyCameraId(name);

  useEffect(() => {
    if (!showCreateModal && !deleteTarget) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowCreateModal(false);
        setDeleteTarget(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showCreateModal, deleteTarget]);

  function resetCreateForm() {
    setName("");
    setCameraId("");
    setCustomCameraId(false);
    setGateType("four_wheeler");
    setDirectionMode("in");
    setSelectedDiscovered(null);
    setSourceRtspUrl("");
    setCameraUsername("admin");
    setCameraPassword("");
    setShowPassword(false);
    setCameraRtspPath("/stream1");
    setShowAdvanced(false);
    setRtspUrl("");
    setWebrtcUrl("");
    setFormError(null);
    discoverCameras.reset();
  }

  function handleOpenCreateModal() {
    resetCreateForm();
    setShowCreateModal(true);
  }

  function handlePickDiscovered(cam: DiscoveredCamera) {
    setSelectedDiscovered(cam);
    if (!name.trim()) {
      setName(cam.name);
    }
    setCameraRtspPath(cam.suggested_rtsp_path || "/stream1");
    setFormError(null);
  }

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (selectedDiscovered && !cameraPassword.trim()) {
      setFormError("Enter the camera password before saving, or switch to manual URL.");
      return;
    }
    const resolvedSourceRtsp = selectedDiscovered
      ? buildSourceRtspUrl(
          selectedDiscovered.ip,
          cameraUsername,
          cameraPassword,
          cameraRtspPath,
        )
      : sourceRtspUrl.trim();

    const parsed = createCameraSchema.safeParse({
      camera_id: effectiveCameraId,
      site_id: effectiveSiteId,
      name,
      gate_type: gateType,
      direction_mode: directionMode,
      source_rtsp_url: resolvedSourceRtsp,
      rtsp_url: rtspUrl,
      webrtc_url: webrtcUrl,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Invalid camera payload");
      return;
    }

    const { direction_mode: selectedDirectionMode, ...cameraFields } = parsed.data;

    createCamera.mutate(
      {
        ...cameraFields,
        source_rtsp_url: cameraFields.source_rtsp_url || undefined,
        rtsp_url: cameraFields.rtsp_url || undefined,
        webrtc_url: cameraFields.webrtc_url || undefined,
        target_fps: 12,
        confidence_threshold: 0.35,
        min_track_frames: 4,
        roi_polygon: [
          { x: 0.1, y: 0.25 },
          { x: 0.9, y: 0.25 },
          { x: 0.95, y: 0.95 },
          { x: 0.05, y: 0.95 },
        ],
        counting_zone: {
          entry_line: [
            { x: 0.15, y: 0.55 },
            { x: 0.85, y: 0.55 },
          ],
          exit_line: [
            { x: 0.15, y: 0.68 },
            { x: 0.85, y: 0.68 },
          ],
          in_direction: "entry_to_exit",
          direction_mode: selectedDirectionMode,
        },
      },
      {
        onSuccess: (created) => {
          setShowCreateModal(false);
          resetCreateForm();
          navigate(`/cameras/${encodeURIComponent(created.camera_id)}/calibrate`);
        },
        onError: (err) => setFormError(err.message),
      },
    );
  }

  function handleConfirmDelete() {
    if (!deleteTarget) {
      return;
    }
    deleteCamera.mutate(deleteTarget.camera_id, {
      onSuccess: () => setDeleteTarget(null),
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">Cameras</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Manage gate cameras, stream links, and counting zones.
          </p>
        </div>
        {canCreate && (
          <Button onClick={handleOpenCreateModal}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Camera
          </Button>
        )}
      </div>

      {camerasQuery.isLoading && <LoadingState label="Loading cameras..." />}
      {camerasQuery.error && (
        <ErrorBanner
          message={camerasQuery.error.message}
          onRetry={() => void camerasQuery.refetch()}
        />
      )}
      {!camerasQuery.isLoading &&
        !camerasQuery.error &&
        (!camerasQuery.data || camerasQuery.data.items.length === 0) && (
          <EmptyState
            title="No cameras added yet"
            description="Create a site first, then add a camera to configure its counting zone."
            action={
              canCreate ? (
                <Button variant="gold" onClick={handleOpenCreateModal}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Camera
                </Button>
              ) : undefined
            }
          />
        )}

      {!camerasQuery.isLoading &&
        !camerasQuery.error &&
        camerasQuery.data &&
        camerasQuery.data.items.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {camerasQuery.data.items.map((cam) => (
              <Card key={cam.id} className="flex flex-col justify-between p-5">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--ink-primary)]">
                        {cam.name}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs text-[var(--ink-muted)]">
                        {cam.camera_id}
                      </p>
                    </div>
                    <CameraStatusBadge status={cam.status} />
                  </div>

                  <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] p-3.5 text-xs">
                    <div>
                      <dt className="text-[11px] font-semibold text-[var(--ink-muted)]">Gate</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                        {formatGateType(cam.gate_type)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold text-[var(--ink-muted)]">Lane</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                        {formatDirectionMode(resolveDirectionMode(cam.counting_zone))}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold text-[var(--ink-muted)]">
                        Frame Rate
                      </dt>
                      <dd className="mt-0.5 font-mono font-semibold text-[var(--ink-primary)] tabular-nums">
                        {cam.effective_fps.toFixed(1)} / {cam.target_fps} FPS
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold text-[var(--ink-muted)]">Location</dt>
                      <dd className="mt-0.5 truncate font-mono font-medium text-[var(--ink-secondary)]">
                        {cam.site_id}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-card)] pt-3.5">
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/live?camera=${encodeURIComponent(cam.camera_id)}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--navy)] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--navy-hover)]"
                    >
                      <Radio className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                      Live
                    </Link>
                    {canEdit && (
                      <Link
                        to={`/cameras/${encodeURIComponent(cam.camera_id)}/calibrate`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand-hover)]"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                        Calibrate
                      </Link>
                    )}
                  </div>

                  {canDelete && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete ${cam.name}`}
                      disabled={deleteCamera.isPending}
                      onClick={() => setDeleteTarget(cam)}
                    >
                      <Trash2 className="h-4 w-4 text-[var(--crimson)]" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}

      {/* Right Slide-Over Drawer: Add Camera with LAN Discovery & Auto Relay Setup */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="register-camera-title"
          className="fixed inset-0 z-50 flex justify-end bg-[#0b1324]/45 backdrop-blur-[2px]"
          onClick={() => setShowCreateModal(false)}
        >
          <aside
            className="relative flex h-full w-full max-w-[560px] flex-col border-l border-[var(--border-card)] bg-[var(--surface-card)] shadow-2xl"
            style={{ animation: "drawerSlideInRight 260ms var(--ease-drawer) both" }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-card)] px-6 py-4">
              <div>
                <h2
                  id="register-camera-title"
                  className="text-base font-bold tracking-tight text-[var(--ink-primary)]"
                >
                  Add Camera
                </h2>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  Scan your local network or paste the camera RTSP address. Stream relay and
                  detection start automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close drawer"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* LAN ONVIF Discovery Strip */}
              <div className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[var(--ink-primary)]">
                      Local Network Discovery
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                      Find ONVIF IP cameras on the same subnet.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={discoverCameras.isPending}
                    onClick={() => discoverCameras.mutate()}
                  >
                    {discoverCameras.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Radar className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                    )}
                    {discoverCameras.isPending ? "Scanning..." : "Scan Network"}
                  </Button>
                </div>

                {discoverCameras.error && (
                  <p className="mt-2.5 text-xs font-medium text-[var(--crimson)]">
                    {discoverCameras.error.message}
                  </p>
                )}

                {discoverCameras.data && discoverCameras.data.length === 0 && (
                  <p className="mt-2.5 text-xs text-[var(--ink-muted)]">
                    No ONVIF cameras replied on this subnet. Enter the RTSP address manually below.
                  </p>
                )}

                {discoverCameras.data && discoverCameras.data.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {discoverCameras.data.map((cam) => {
                      const isPicked = selectedDiscovered?.ip === cam.ip;
                      return (
                        <button
                          key={cam.ip}
                          type="button"
                          onClick={() => handlePickDiscovered(cam)}
                          className={cn(
                            "flex items-center gap-2 rounded-xl border px-3 py-1.5 text-left text-xs transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out-expo)] active:scale-[0.97]",
                            isPicked
                              ? "border-[var(--navy)] bg-[var(--navy)] text-white"
                              : "border-[var(--border-card)] bg-[var(--surface-card)] text-[var(--ink-primary)] hover:bg-[var(--surface-sand)]",
                          )}
                        >
                          <span className="font-semibold">{cam.name}</span>
                          <span
                            className={cn(
                              "font-mono text-[11px]",
                              isPicked ? "text-[var(--gold)]" : "text-[var(--ink-muted)]",
                            )}
                          >
                            {cam.ip}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <form id="add-camera-form" onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cam-site" className="ll-label">
                    Location
                  </label>
                  <select
                    id="cam-site"
                    value={effectiveSiteId}
                    onChange={(e) => setSiteId(e.target.value)}
                    className="ll-input mt-1.5"
                  >
                    <option value="">Select location</option>
                    {sites.map((site) => (
                      <option key={site.id} value={site.code}>
                        {site.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="cam-name" className="ll-label">
                    Camera Name
                  </label>
                  <input
                    id="cam-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="North Entrance R4"
                    className="ll-input mt-1.5"
                  />
                  {effectiveCameraId && !showAdvanced && (
                    <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                      ID: {effectiveCameraId}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="cam-gate-type" className="ll-label">
                    Gate Type
                  </label>
                  <select
                    id="cam-gate-type"
                    value={gateType}
                    onChange={(e) => setGateType(e.target.value as GateType)}
                    className="ll-input mt-1.5"
                  >
                    <option value="four_wheeler">4-Wheeler Gate</option>
                    <option value="motorcycle">Motorcycle Gate</option>
                    <option value="mixed">Mixed Gate</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="cam-direction-mode" className="ll-label">
                    Lane Direction
                  </label>
                  <select
                    id="cam-direction-mode"
                    value={directionMode}
                    onChange={(e) => setDirectionMode(e.target.value as DirectionMode)}
                    className="ll-input mt-1.5"
                  >
                    <option value="in">Entry Only</option>
                    <option value="out">Exit Only</option>
                    <option value="both">Two-Way</option>
                  </select>
                </div>

                {selectedDiscovered ? (
                  <div className="space-y-3 rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] p-3.5 sm:col-span-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--ink-primary)]">
                        Credentials for {selectedDiscovered.ip}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedDiscovered(null)}
                        className="text-[11px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      >
                        Enter URL manually
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label htmlFor="cam-user" className="ll-label">
                          Username
                        </label>
                        <input
                          id="cam-user"
                          value={cameraUsername}
                          onChange={(e) => setCameraUsername(e.target.value)}
                          className="ll-input mt-1 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="cam-pass" className="ll-label">
                          Password
                        </label>
                        <div className="relative mt-1">
                          <input
                            id="cam-pass"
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
                      <div>
                        <label htmlFor="cam-path" className="ll-label">
                          Stream Path
                        </label>
                        <input
                          id="cam-path"
                          value={cameraRtspPath}
                          onChange={(e) => setCameraRtspPath(e.target.value)}
                          className="ll-input mt-1 font-mono text-xs"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="sm:col-span-2">
                    <label htmlFor="cam-source-rtsp" className="ll-label">
                      Camera RTSP Address
                    </label>
                    <input
                      id="cam-source-rtsp"
                      value={sourceRtspUrl}
                      onChange={(e) => setSourceRtspUrl(e.target.value)}
                      placeholder="rtsp://admin:password@192.168.0.60:554/stream1"
                      className="ll-input mt-1.5 font-mono text-xs"
                    />
                  </div>
                )}

                {/* Collapsible Advanced Overrides */}
                <div className="sm:col-span-2">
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
                    Advanced settings
                  </button>

                  {showAdvanced && (
                    <div className="mt-3 grid gap-3 rounded-xl border border-[var(--border-card)] bg-[var(--surface-input)] p-3.5 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label htmlFor="cam-id" className="ll-label">
                          Camera ID
                        </label>
                        <input
                          id="cam-id"
                          value={effectiveCameraId}
                          onChange={(e) => {
                            setCustomCameraId(true);
                            setCameraId(e.target.value);
                          }}
                          placeholder="cam-gate-north-r4"
                          className="ll-input mt-1 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="cam-rtsp" className="ll-label">
                          Relay RTSP Override
                        </label>
                        <input
                          id="cam-rtsp"
                          value={rtspUrl}
                          onChange={(e) => setRtspUrl(e.target.value)}
                          placeholder="Auto from MediaMTX"
                          className="ll-input mt-1 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="cam-webrtc" className="ll-label">
                          WebRTC Override
                        </label>
                        <input
                          id="cam-webrtc"
                          value={webrtcUrl}
                          onChange={(e) => setWebrtcUrl(e.target.value)}
                          placeholder="Auto from MediaMTX"
                          className="ll-input mt-1 font-mono text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {formError && (
                  <p role="alert" className="text-xs font-semibold text-[var(--crimson)] sm:col-span-2">
                    {formError}
                  </p>
                )}
              </form>
            </div>

            {/* Sticky Footer */}
            <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border-card)] bg-[var(--surface-input)]/70 px-6 py-4">
              <Button type="button" variant="secondary" onClick={() => setShowCreateModal(false)}>
                Cancel
              </Button>
              <Button type="submit" form="add-camera-form" disabled={createCamera.isPending}>
                {createCamera.isPending ? "Saving..." : "Save & Calibrate"}
              </Button>
            </div>
          </aside>
        </div>
      )}

      {/* Light Luxury Modal: Delete Camera Confirmation */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-camera-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#152850]/35 p-4 backdrop-blur-xs"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[var(--crimson)]/30 bg-[var(--surface-card)] p-6 shadow-[var(--shadow-card)]"
          >
            <div className="flex items-start gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--crimson-soft)] text-[var(--crimson)]">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2
                  id="delete-camera-title"
                  className="text-base font-bold text-[var(--ink-primary)]"
                >
                  Delete {deleteTarget.name} permanently?
                </h2>
                <p className="mt-0.5 font-mono text-xs text-[var(--ink-secondary)]">
                  {deleteTarget.camera_id} · {deleteTarget.site_id}
                </p>
              </div>
            </div>

            <ul className="mt-4 space-y-1.5 rounded-xl bg-[var(--crimson-soft)] px-4 py-3 text-xs text-[var(--crimson)]">
              <li>• Stream relay, detector tracking, and zone calibration will stop immediately.</li>
              <li>• Past crossing records stay in the event log.</li>
              <li>• This action cannot be undone.</li>
            </ul>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={deleteCamera.isPending}
                onClick={handleConfirmDelete}
              >
                {deleteCamera.isPending ? "Deleting..." : "Delete Permanently"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
