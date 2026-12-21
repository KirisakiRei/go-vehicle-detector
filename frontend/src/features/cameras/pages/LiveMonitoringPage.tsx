import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bike,
  Car,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthGate";
import { PERMISSIONS } from "../../auth/authTypes";
import { Badge } from "../../../components/ui/Badge";
import { EmptyState, UnavailableState, useErrorToast } from "../../../components/ui/States";
import { cn } from "../../../lib/cn";
import { formatDirectionMode, formatNumber, formatVehicleType } from "../../../lib/format";
import { resolveDirectionMode } from "../../../lib/geometry";
import { useI18n, type Locale } from "../../../lib/i18n";
import type { Camera } from "../../../types/domain";
import { useDashboardSummary } from "../../dashboard/hooks/useDashboard";
import { useCrossingEvents } from "../../events/hooks/useCrossingEvents";
import { useSites } from "../../sites/hooks/useSites";
import {
  LiveCameraWall,
  resolveGridSpec,
  type MatrixLayoutMode,
} from "../components/LiveCameraWall";
import { LiveStreamPlayer, type StreamState } from "../components/LiveStreamPlayer";
import { ZoneOverlaySvg } from "../components/ZoneOverlaySvg";
import { useCameras } from "../hooks/useCameras";

const VISIBLE_CAMERA_SLOTS = 3;
const MATRIX_OPTIONS: Array<{ value: MatrixLayoutMode; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "1x1", label: "1×1" },
  { value: "2x2", label: "2×2" },
  { value: "4x2", label: "4×2" },
  { value: "3x3", label: "3×3" },
  { value: "4x4", label: "4×4" },
];

function formatLocalTimeOnly(isoUtc: string, locale: Locale): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return isoUtc;
  }
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

function pickDefaultCamera(cameras: Camera[], requestedId: string | null): Camera | null {
  if (cameras.length === 0) {
    return null;
  }
  if (requestedId) {
    const exact = cameras.find((cam) => cam.camera_id === requestedId);
    if (exact) {
      return exact;
    }
  }
  return (
    cameras.find((cam) => cam.status === "online" && Boolean(cam.webrtc_url.trim())) ??
    cameras.find((cam) => Boolean(cam.webrtc_url.trim())) ??
    cameras[0] ??
    null
  );
}

function useFlashOnIncrease(value: number): boolean {
  const prevRef = useRef<number>(value);
  const [flashing, setFlashing] = useState(false);

  useEffect(() => {
    if (value > prevRef.current) {
      setFlashing(true);
      const timer = window.setTimeout(() => setFlashing(false), 380);
      prevRef.current = value;
      return () => window.clearTimeout(timer);
    }
    prevRef.current = value;
    return undefined;
  }, [value]);

  return flashing;
}

function LiveMonitorSkeleton({ locale }: { locale: Locale }) {
  return (
    <div
      className="space-y-4"
      aria-label={locale === "id" ? "Memuat Live Monitor" : "Loading live monitor"}
    >
      <div className="h-7 w-40 animate-pulse rounded-lg bg-[var(--surface-sand)]" />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="aspect-video w-full animate-pulse rounded-2xl bg-[var(--surface-sand)]" />
        <div className="h-[440px] w-full animate-pulse rounded-2xl bg-[var(--surface-sand)]" />
      </div>
    </div>
  );
}

