import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { appendAuthTokenToUrl, getApiBaseUrl } from "../../../api/client";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { DateRangePicker } from "../../../components/ui/DateRangePicker";
import { SnapshotLightbox, type LightboxItem } from "../../../components/ui/SnapshotLightbox";
import { EmptyState, ErrorBanner, LoadingState } from "../../../components/ui/States";
import { useAuth } from "../../auth/AuthGate";
import { PERMISSIONS } from "../../auth/authTypes";
import { formatLocalDateTime, formatNumber, formatVehicleType } from "../../../lib/format";
import type { Direction, VehicleType } from "../../../types/domain";
import { useSites } from "../../sites/hooks/useSites";
import { eventsApi, type ExportFormat } from "../api/eventsApi";
import { useCrossingEvents } from "../hooks/useCrossingEvents";

const PER_PAGE_OPTIONS = [10, 20, 50, 100] as const;

function ExcelLogoIcon({ className = "h-4 w-4 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="6" y="2.5" width="15" height="19" rx="2" fill="#185C37" />
      <path d="M13.5 2.5H19a2 2 0 0 1 2 2V8h-7.5V2.5Z" fill="#33C481" />
      <rect x="13.5" y="8" width="7.5" height="4.5" fill="#21A366" />
      <rect x="13.5" y="12.5" width="7.5" height="4.5" fill="#107C41" />
      <rect x="2.5" y="6.5" width="11" height="11" rx="2" fill="#107C41" />
      <path
        d="M5.6 9.3h1.65l1.05 1.95 1.05-1.95H11l-1.8 2.75L11.1 14.9H9.4l-1.1-2.05-1.1 2.05H5.5l1.9-2.85-1.8-2.75Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

function PdfLogoIcon({ className = "h-4 w-4 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M6 2.5h8.5L19.5 7.5v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Z"
        fill="#FDECEC"
        stroke="#D92323"
        strokeWidth="1.5"
      />
      <path d="M14.5 2.5V7.5h5" fill="#F8C8C8" stroke="#D92323" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="2.5" y="11.5" width="19" height="7" rx="1.6" fill="#D92323" />
      <text
        x="12"
        y="16.7"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="5.6"
        fontWeight="800"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        PDF
      </text>
    </svg>
  );
}

function toStartOfDayUtcIso(dateStr: string): string | undefined {
  if (!dateStr) return undefined;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  const localStart = new Date(y, m - 1, d, 0, 0, 0, 0);
  return localStart.toISOString();
}

function toEndOfDayUtcIso(dateStr: string): string | undefined {
  if (!dateStr) return undefined;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  const localEnd = new Date(y, m - 1, d, 23, 59, 59, 999);
  return localEnd.toISOString();
}

export function EventsPage() {
  const { can } = useAuth();
  const canExport = can(PERMISSIONS.EVENTS_EXPORT);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState<number>(10);
  const [siteId, setSiteId] = useState("");
  const [vehicleType, setVehicleType] = useState<VehicleType | "">("");
  const [direction, setDirection] = useState<Direction | "">("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [openMenu, setOpenMenu] = useState<ExportFormat | null>(null);
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const exportActionsRef = useRef<HTMLDivElement | null>(null);

  const sitesQuery = useSites();

  const fromIso = useMemo(() => toStartOfDayUtcIso(fromDate), [fromDate]);
  const toIso = useMemo(() => toEndOfDayUtcIso(toDate), [toDate]);

  const { data, isLoading, error, refetch } = useCrossingEvents({
    page,
    per_page: perPage,
    site_id: siteId,
    vehicle_type: vehicleType,
    direction,
    from: fromIso,
    to: toIso,
  });

  const snapshotBase = `${getApiBaseUrl()}/api/v1/snapshots`;
  const lightboxItems: LightboxItem[] = useMemo(() => {
    const items = data?.items ?? [];
    return items
      .filter((evt) => Boolean(evt.snapshot_path))
      .map((evt) => ({
        id: evt.event_id,
        imageUrl: appendAuthTokenToUrl(
          `${snapshotBase}/${evt.snapshot_path!.replace(/^\/+/, "")}`,
        ),
        title: `${formatVehicleType(evt.vehicle_type)} · Track #${evt.track_id}`,
        subtitle: formatLocalDateTime(evt.crossed_at),
        badgeLabel: evt.lane_label || evt.direction.toUpperCase(),
        badgeTone: evt.direction === "in" ? "emerald" : "gold",
        meta: [
          `Camera: ${evt.camera_id}`,
          `Site: ${evt.site_id}`,
          `Confidence: ${(evt.confidence * 100).toFixed(1)}%`,
        ],
      }));
  }, [data?.items, snapshotBase]);

  useEffect(() => {
    if (!openMenu) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (exportActionsRef.current && !exportActionsRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenu(null);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenu]);

  function resetPage<T>(setter: (val: T) => void, value: T) {
    setter(value);
    setPage(1);
  }

  function handleDateRangeChange(nextStart: string, nextEnd: string) {
    setFromDate(nextStart);
    setToDate(nextEnd);
    setPage(1);
  }

  function clearFilters() {
    setSiteId("");
    setVehicleType("");
    setDirection("");
    setFromDate("");
    setToDate("");
    setPage(1);
  }

  const hasFilters = Boolean(siteId || vehicleType || direction || fromDate || toDate);

  async function runExport(format: ExportFormat, scope: "filtered" | "all") {
    if (exportingFormat) return;
    setOpenMenu(null);
    setExportError(null);
    setExportingFormat(format);

    try {
      await eventsApi.exportReport(
        scope === "filtered"
          ? {
              format,
              site_id: siteId || undefined,
              vehicle_type: vehicleType || undefined,
              direction: direction || undefined,
              from: fromIso,
              to: toIso,
            }
          : { format },
      );
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()} report.`,
      );
    } finally {
      setExportingFormat(null);
    }
  }

  function handleExportButtonClick(format: ExportFormat) {
    if (exportingFormat) return;
    if (!hasFilters) {
      void runExport(format, "all");
      return;
    }
    setOpenMenu((prev) => (prev === format ? null : format));
  }

  const totalItems = data?.meta.total_items ?? 0;
  const currentPage = data?.meta.current_page ?? page;
  const totalPages = Math.max(1, data?.meta.total_pages ?? 1);
  const rangeStart = totalItems === 0 ? 0 : (currentPage - 1) * perPage + 1;
  const rangeEnd = Math.min(totalItems, currentPage * perPage);

  return (
    <div className="space-y-5">
      {/* Page Header + Dedicated Excel & PDF Export Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
            Crossing Events
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Recorded vehicle entries and exits across all gates.
          </p>
        </div>

        {canExport && (
          <div ref={exportActionsRef} className="flex items-center gap-2">
          {/* Export Excel */}
          <div className="relative">
            <button
              type="button"
              disabled={exportingFormat !== null}
              aria-expanded={hasFilters ? openMenu === "xlsx" : undefined}
              aria-haspopup={hasFilters ? "menu" : undefined}
              onClick={() => handleExportButtonClick("xlsx")}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] shadow-[var(--shadow-card)] transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out-expo)] hover:border-[#21A366]/60 hover:bg-[var(--surface-sand)] active:scale-[0.97] disabled:opacity-50"
            >
              <ExcelLogoIcon />
              <span>{exportingFormat === "xlsx" ? "Exporting..." : "Export Excel"}</span>
              {hasFilters && (
                <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              )}
            </button>

            {openMenu === "xlsx" && (
              <div
                role="menu"
                aria-label="Export Excel scope"
                className="absolute right-0 z-30 mt-2 w-60 overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] p-1.5 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={totalItems === 0}
                  onClick={() => void runExport("xlsx", "filtered")}
                  className="flex w-full flex-col rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--surface-sand)] disabled:pointer-events-none disabled:opacity-45"
                >
                  <span className="text-xs font-bold text-[var(--ink-primary)]">
                    Filtered Data
                  </span>
                  <span className="mt-0.5 text-[11px] text-[var(--ink-secondary)] tabular-nums">
                    {formatNumber(totalItems)} matching events
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void runExport("xlsx", "all")}
                  className="mt-0.5 flex w-full flex-col rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--surface-sand)]"
                >
                  <span className="text-xs font-bold text-[var(--ink-primary)]">All Data</span>
                  <span className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                    Ignore active filters
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Export PDF */}
          <div className="relative">
            <button
              type="button"
              disabled={exportingFormat !== null}
              aria-expanded={hasFilters ? openMenu === "pdf" : undefined}
              aria-haspopup={hasFilters ? "menu" : undefined}
              onClick={() => handleExportButtonClick("pdf")}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] shadow-[var(--shadow-card)] transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out-expo)] hover:border-[#D92323]/50 hover:bg-[var(--surface-sand)] active:scale-[0.97] disabled:opacity-50"
            >
              <PdfLogoIcon />
              <span>{exportingFormat === "pdf" ? "Exporting..." : "Export PDF"}</span>
              {hasFilters && (
                <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              )}
            </button>

            {openMenu === "pdf" && (
              <div
                role="menu"
                aria-label="Export PDF scope"
                className="absolute right-0 z-30 mt-2 w-60 overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] p-1.5 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={totalItems === 0}
                  onClick={() => void runExport("pdf", "filtered")}
                  className="flex w-full flex-col rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--surface-sand)] disabled:pointer-events-none disabled:opacity-45"
                >
                  <span className="text-xs font-bold text-[var(--ink-primary)]">
                    Filtered Data
                  </span>
                  <span className="mt-0.5 text-[11px] text-[var(--ink-secondary)] tabular-nums">
                    {formatNumber(totalItems)} matching events
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void runExport("pdf", "all")}
                  className="mt-0.5 flex w-full flex-col rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--surface-sand)]"
                >
                  <span className="text-xs font-bold text-[var(--ink-primary)]">All Data</span>
                  <span className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                    Ignore active filters
                  </span>
                </button>
              </div>
            )}
          </div>
          </div>
        )}
      </div>

      {/* Filter Strip */}
      <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[11px] font-bold tracking-wider text-[var(--ink-muted)] uppercase">
            Filter
          </span>

          <select
            aria-label="Filter by site"
            value={siteId}
            onChange={(e) => resetPage(setSiteId, e.target.value)}
            className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] focus:border-[var(--gold)] focus:outline-none"
          >
            <option value="">All Sites</option>
            {sitesQuery.data?.items.map((site) => (
              <option key={site.id} value={site.code}>
                {site.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by vehicle type"
            value={vehicleType}
            onChange={(e) => resetPage(setVehicleType, e.target.value as VehicleType | "")}
            className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] focus:border-[var(--gold)] focus:outline-none"
          >
            <option value="">All Vehicles</option>
            <option value="four_wheeler">4-Wheeler</option>
            <option value="motorcycle">Motorcycle</option>
          </select>

          <select
            aria-label="Filter by direction"
            value={direction}
            onChange={(e) => resetPage(setDirection, e.target.value as Direction | "")}
            className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] focus:border-[var(--gold)] focus:outline-none"
          >
            <option value="">All Directions</option>
            <option value="in">In</option>
            <option value="out">Out</option>
          </select>

          <DateRangePicker
            startDate={fromDate}
            endDate={toDate}
            onChange={handleDateRangeChange}
          />
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="events-per-page"
              className="text-xs font-medium text-[var(--ink-secondary)]"
            >
              Rows
            </label>
            <select
              id="events-per-page"
              aria-label="Rows per page"
              value={perPage}
              onChange={(e) => resetPage(setPerPage, Number(e.target.value))}
              className="rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] tabular-nums focus:border-[var(--gold)] focus:outline-none"
            >
              {PER_PAGE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Reset
            </Button>
          )}
        </div>
      </Card>

      {exportError && <ErrorBanner message={exportError} />}
      {isLoading && <LoadingState label="Loading events..." />}
      {error && <ErrorBanner message={error.message} onRetry={() => void refetch()} />}

      {!isLoading && !error && (!data || data.items.length === 0) && (
        <EmptyState
          title="No events match these filters"
          description="Adjust the date range or filters to see more records."
          action={
            hasFilters && (
              <Button variant="gold" size="sm" onClick={clearFilters}>
                Reset Filters
              </Button>
            )
          }
        />
      )}

      {!isLoading && !error && data && data.items.length > 0 && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[var(--border-card)] text-left text-sm">
              <thead className="bg-[var(--surface-input)] text-[11px] font-bold tracking-wider text-[var(--ink-muted)] uppercase">
                <tr>
                  <th className="px-5 py-3.5">Snapshot</th>
                  <th className="px-5 py-3.5">Time</th>
                  <th className="px-5 py-3.5">Camera</th>
                  <th className="px-5 py-3.5">Site</th>
                  <th className="px-5 py-3.5">Vehicle</th>
                  <th className="px-5 py-3.5">Direction</th>
                  <th className="px-5 py-3.5">Track</th>
                  <th className="px-5 py-3.5 text-right">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--surface-card)]">
                {data.items.map((evt) => {
                  const thumbUrl = evt.snapshot_path
                    ? appendAuthTokenToUrl(
                        `${snapshotBase}/${evt.snapshot_path.replace(/^\/+/, "")}`,
                      )
                    : null;
                  return (
                    <tr
                      key={evt.event_id}
                      className="transition-colors hover:bg-[var(--surface-input)]"
                    >
                      <td className="px-5 py-2.5">
                        {thumbUrl ? (
                          <button
                            type="button"
                            onClick={() => {
                              const idx = lightboxItems.findIndex((i) => i.id === evt.event_id);
                              if (idx >= 0) setLightboxIndex(idx);
                            }}
                            className="block h-10 w-10 overflow-hidden rounded-lg border border-[var(--border-card)] bg-[#0b1324] transition-transform hover:scale-105"
                            title="View vehicle snapshot"
                          >
                            <img
                              src={thumbUrl}
                              alt={`Track ${evt.track_id}`}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ) : (
                          <span className="text-xs text-[var(--ink-muted)]">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs font-medium text-[var(--ink-primary)] tabular-nums">
                        {formatLocalDateTime(evt.crossed_at)}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-[var(--ink-primary)]">
                        {evt.camera_id}
                      </td>
                      <td className="px-5 py-3 text-xs text-[var(--ink-secondary)]">
                        {evt.site_id}
                      </td>
                      <td className="px-5 py-3 text-xs font-semibold text-[var(--ink-primary)]">
                        {formatVehicleType(evt.vehicle_type)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={evt.direction === "in" ? "emerald" : "gold"}>
                            {evt.direction === "in" ? (
                              <ArrowDownLeft className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            )}
                            {evt.direction.toUpperCase()}
                          </Badge>
                          {evt.lane_label && <Badge tone="navy">{evt.lane_label}</Badge>}
                        </div>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-[var(--ink-secondary)] tabular-nums">
                        #{evt.track_id}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-[var(--ink-primary)] tabular-nums">
                        {(evt.confidence * 100).toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-card)] bg-[var(--surface-input)] px-5 py-3 text-xs text-[var(--ink-secondary)]">
            <span className="tabular-nums">
              Showing{" "}
              <strong className="text-[var(--ink-primary)]">
                {formatNumber(rangeStart)}–{formatNumber(rangeEnd)}
              </strong>{" "}
              of <strong className="text-[var(--ink-primary)]">{formatNumber(totalItems)}</strong>{" "}
              events
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand)] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              <span className="flex h-8 min-w-8 items-center justify-center rounded-xl bg-[var(--navy)] px-2.5 text-xs font-bold text-white tabular-nums">
                {currentPage}
              </span>
              <span className="px-1 text-xs font-medium text-[var(--ink-muted)] tabular-nums">
                of {totalPages}
              </span>

              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-sand)] disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </Card>
      )}

      <SnapshotLightbox
        items={lightboxItems}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onNavigate={setLightboxIndex}
      />
    </div>
  );
}
