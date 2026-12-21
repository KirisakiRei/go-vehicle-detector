import { Bike, Car, ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { EmptyState, LoadingState, UnavailableState, useErrorToast } from "../../../components/ui/States";
import { cn } from "../../../lib/cn";
import { formatNumber } from "../../../lib/format";
import { useI18n, type MessageKey } from "../../../lib/i18n";
import type { CameraStatus, GateType } from "../../../types/domain";
import { useCameras } from "../../cameras/hooks/useCameras";
import { useSites } from "../../sites/hooks/useSites";
import { HourlyTrafficChart } from "../components/HourlyTrafficChart";
import { LiveMonitorRail, type MonitorRailCamera } from "../components/LiveMonitorRail";
import { useDashboardHourly, useDashboardSummary } from "../hooks/useDashboard";

type GateFilterValue = "" | GateType;

const GATES_PER_PAGE = 6;

const GATE_FILTERS: Array<{ value: GateFilterValue; labelKey: MessageKey }> = [
  { value: "", labelKey: "common.all" },
  { value: "four_wheeler", labelKey: "common.fourWheeler" },
  { value: "motorcycle", labelKey: "common.motorcycle" },
  { value: "mixed", labelKey: "common.mixed" },
];

function shortGateType(gateType: GateType, t: (key: MessageKey) => string): string {
  switch (gateType) {
    case "four_wheeler":
      return t("common.fourWheeler");
    case "motorcycle":
      return t("common.motorcycle");
    case "mixed":
      return t("common.mixed");
  }
}

function gateStatusVisual(
  status: CameraStatus,
  t: (key: MessageKey) => string,
): {
  dotClass: string;
  labelClass: string;
  label: string | null;
} {
  switch (status) {
    case "online":
      return { dotClass: "bg-[var(--emerald)]", labelClass: "text-[var(--emerald)]", label: null };
    case "degraded":
      return {
        dotClass: "bg-[var(--amber)]",
        labelClass: "text-[var(--amber)]",
        label: t("status.degraded"),
      };
    case "reconnecting":
      return {
        dotClass: "bg-[var(--reconnecting)]",
        labelClass: "text-[var(--reconnecting)]",
        label: t("status.reconnecting"),
      };
    case "offline":
      return {
        dotClass: "bg-[var(--crimson)]",
        labelClass: "text-[var(--crimson)]",
        label: t("status.offline"),
      };
  }
}

export function DashboardPage() {
  const { locale, t } = useI18n();
  const [siteId, setSiteId] = useState("");
  const [gateFilter, setGateFilter] = useState<GateFilterValue>("");
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(null);
  const [gatePage, setGatePage] = useState(0);

  const filterGroupRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const sitesQuery = useSites();
  const summaryQuery = useDashboardSummary({ site_id: siteId });
  const hourlyQuery = useDashboardHourly({ site_id: siteId });
  const camerasQuery = useCameras({ site_id: siteId || undefined, per_page: 100 });

  const filteredCameras = useMemo(() => {
    const breakdown = summaryQuery.data?.camera_breakdown ?? [];
    if (!gateFilter) {
      return breakdown;
    }
    return breakdown.filter((cam) => cam.gate_type === gateFilter);
  }, [summaryQuery.data?.camera_breakdown, gateFilter]);

  const spotlightCameras = useMemo<MonitorRailCamera[]>(() => {
    const detailsByCameraId = new Map(
      (camerasQuery.data?.items ?? []).map((cam) => [cam.camera_id, cam]),
    );
    return filteredCameras.map((cam) => {
      const detail = detailsByCameraId.get(cam.camera_id);
      return {
        ...cam,
        webrtc_url: detail?.webrtc_url ?? "",
        counting_zone: detail?.counting_zone,
      };
    });
  }, [filteredCameras, camerasQuery.data?.items]);

  const activeCameraId = useMemo(() => {
    if (spotlightCameras.length === 0) {
      return null;
    }
    if (selectedCameraId && spotlightCameras.some((cam) => cam.camera_id === selectedCameraId)) {
      return selectedCameraId;
    }
    return spotlightCameras[0]?.camera_id ?? null;
  }, [spotlightCameras, selectedCameraId]);

  const totalGatePages = Math.max(1, Math.ceil(filteredCameras.length / GATES_PER_PAGE));
  const safeGatePage = Math.min(gatePage, totalGatePages - 1);
  const visibleGates = useMemo(() => {
    const start = safeGatePage * GATES_PER_PAGE;
    return filteredCameras.slice(start, start + GATES_PER_PAGE);
  }, [filteredCameras, safeGatePage]);

  useLayoutEffect(() => {
    const updatePill = () => {
      const key = gateFilter || "all";
      const activeBtn = tabRefs.current[key];
      if (!activeBtn) {
        return;
      }
      setIndicator({
        left: activeBtn.offsetLeft,
        width: activeBtn.offsetWidth,
        ready: true,
      });
    };

    updatePill();
    window.addEventListener("resize", updatePill);
    return () => window.removeEventListener("resize", updatePill);
  }, [gateFilter, locale, summaryQuery.isLoading]);

  useErrorToast(summaryQuery.error, t("dash.unavailable"));

  if (summaryQuery.isLoading) {
    return <LoadingState label={t("dash.loading")} />;
  }

  if (summaryQuery.error) {
    return (
      <UnavailableState
        title={t("dash.unavailable")}
        onRetry={() => void summaryQuery.refetch()}
      />
    );
  }

  const summary = summaryQuery.data;
  if (!summary) {
    return <EmptyState title={t("dash.unavailable")} />;
  }

  const r4 = summary.by_vehicle_type.four_wheeler ?? { in: 0, out: 0 };
  const moto = summary.by_vehicle_type.motorcycle ?? { in: 0, out: 0 };
  const r4Net = r4.in - r4.out;
  const motoNet = moto.in - moto.out;

  const { total, online, degraded, reconnecting } = summary.camera_health;
  const statusIndicator =
    total === 0
      ? {
          dotClass: "bg-[var(--ink-muted)]",
          textClass: "text-[var(--ink-secondary)]",
          label: t("dash.noCameras"),
        }
      : online > 0
        ? {
            dotClass: "bg-[var(--emerald)]",
            textClass: "text-[var(--emerald)]",
            label: t("dash.liveOnline", { online, total }),
          }
        : reconnecting > 0 || degraded > 0
          ? {
              dotClass: "bg-[var(--amber)]",
              textClass: "text-[var(--amber)]",
              label: t("dash.reconnectingStatus", {
                online,
                total,
                count: reconnecting + degraded,
              }),
            }
          : {
              dotClass: "bg-[var(--crimson)]",
              textClass: "text-[var(--crimson)]",
              label: t("dash.offlineStatus", { online, total }),
            };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
      {/* Left Analytics Column */}
      <div className="min-w-0 space-y-3.5">
        {/* Filter Strip */}
        <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[11px] font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              {t("common.filter")}
            </span>

            <select
              aria-label={locale === "id" ? "Filter berdasarkan lokasi" : "Filter by location"}
              value={siteId}
              onChange={(e) => {
                setSiteId(e.target.value);
                setGatePage(0);
              }}
              className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand-hover)] focus:border-[var(--gold)] focus:outline-none"
            >
              <option value="">{t("shell.allLocations")}</option>
              {(sitesQuery.data?.items ?? []).map((site) => (
                <option key={site.id} value={site.code}>
                  {site.name}
                </option>
              ))}
            </select>

            <div
              ref={filterGroupRef}
              role="group"
              aria-label={
                locale === "id"
                  ? "Filter gerbang berdasarkan jenis kendaraan"
                  : "Filter gates by vehicle type"
              }
              className="relative inline-flex items-center rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] p-0.5"
            >
              {indicator.ready && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-lg bg-[var(--navy)] transition-[transform,width] duration-250 ease-[var(--ease-out-expo)]"
                  style={{
                    transform: `translateX(${indicator.left}px)`,
                    width: `${indicator.width}px`,
                  }}
                />
              )}
              {GATE_FILTERS.map((opt) => {
                const key = opt.value || "all";
                const active = gateFilter === opt.value;
                return (
                  <button
                    key={key}
                    ref={(el) => {
                      tabRefs.current[key] = el;
                    }}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setGateFilter(opt.value);
                      setGatePage(0);
                    }}
                    className={cn(
                      "relative z-10 rounded-lg px-3 py-1 text-xs font-semibold transition-colors duration-200",
                      active
                        ? indicator.ready
                          ? "text-white"
                          : "bg-[var(--navy)] text-white"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className={cn(
              "flex items-center gap-2 text-xs font-semibold",
              statusIndicator.textClass,
            )}
          >
            <span
              className={cn("h-2 w-2 rounded-full", statusIndicator.dotClass)}
              aria-hidden="true"
            />
            <span className="tabular-nums">{statusIndicator.label}</span>
          </div>
        </Card>

        {/* 3 Core Traffic KPI Cards */}
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <Card className="px-4 py-3.5">
            <p className="text-[11px] font-bold tracking-wider text-[var(--ink-secondary)] uppercase">
              {t("dash.vehiclesIn")}
            </p>
            <p className="mt-1.5 text-[28px] leading-tight font-bold tracking-tight text-[var(--ink-primary)] tabular-nums">
              {formatNumber(summary.total_in)}
            </p>
            <div className="mt-2 flex items-center gap-3.5 text-xs font-semibold text-[var(--ink-secondary)] tabular-nums">
              <span className="inline-flex items-center gap-1.5" title={t("common.fourWheeler")}>
                <Car className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                <span className="sr-only">{t("common.fourWheeler")}</span>
                <span>{formatNumber(r4.in)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5" title={t("common.motorcycle")}>
                <Bike className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                <span className="sr-only">{t("common.motorcycle")}</span>
                <span>{formatNumber(moto.in)}</span>
              </span>
            </div>
          </Card>

          <Card className="px-4 py-3.5">
            <p className="text-[11px] font-bold tracking-wider text-[var(--ink-secondary)] uppercase">
              {t("dash.vehiclesOut")}
            </p>
            <p className="mt-1.5 text-[28px] leading-tight font-bold tracking-tight text-[var(--ink-primary)] tabular-nums">
              {formatNumber(summary.total_out)}
            </p>
            <div className="mt-2 flex items-center gap-3.5 text-xs font-semibold text-[var(--ink-secondary)] tabular-nums">
              <span className="inline-flex items-center gap-1.5" title={t("common.fourWheeler")}>
                <Car className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                <span className="sr-only">{t("common.fourWheeler")}</span>
                <span>{formatNumber(r4.out)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5" title={t("common.motorcycle")}>
                <Bike className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                <span className="sr-only">{t("common.motorcycle")}</span>
                <span>{formatNumber(moto.out)}</span>
              </span>
            </div>
          </Card>

          <div className="rounded-2xl border border-[var(--navy)] bg-[var(--navy)] px-4 py-3.5 text-white shadow-[var(--shadow-card)]">
            <p className="text-[11px] font-bold tracking-wider text-[var(--gold)] uppercase">
              {t("dash.netInside")}
            </p>
            <p className="mt-1.5 text-[28px] leading-tight font-bold tracking-tight text-white tabular-nums">
              {formatNumber(summary.net_inside)}
            </p>
            <div className="mt-2 flex items-center gap-3.5 text-xs font-semibold text-white/80 tabular-nums">
              <span className="inline-flex items-center gap-1.5" title={t("common.fourWheeler")}>
                <Car className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                <span className="sr-only">{t("common.fourWheeler")}</span>
                <span>{formatNumber(r4Net)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5" title={t("common.motorcycle")}>
                <Bike className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                <span className="sr-only">{t("common.motorcycle")}</span>
                <span>{formatNumber(motoNet)}</span>
              </span>
            </div>
          </div>
        </section>

        {/* Overall Hourly Traffic (Compact) */}
        <HourlyTrafficChart buckets={hourlyQuery.data ?? []} compact />

        {/* Gate Breakdown — 3×2 Compact Monitoring Grid */}
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-bold tracking-tight text-[var(--ink-primary)]">
                {t("dash.gateBreakdown")}
              </h2>
              <span className="text-xs font-semibold text-[var(--ink-muted)] tabular-nums">
                {t("dash.gatesCount", { count: filteredCameras.length })}
              </span>
            </div>

            <div className="flex items-center gap-3">
              {totalGatePages > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={locale === "id" ? "Gerbang sebelumnya" : "Previous gates"}
                    disabled={safeGatePage === 0}
                    onClick={() => setGatePage((p) => Math.max(0, p - 1))}
                    className="flex h-6 w-6 items-center justify-center rounded-lg border border-[var(--border-card)] bg-[var(--surface-sand)] text-[var(--ink-primary)] transition-[transform,background-color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--surface-sand-hover)] active:scale-[0.95] disabled:pointer-events-none disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="px-1 text-[11px] font-semibold text-[var(--ink-secondary)] tabular-nums">
                    {safeGatePage + 1}/{totalGatePages}
                  </span>
                  <button
                    type="button"
                    aria-label={locale === "id" ? "Gerbang berikutnya" : "Next gates"}
                    disabled={safeGatePage >= totalGatePages - 1}
                    onClick={() => setGatePage((p) => Math.min(totalGatePages - 1, p + 1))}
                    className="flex h-6 w-6 items-center justify-center rounded-lg border border-[var(--border-card)] bg-[var(--surface-sand)] text-[var(--ink-primary)] transition-[transform,background-color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--surface-sand-hover)] active:scale-[0.95] disabled:pointer-events-none disabled:opacity-40"
                  >
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              <Link
                to="/cameras"
                className="text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
              >
                {t("loc.manageCameras")}
              </Link>
            </div>
          </div>

          {filteredCameras.length === 0 ? (
            <div key={`empty-${siteId}-${gateFilter}`} className="animate-filter-row mt-3">
              <EmptyState
                title={t("dash.noGates")}
                description={t("dash.noGatesDesc")}
                action={
                  (siteId || gateFilter) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSiteId("");
                        setGateFilter("");
                        setGatePage(0);
                      }}
                      className="rounded-xl bg-[var(--gold)] px-4 py-2 text-xs font-bold text-[var(--navy)] transition-colors hover:bg-[var(--gold-hover)]"
                    >
                      {t("events.resetFilters")}
                    </button>
                  )
                }
              />
            </div>
          ) : (
            <div
              key={`${siteId}-${gateFilter}-${safeGatePage}`}
              className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {visibleGates.map((cam, index) => {
                const isSpotlighted = cam.camera_id === activeCameraId;
                const statusVis = gateStatusVisual(cam.status, t);
                const mode = cam.direction_mode ?? "both";

                return (
                  <div
                    key={cam.camera_id}
                    style={{ animationDelay: `${index * 24}ms` }}
                    className={cn(
                      "animate-filter-row group relative flex flex-col justify-between rounded-xl border px-3.5 py-2.5 transition-[border-color,background-color] duration-150 ease-[var(--ease-out-expo)]",
                      isSpotlighted
                        ? "border-[var(--gold)] bg-[var(--gold-soft)]/55"
                        : "border-[var(--border-card)] bg-[var(--surface-input)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-sand)]",
                    )}
                  >
                    {/* Stretched button selects camera in the Live Monitor Rail */}
                    <button
                      type="button"
                      onClick={() => setSelectedCameraId(cam.camera_id)}
                      aria-pressed={isSpotlighted}
                      aria-label={
                        locale === "id" ? `Pantau ${cam.camera_name}` : `Monitor ${cam.camera_name}`
                      }
                      className="absolute inset-0 z-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold)]"
                    />

                    {/* Top: Status dot + Name + FPS */}
                    <div className="pointer-events-none relative z-10 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={cn("h-2 w-2 shrink-0 rounded-full", statusVis.dotClass)}
                          aria-hidden="true"
                        />
                        <p className="truncate text-[13px] font-bold text-[var(--ink-primary)]">
                          {cam.camera_name}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] font-semibold text-[var(--ink-secondary)] tabular-nums">
                        {cam.effective_fps.toFixed(1)} FPS
                      </span>
                    </div>

                    {/* Middle: Gate type + non-online status callout */}
                    <div className="pointer-events-none relative z-10 mt-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                      <span>{shortGateType(cam.gate_type, t)}</span>
                      {statusVis.label && (
                        <>
                          <span aria-hidden="true" className="text-[var(--ink-muted)]">
                            ·
                          </span>
                          <span className={cn("font-semibold", statusVis.labelClass)}>
                            {statusVis.label}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Bottom: Direction-aware counters + quick Calibrate action */}
                    <div className="relative z-10 mt-2.5 flex items-center justify-between gap-2">
                      <div className="pointer-events-none flex items-center gap-3 text-xs tabular-nums">
                        {mode !== "out" && (
                          <span className="inline-flex items-baseline gap-1">
                            <span className="text-[10px] font-bold tracking-wider text-[var(--ink-muted)] uppercase">
                              {t("common.in")}
                            </span>
                            <span className="font-bold text-[var(--ink-primary)]">
                              {formatNumber(cam.count_in)}
                            </span>
                          </span>
                        )}
                        {mode !== "in" && (
                          <span className="inline-flex items-baseline gap-1">
                            <span className="text-[10px] font-bold tracking-wider text-[var(--ink-muted)] uppercase">
                              {t("common.out")}
                            </span>
                            <span className="font-bold text-[var(--gold)]">
                              {formatNumber(cam.count_out)}
                            </span>
                          </span>
                        )}
                      </div>

                      <Link
                        to={`/cameras/${encodeURIComponent(cam.camera_id)}/calibrate`}
                        aria-label={
                          locale === "id"
                            ? `Kalibrasi ${cam.camera_name}`
                            : `Calibrate ${cam.camera_name}`
                        }
                        title={t("cam.calibrate")}
                        className="flex h-6 w-6 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition-[transform,background-color,color] duration-150 ease-[var(--ease-out-expo)] hover:bg-[var(--surface-card)] hover:text-[var(--ink-primary)] active:scale-[0.95]"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Right Sticky Live Monitoring Rail */}
      <aside className="xl:sticky xl:top-[84px]">
        <LiveMonitorRail
          cameras={spotlightCameras}
          activeCameraId={activeCameraId}
          onActiveCameraChange={setSelectedCameraId}
        />
      </aside>
    </div>
  );
}