export function LiveMonitoringPage() {
  const { locale, t } = useI18n();
  const inUpper = locale === "id" ? "MASUK" : "IN";
  const outUpper = locale === "id" ? "KELUAR" : "OUT";
  const { can } = useAuth();
  const canCalibrate = can(PERMISSIONS.CAMERAS_EDIT);
  const [searchParams, setSearchParams] = useSearchParams();
  const [layoutMode, setLayoutMode] = useState<MatrixLayoutMode>(() =>
    searchParams.get("camera") ? "1x1" : "auto",
  );
  const [wallPage, setWallPage] = useState(0);
  const [drawerCameraId, setDrawerCameraId] = useState<string | null>(null);
  const [showWallLines, setShowWallLines] = useState(true);
  const [overlayOverrides, setOverlayOverrides] = useState<Record<string, boolean>>({});
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const [streamState, setStreamState] = useState<StreamState>("idle");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [listOffset, setListOffset] = useState(0);
  const [cameraSearch, setCameraSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "issues">("all");
  const [locationFilter, setLocationFilter] = useState("");
  const [gateFilter, setGateFilter] = useState<"all" | "motorcycle" | "four_wheeler">("all");

  const stageRef = useRef<HTMLDivElement | null>(null);
  const wallRef = useRef<HTMLDivElement | null>(null);

  const camerasQuery = useCameras({ per_page: 100 });
  const sitesQuery = useSites();
  const cameras = useMemo(() => camerasQuery.data?.items ?? [], [camerasQuery.data?.items]);
  const sites = useMemo(() => sitesQuery.data?.items ?? [], [sitesQuery.data?.items]);
  const siteNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sites) {
      map.set(s.code, s.name);
    }
    return map;
  }, [sites]);

  const fleetCounts = useMemo(() => {
    let online = 0;
    let issues = 0;
    for (const cam of cameras) {
      if (cam.status === "online") {
        online += 1;
      } else {
        issues += 1;
      }
    }
    return { total: cameras.length, online, issues };
  }, [cameras]);

  const filteredCameras = useMemo(() => {
    const q = cameraSearch.trim().toLowerCase();
    return cameras.filter((cam) => {
      if (statusFilter === "online" && cam.status !== "online") {
        return false;
      }
      if (statusFilter === "issues" && cam.status === "online") {
        return false;
      }
      if (locationFilter && cam.site_id !== locationFilter) {
        return false;
      }
      if (gateFilter !== "all" && cam.gate_type !== gateFilter) {
        return false;
      }
      if (q) {
        const locName = siteNameByCode.get(cam.site_id) ?? "";
        const hay = `${cam.name} ${cam.camera_id} ${cam.site_id} ${locName} ${cam.assigned_worker ?? ""}`.toLowerCase();
        if (!hay.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [cameras, cameraSearch, statusFilter, locationFilter, gateFilter, siteNameByCode]);

  const requestedCameraId = searchParams.get("camera");
  const activeCamera = useMemo(
    () =>
      pickDefaultCamera(
        filteredCameras.length > 0 ? filteredCameras : cameras,
        requestedCameraId,
      ),
    [filteredCameras, cameras, requestedCameraId],
  );
  const showOverlay = activeCamera
    ? (overlayOverrides[activeCamera.camera_id] ??
      activeCamera.counting_zone.show_lines_overlay ??
      true)
    : false;

  const resolvedWallSpec = useMemo(
    () => resolveGridSpec(layoutMode, filteredCameras.length),
    [layoutMode, filteredCameras.length],
  );
  const isGridMode = resolvedWallSpec.effectiveMode !== "1x1";
  const drawerCamera = useMemo(
    () =>
      isGridMode && drawerCameraId
        ? (cameras.find((cam) => cam.camera_id === drawerCameraId) ?? null)
        : null,
    [isGridMode, drawerCameraId, cameras],
  );
  const inspectedCamera = isGridMode ? drawerCamera : activeCamera;
  const inspectedCameraId = inspectedCamera?.camera_id ?? "";

  const summaryQuery = useDashboardSummary(
    { camera_id: inspectedCameraId },
    { enabled: Boolean(inspectedCameraId) },
  );
  const allSummaryQuery = useDashboardSummary({});
  const recentEventsQuery = useCrossingEvents(
    {
      camera_id: inspectedCameraId,
      page: 1,
      per_page: 12,
    },
    { enabled: Boolean(inspectedCameraId) },
  );

  const totalIn = summaryQuery.data?.total_in ?? 0;
  const totalOut = summaryQuery.data?.total_out ?? 0;
  const netInside = summaryQuery.data?.net_inside ?? 0;
  const r4 = summaryQuery.data?.by_vehicle_type.four_wheeler ?? { in: 0, out: 0 };
  const moto = summaryQuery.data?.by_vehicle_type.motorcycle ?? { in: 0, out: 0 };

  const flashIn = useFlashOnIncrease(totalIn);
  const flashOut = useFlashOnIncrease(totalOut);

  const countsByCamera = useMemo(() => {
    const map = new Map<string, { in: number; out: number }>();
    for (const row of allSummaryQuery.data?.camera_breakdown ?? []) {
      map.set(row.camera_id, { in: row.count_in, out: row.count_out });
    }
    return map;
  }, [allSummaryQuery.data?.camera_breakdown]);

  const maxListOffset = Math.max(0, filteredCameras.length - VISIBLE_CAMERA_SLOTS);
  const clampedOffset = Math.min(listOffset, maxListOffset);
  const visibleCameras = useMemo(
    () => filteredCameras.slice(clampedOffset, clampedOffset + VISIBLE_CAMERA_SLOTS),
    [filteredCameras, clampedOffset],
  );
  const canPrevList = clampedOffset > 0;
  const canNextList = clampedOffset < maxListOffset;

  const handleSelectCamera = useCallback(
    (cameraId: string) => {
      setSearchParams({ camera: cameraId }, { replace: true });
      setReconnectNonce(0);
    },
    [setSearchParams],
  );

  const handleFocusFromWall = useCallback(
    (cameraId: string) => {
      setSearchParams({ camera: cameraId }, { replace: true });
      setDrawerCameraId(null);
      setLayoutMode("1x1");
      setReconnectNonce(0);
    },
    [setSearchParams],
  );

  const handleExitFullscreen = useCallback(() => {
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {
        setIsFullscreen(false);
      });
    } else {
      setIsFullscreen(false);
    }
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      handleExitFullscreen();
      return;
    }
    const node = isGridMode ? wallRef.current : stageRef.current;
    if (node && node.requestFullscreen) {
      void node
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => setIsFullscreen(true));
    } else {
      setIsFullscreen(true);
    }
  }, [isFullscreen, isGridMode, handleExitFullscreen]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (!isFullscreen && !drawerCamera) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      if (drawerCamera) {
        setDrawerCameraId(null);
      } else if (isFullscreen) {
        handleExitFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreen, drawerCamera, handleExitFullscreen]);

  useErrorToast(
    camerasQuery.error,
    locale === "id" ? "Gagal memuat daftar kamera" : "Unable to load cameras",
  );
  useErrorToast(
    summaryQuery.error,
    locale === "id" ? "Gagal memuat penghitung gerbang" : "Unable to load gate counter",
  );

  if (camerasQuery.isLoading) {
    return <LiveMonitorSkeleton locale={locale} />;
  }

  if (camerasQuery.error) {
    return (
      <UnavailableState
        title={locale === "id" ? "Daftar kamera belum tersedia" : "Camera list unavailable"}
        onRetry={() => void camerasQuery.refetch()}
      />
    );
  }

  if (!activeCamera) {
    return (
      <EmptyState
        title={t("cam.emptyTitle")}
        description={t("live.noCamerasDesc")}
      />
    );
  }

  const inspectedDirectionMode = resolveDirectionMode(
    (inspectedCamera ?? activeCamera).counting_zone,
  );
  const showIn = inspectedDirectionMode === "in" || inspectedDirectionMode === "both";
  const showOut = inspectedDirectionMode === "out" || inspectedDirectionMode === "both";
  const isBidirectional = inspectedDirectionMode === "both";
  const recentEvents = recentEventsQuery.data?.items ?? [];

  const streamBadgeLabel =
    streamState === "live"
      ? t("shell.live").toUpperCase()
      : streamState === "reconnecting"
        ? t("status.reconnecting").toUpperCase()
        : streamState === "connecting"
          ? t("status.connecting").toUpperCase()
          : streamState === "offline"
            ? t("status.offline").toUpperCase()
            : streamState.toUpperCase();

  const renderTelemetryPanelContent = () => (
    <>
      {/* Section 1: Direction-aware Gate Counters */}
      <div className="shrink-0 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              {t("live.gateCounter")}
            </h2>
            <span className="rounded-md bg-[var(--surface-sand)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
              {formatDirectionMode(inspectedDirectionMode, locale)}
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--emerald)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--emerald)]" aria-hidden="true" />
            {t("shell.live")}
          </span>
        </div>

        {summaryQuery.error ? (
          <div className="mt-3">
            <UnavailableState
              title={locale === "id" ? "Data penghitung belum tersedia" : "Counter data unavailable"}
              onRetry={() => void summaryQuery.refetch()}
            />
          </div>
        ) : (
          <>
            <div className={cn("mt-3 grid gap-2.5", isBidirectional ? "grid-cols-2" : "grid-cols-1")}>
              {showIn && (
                <div
                  className={cn(
                    "rounded-xl border border-[var(--border-card)] p-3 transition-colors duration-200 ease-[var(--ease-out-expo)]",
                    flashIn ? "bg-[var(--emerald-soft)]" : "bg-[var(--surface-input)]",
                  )}
                >
                  <div className="flex items-center justify-between text-xs font-bold text-[var(--ink-secondary)]">
                    <span>{inUpper}</span>
                    <ArrowDownLeft className="h-3.5 w-3.5 text-[var(--emerald)]" aria-hidden="true" />
                  </div>
                  <p className="mt-1 text-3xl font-bold tracking-tight text-[var(--ink-primary)] tabular-nums">
                    {formatNumber(totalIn)}
                  </p>
                </div>
              )}

              {showOut && (
                <div
                  className={cn(
                    "rounded-xl border border-[var(--border-card)] p-3 transition-colors duration-200 ease-[var(--ease-out-expo)]",
                    flashOut ? "bg-[var(--gold-soft)]" : "bg-[var(--surface-input)]",
                  )}
                >
                  <div className="flex items-center justify-between text-xs font-bold text-[var(--ink-secondary)]">
                    <span>{outUpper}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                  </div>
                  <p className="mt-1 text-3xl font-bold tracking-tight text-[var(--gold)] tabular-nums">
                    {formatNumber(totalOut)}
                  </p>
                </div>
              )}
            </div>

            {isBidirectional && (
              <div className="mt-2.5 flex items-center justify-between rounded-xl bg-[var(--navy)] px-3.5 py-2 text-white">
                <span className="text-xs font-semibold text-[var(--gold)]">
                  {t("dash.netInside")}
                </span>
                <span className="text-sm font-bold text-white tabular-nums">
                  {formatNumber(netInside)}
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Section 2: Vehicle Type Breakdown */}
      <div className="shrink-0 p-4">
        <h3 className="text-xs font-bold text-[var(--ink-secondary)]">
          {t("live.vehicleBreakdown")}
        </h3>
        <div className="mt-2 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-[var(--ink-primary)]">
              <Car className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              <span className="font-semibold">{t("common.fourWheeler")}</span>
            </div>
            <div className="flex items-center gap-2 tabular-nums">
              {showIn && (
                <span className="font-bold text-[var(--ink-primary)]">
                  {formatNumber(r4.in)} {inUpper}
                </span>
              )}
              {isBidirectional && (
                <span className="text-[var(--border-strong)]" aria-hidden="true">
                  /
                </span>
              )}
              {showOut && (
                <span className="font-bold text-[var(--gold)]">
                  {formatNumber(r4.out)} {outUpper}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-[var(--ink-primary)]">
              <Bike className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              <span className="font-semibold">{t("common.motorcycle")}</span>
            </div>
            <div className="flex items-center gap-2 tabular-nums">
              {showIn && (
                <span className="font-bold text-[var(--ink-primary)]">
                  {formatNumber(moto.in)} {inUpper}
                </span>
              )}
              {isBidirectional && (
                <span className="text-[var(--border-strong)]" aria-hidden="true">
                  /
                </span>
              )}
              {showOut && (
                <span className="font-bold text-[var(--gold)]">
                  {formatNumber(moto.out)} {outUpper}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Recent Crossings Feed */}
      <div className="flex min-h-0 flex-1 flex-col p-4">
        <div className="flex shrink-0 items-center justify-between">
          <h3 className="text-xs font-bold text-[var(--ink-secondary)]">
            {t("live.recentCrossings")}
          </h3>
          <Link
            to={`/events?camera_id=${encodeURIComponent(inspectedCameraId)}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
          >
            {t("live.fullLog")}
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        {recentEventsQuery.isLoading ? (
          <div className="mt-2.5 space-y-2">
            <div className="h-8 animate-pulse rounded-lg bg-[var(--surface-sand)]" />
            <div className="h-8 animate-pulse rounded-lg bg-[var(--surface-sand)]" />
          </div>
        ) : recentEvents.length === 0 ? (
          <p className="mt-2.5 rounded-xl bg-[var(--surface-input)] px-3 py-3 text-xs text-[var(--ink-secondary)]">
            {t("live.noRecentCrossings")}
          </p>
        ) : (
          <ul className="mt-2.5 min-h-0 flex-1 divide-y divide-[var(--border-card)] overflow-y-auto pr-1">
            {recentEvents.map((evt) => (
              <li
                key={evt.event_id}
                className="flex items-center justify-between gap-2 py-2 text-xs first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Badge tone={evt.direction === "in" ? "emerald" : "gold"}>
                    {evt.direction === "in" ? inUpper : outUpper}
                  </Badge>
                  <span className="truncate font-semibold text-[var(--ink-primary)]">
                    {formatVehicleType(evt.vehicle_type, locale)}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    #{evt.track_id}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2 tabular-nums">
                  <span className="text-[var(--ink-secondary)]">
                    {Math.round(evt.confidence * 100)}%
                  </span>
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    {formatLocalTimeOnly(evt.crossed_at, locale)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );

  return (
    <div
      className={cn(
        "flex flex-col gap-3",
        !isGridMode && "xl:h-[calc(100vh-108px)] xl:overflow-hidden",
      )}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
            {t("live.title")}
          </h1>
          <div className="flex items-center gap-1 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                setStatusFilter("all");
                setListOffset(0);
                setWallPage(0);
              }}
              className={cn(
                "rounded-lg px-2 py-1 transition-colors",
                statusFilter === "all"
                  ? "bg-[var(--ink-primary)] text-[var(--surface-card)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
              )}
            >
              {t("live.all")} {fleetCounts.total}
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter("online");
                setListOffset(0);
                setWallPage(0);
              }}
              className={cn(
                "rounded-lg px-2 py-1 transition-colors",
                statusFilter === "online"
                  ? "bg-[var(--emerald)] text-white"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
              )}
            >
              {t("live.online")} {fleetCounts.online}
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter("issues");
                setListOffset(0);
                setWallPage(0);
              }}
              className={cn(
                "rounded-lg px-2 py-1 transition-colors",
                statusFilter === "issues"
                  ? "bg-amber-500 text-white"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
              )}
            >
              {t("live.issues")} {fleetCounts.issues}
            </button>
          </div>

          {/* Standard CCTV Matrix Layout Switcher */}
          <div
            role="group"
            aria-label={locale === "id" ? "Tata letak dinding kamera" : "Camera wall layout"}
            className="flex items-center gap-0.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] p-0.5 text-[11px] font-semibold"
          >
            {MATRIX_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={layoutMode === opt.value}
                onClick={() => {
                  setLayoutMode(opt.value);
                  setWallPage(0);
                }}
                className={cn(
                  "rounded-lg px-2 py-1 transition-colors",
                  layoutMode === opt.value
                    ? "bg-[var(--navy)] text-white"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                )}
              >
                {opt.value === "auto" ? t("common.auto") : opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sites.length > 0 && (
            <select
              value={locationFilter}
              onChange={(e) => {
                setLocationFilter(e.target.value);
                setListOffset(0);
                setWallPage(0);
              }}
              aria-label={locale === "id" ? "Filter berdasarkan lokasi" : "Filter by location"}
              className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] focus:border-[var(--gold)] focus:outline-none"
            >
              <option value="">{t("shell.allLocations")}</option>
              {sites.map((site) => (
                <option key={site.id} value={site.code}>
                  {site.name}
                </option>
              ))}
            </select>
          )}
          {fleetCounts.total > VISIBLE_CAMERA_SLOTS && (
            <>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={cameraSearch}
                  onChange={(e) => {
                    setCameraSearch(e.target.value);
                    setListOffset(0);
                    setWallPage(0);
                  }}
                  placeholder={t("live.searchPlaceholder")}
                  aria-label={locale === "id" ? "Cari kamera" : "Search cameras"}
                  className="w-44 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--gold)] focus:outline-none"
                />
              </div>
              <select
                value={gateFilter}
                onChange={(e) => {
                  setGateFilter(e.target.value as "all" | "motorcycle" | "four_wheeler");
                  setListOffset(0);
                  setWallPage(0);
                }}
                aria-label={locale === "id" ? "Filter berdasarkan jenis gerbang" : "Filter by gate type"}
                className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] focus:border-[var(--gold)] focus:outline-none"
              >
                <option value="all">{t("shell.allGates")}</option>
                <option value="motorcycle">{t("common.motorcycle")}</option>
                <option value="four_wheeler">{t("common.fourWheeler")}</option>
              </select>
            </>
          )}
          {isGridMode ? (
            <>
              <button
                type="button"
                aria-pressed={showWallLines}
                onClick={() => setShowWallLines((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--surface-sand-hover)]"
              >
                {showWallLines ? (
                  <Eye className="h-3.5 w-3.5 text-[var(--emerald)]" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                )}
                <span>{showWallLines ? t("live.lineOn") : t("live.lineOff")}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label={
                  isFullscreen
                    ? locale === "id"
                      ? "Keluar layar penuh"
                      : "Exit fullscreen"
                    : locale === "id"
                      ? "Masuk layar penuh"
                      : "Enter fullscreen"
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--surface-sand-hover)]"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isFullscreen ? t("live.exitFullscreen") : t("live.wallFullscreen")}</span>
              </button>
            </>
          ) : canCalibrate ? (
            <Link
              to={`/cameras/${encodeURIComponent(activeCamera.camera_id)}/calibrate`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition-[transform,background-color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--surface-sand-hover)] active:scale-[0.97]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
              {t("live.calibrateLines")}
            </Link>
          ) : null}
        </div>
      </div>

      {isGridMode ? (
        filteredCameras.length === 0 ? (
          <EmptyState
            title={t("live.noMatchTitle")}
            description={t("live.noMatchDesc")}
          />
        ) : (
          <LiveCameraWall
            cameras={filteredCameras}
            layoutMode={layoutMode}
            page={wallPage}
            onPageChange={(nextPage) => {
              setWallPage(nextPage);
              setDrawerCameraId(null);
            }}
            countsByCamera={countsByCamera}
            showLineOverlay={showWallLines}
            isFullscreen={isFullscreen}
            wallRef={wallRef}
            selectedCameraId={drawerCamera?.camera_id ?? null}
            onSelectCamera={(cameraId) =>
              setDrawerCameraId((prev) => (prev === cameraId ? null : cameraId))
            }
            onFocusCamera={handleFocusFromWall}
          />
        )
      ) : (
      <div className="grid grid-cols-1 gap-4 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Left: Exact 16:9 Viewport + Centered Symmetric Camera Switcher */}
        <section
          className="flex min-h-0 min-w-0 flex-col gap-3"
          aria-label={locale === "id" ? "Tayangan langsung kamera" : "Live camera feed"}
        >
          <div
            ref={stageRef}
            className={cn(
              "relative overflow-hidden bg-[#0b1324]",
              isFullscreen
                ? "fixed inset-0 z-50 h-screen w-screen rounded-none border-0"
                : "aspect-video w-full rounded-2xl border border-[var(--border-card)] shadow-[var(--shadow-card)] xl:mx-auto xl:max-w-[calc((100vh-220px)*16/9)]",
            )}
          >
            <LiveStreamPlayer
              key={`${activeCamera.camera_id}-${activeCamera.webrtc_url}-${reconnectNonce}`}
              webrtcUrl={activeCamera.webrtc_url}
              hideStatusBadge
              onStateChange={setStreamState}
              className="h-full w-full"
            />
            <div
              className={cn(
                "pointer-events-none absolute inset-0 transition-opacity duration-200 ease-[var(--ease-out-expo)]",
                showOverlay ? "opacity-100" : "opacity-0",
              )}
            >
              <ZoneOverlaySvg
                countingZone={activeCamera.counting_zone}
                exitOnly
                flash={flashIn || flashOut}
              />
            </div>

            {/* Top-right status pill so top-left CCTV OSD clock stays unobstructed */}
            <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#152850]/80 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    streamState === "live"
                      ? "bg-emerald-400"
                      : streamState === "connecting" || streamState === "reconnecting"
                        ? "bg-[var(--gold)]"
                        : "bg-rose-400",
                  )}
                  aria-hidden="true"
                />
                {streamBadgeLabel}
              </span>
              <span className="rounded-full bg-[#152850]/80 px-2.5 py-1 text-[11px] font-semibold text-white tabular-nums backdrop-blur-sm">
                {activeCamera.effective_fps.toFixed(1)} FPS
              </span>
            </div>

            {/* Minimal icon-only controls inside the frame without blocking the feed */}
            <div className="absolute right-3 bottom-3 flex items-center gap-2 text-white">
              <button
                type="button"
                onClick={() =>
                  setOverlayOverrides((prev) => ({
                    ...prev,
                    [activeCamera.camera_id]: !showOverlay,
                  }))
                }
                aria-pressed={showOverlay}
                aria-label={
                  showOverlay
                    ? locale === "id"
                      ? "Sembunyikan garis hitung"
                      : "Hide counting lines"
                    : locale === "id"
                      ? "Tampilkan garis hitung"
                      : "Show counting lines"
                }
                title={
                  showOverlay
                    ? locale === "id"
                      ? "Sembunyikan garis hitung"
                      : "Hide counting lines"
                    : locale === "id"
                      ? "Tampilkan garis hitung"
                      : "Show counting lines"
                }
                className="flex h-8 w-8 items-center justify-center rounded-full text-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] transition-[transform,color,background-color] duration-150 hover:bg-black/30 hover:text-white active:scale-95"
              >
                {showOverlay ? (
                  <Eye className="h-[18px] w-[18px] text-emerald-400" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setReconnectNonce((n) => n + 1)}
                disabled={!activeCamera.webrtc_url.trim()}
                aria-label={t("live.reconnect")}
                title={t("live.reconnect")}
                className="flex h-8 w-8 items-center justify-center rounded-full text-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] transition-[transform,color,background-color] duration-150 hover:bg-black/30 hover:text-white active:scale-95 disabled:opacity-35"
              >
                <RefreshCw className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label={
                  isFullscreen
                    ? locale === "id"
                      ? "Keluar layar penuh"
                      : "Exit fullscreen"
                    : locale === "id"
                      ? "Masuk layar penuh"
                      : "Enter fullscreen"
                }
                title={
                  isFullscreen
                    ? locale === "id"
                      ? "Keluar layar penuh"
                      : "Exit fullscreen"
                    : locale === "id"
                      ? "Masuk layar penuh"
                      : "Enter fullscreen"
                }
                className="flex h-8 w-8 items-center justify-center rounded-full text-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] transition-[transform,color,background-color] duration-150 hover:bg-black/30 hover:text-white active:scale-95"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-[18px] w-[18px]" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-[18px] w-[18px]" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Camera Switcher aligned symmetrically beneath the 16:9 frame */}
          {cameras.length > 1 && (
            <div className="flex w-full shrink-0 items-center justify-center gap-2 xl:mx-auto xl:max-w-[calc((100vh-220px)*16/9)]">
              <button
                type="button"
                aria-label={locale === "id" ? "Kamera sebelumnya" : "Previous cameras"}
                title={
                  canPrevList
                    ? locale === "id"
                      ? "Tampilkan kamera sebelumnya"
                      : "Show previous cameras"
                    : locale === "id"
                      ? "Tidak ada kamera sebelumnya"
                      : "No previous cameras"
                }
                disabled={!canPrevList}
                onClick={() => setListOffset((prev) => Math.max(0, Math.min(prev, maxListOffset) - 1))}
                className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-card)] transition-colors hover:bg-[var(--surface-sand)] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              <div
                className="flex min-w-0 flex-1 items-center justify-center gap-2"
                role="tablist"
                aria-label={locale === "id" ? "Pilih kamera aktif" : "Select active camera"}
              >
                {visibleCameras.map((cam) => {
                  const isSelected = cam.camera_id === activeCamera.camera_id;
                  const counts = countsByCamera.get(cam.camera_id) ?? { in: 0, out: 0 };
                  const camMode = resolveDirectionMode(cam.counting_zone);
                  const countSummary =
                    camMode === "in"
                      ? `${inUpper} ${formatNumber(counts.in)}`
                      : camMode === "out"
                        ? `${outUpper} ${formatNumber(counts.out)}`
                        : `${inUpper} ${formatNumber(counts.in)} · ${outUpper} ${formatNumber(counts.out)}`;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => handleSelectCamera(cam.camera_id)}
                      className={cn(
                        "flex min-w-0 flex-1 items-center justify-between gap-3 rounded-2xl border px-3.5 py-2 text-left transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out-expo)] active:scale-[0.98]",
                        isSelected
                          ? "border-[var(--navy)] bg-[var(--navy)] text-white shadow-[var(--shadow-card)]"
                          : "border-[var(--border-card)] bg-[var(--surface-card)] text-[var(--ink-primary)] hover:bg-[var(--surface-sand)]",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            "h-2 w-2 shrink-0 rounded-full",
                            cam.status === "online"
                              ? "bg-[var(--emerald)]"
                              : cam.status === "reconnecting" || cam.status === "degraded"
                                ? "bg-[var(--gold)]"
                                : "bg-[var(--crimson)]",
                          )}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold">{cam.name}</p>
                          <p
                            className={cn(
                              "mt-0.5 truncate text-[11px] tabular-nums",
                              isSelected ? "text-white/75" : "text-[var(--ink-secondary)]",
                            )}
                          >
                            {countSummary}
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 text-[11px] font-semibold tabular-nums",
                          isSelected ? "text-[var(--gold)]" : "text-[var(--ink-muted)]",
                        )}
                      >
                        {cam.effective_fps > 0 ? `${cam.effective_fps.toFixed(0)} FPS` : "—"}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-label={locale === "id" ? "Kamera berikutnya" : "Next cameras"}
                title={
                  canNextList
                    ? locale === "id"
                      ? "Tampilkan kamera berikutnya"
                      : "Show next cameras"
                    : locale === "id"
                      ? "Tidak ada kamera lagi"
                      : "No more cameras"
                }
                disabled={!canNextList}
                onClick={() =>
                  setListOffset((prev) => Math.min(maxListOffset, Math.min(prev, maxListOffset) + 1))
                }
                className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-[var(--shadow-card)] transition-colors hover:bg-[var(--surface-sand)] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>

        {/* Right: Gate Counter & Recent Crossings Panel (locked height on desktop) */}
        <aside
          aria-label={locale === "id" ? "Panel penghitung gerbang langsung" : "Live gate counter panel"}
          className="flex min-h-0 flex-col divide-y divide-[var(--border-card)] overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] shadow-[var(--shadow-card)]"
        >
          {renderTelemetryPanelContent()}
        </aside>
      </div>
      )}

      {/* Multi-View Right Slide-Over Drawer (opens only when a wall tile is clicked) */}
      {isGridMode && drawerCamera && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setDrawerCameraId(null)}
            className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[1px] transition-opacity duration-200"
          />
          <aside
            role="dialog"
            aria-modal="false"
            aria-label={
              locale === "id"
                ? `Detail realtime ${drawerCamera.name}`
                : `${drawerCamera.name} realtime details`
            }
            data-testid="wall-camera-drawer"
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[380px] flex-col border-l border-[var(--border-card)] bg-[var(--surface-card)] shadow-[-12px_0_32px_-8px_rgba(11,19,36,0.35)] transition-transform duration-200 ease-[var(--ease-out-expo)]"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-card)] px-4 py-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "h-2 w-2 shrink-0 rounded-full",
                      drawerCamera.status === "online"
                        ? "bg-[var(--emerald)]"
                        : drawerCamera.status === "reconnecting" || drawerCamera.status === "degraded"
                          ? "bg-[var(--gold)]"
                          : "bg-[var(--crimson)]",
                    )}
                    aria-hidden="true"
                  />
                  <h2 className="truncate text-sm font-bold text-[var(--ink-primary)]">
                    {drawerCamera.name}
                  </h2>
                </div>
                <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--ink-secondary)]">
                  {drawerCamera.camera_id} · {drawerCamera.effective_fps.toFixed(1)} FPS
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerCameraId(null)}
                aria-label={t("common.close")}
                title={t("common.close")}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col divide-y divide-[var(--border-card)] overflow-hidden">
              {renderTelemetryPanelContent()}
            </div>

            <div className="flex shrink-0 items-center gap-2 border-t border-[var(--border-card)] bg-[var(--surface-canvas)]/70 p-3">
              <button
                type="button"
                onClick={() => handleFocusFromWall(drawerCamera.camera_id)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--navy)] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[var(--navy-hover)]"
              >
                <Maximize2 className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                {locale === "id" ? "Buka Fokus 1×1" : "Open 1×1 Focus"}
              </button>
              {canCalibrate && (
                <Link
                  to={`/cameras/${encodeURIComponent(drawerCamera.camera_id)}/calibrate`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--surface-sand-hover)]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                  {t("cam.calibrate")}
                </Link>
              )}
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
