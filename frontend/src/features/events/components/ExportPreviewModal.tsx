import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { EmptyState, ErrorBanner } from "../../../components/ui/States";
import { toast } from "../../../components/ui/Toast";
import { cn } from "../../../lib/cn";
import { formatLocalDateTime, formatNumber, formatVehicleType } from "../../../lib/format";
import type { CrossingEvent } from "../../../types/domain";
import {
  eventsApi,
  type ExportCrossingEventsParams,
  type ExportFormat,
} from "../api/eventsApi";

interface ExportPreviewModalProps {
  format: ExportFormat | null;
  activeFilters: Omit<ExportCrossingEventsParams, "format">;
  hasFilters: boolean;
  siteNameByCode: Map<string, string>;
  onClose: () => void;
}

type ExportScope = "filtered" | "all";

const EXCEL_PREVIEW_LIMIT = 50;

export function ExportPreviewModal({
  format,
  activeFilters,
  hasFilters,
  siteNameByCode,
  onClose,
}: ExportPreviewModalProps) {
  const [scope, setScope] = useState<ExportScope>(hasFilters ? "filtered" : "all");
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // PDF preview state (reused directly when user clicks Download PDF)
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfFilename, setPdfFilename] = useState<string>("");
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  // Excel preview state
  const [excelRows, setExcelRows] = useState<CrossingEvent[]>([]);
  const [excelTotal, setExcelTotal] = useState(0);

  // Sync default scope whenever modal opens
  useEffect(() => {
    if (format) {
      setScope(hasFilters ? "filtered" : "all");
    }
  }, [format, hasFilters]);

  // Close on Escape
  useEffect(() => {
    if (!format) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [format, onClose]);

  const effectiveParams = useMemo<Omit<ExportCrossingEventsParams, "format">>(() => {
    if (scope === "all") return {};
    return {
      site_id: activeFilters.site_id || undefined,
      camera_id: activeFilters.camera_id || undefined,
      gate_type: activeFilters.gate_type || undefined,
      vehicle_type: activeFilters.vehicle_type || undefined,
      direction: activeFilters.direction || undefined,
      from: activeFilters.from || undefined,
      to: activeFilters.to || undefined,
    };
  }, [scope, activeFilters]);

  // Fetch preview payload when format or scope changes
  useEffect(() => {
    if (!format) return;

    const controller = new AbortController();
    let createdObjectUrl: string | null = null;
    setLoading(true);
    setError(null);

    if (format === "pdf") {
      setPdfBlob(null);
      setPdfFilename("");
      setPdfUrl(null);

      eventsApi
        .fetchExportBlob({ ...effectiveParams, format: "pdf" }, controller.signal)
        .then(({ blob, filename }) => {
          if (controller.signal.aborted) return;
          createdObjectUrl = URL.createObjectURL(blob);
          setPdfBlob(blob);
          setPdfFilename(filename);
          setPdfUrl(createdObjectUrl);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setError(err instanceof Error ? err.message : "Failed to load PDF preview.");
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    } else {
      setExcelRows([]);
      setExcelTotal(0);

      eventsApi
        .list(
          {
            ...effectiveParams,
            page: 1,
            per_page: EXCEL_PREVIEW_LIMIT,
          },
          controller.signal,
        )
        .then((res) => {
          if (controller.signal.aborted) return;
          setExcelRows(res.items);
          setExcelTotal(res.meta.total_items);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setError(err instanceof Error ? err.message : "Failed to load Excel preview.");
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    }

    return () => {
      controller.abort();
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [format, effectiveParams]);

  const excelSummary = useMemo(() => {
    let entries = 0;
    let exits = 0;
    for (const row of excelRows) {
      if (row.direction === "in") entries += 1;
      else exits += 1;
    }
    return { entries, exits };
  }, [excelRows]);

  if (!format) {
    return null;
  }

  const isPdf = format === "pdf";
  const canDownload = isPdf
    ? Boolean(pdfBlob) && !loading
    : !loading && !downloading && excelTotal > 0;

  async function handleDownload() {
    if (!format) return;
    if (isPdf) {
      if (!pdfBlob) return;
      eventsApi.triggerBlobDownload(pdfBlob, pdfFilename || "crossing-report.pdf");
      toast.success("PDF report downloaded", pdfFilename || "crossing-report.pdf");
      return;
    }

    setDownloading(true);
    setError(null);
    try {
      const filename = await eventsApi.exportReport({ ...effectiveParams, format: "xlsx" });
      toast.success("Excel report downloaded", filename);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to download Excel report.";
      setError(message);
      toast.error("Excel export failed", message);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1324]/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex h-[min(86vh,820px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[var(--surface-card)] shadow-2xl"
        style={{ animation: "surfaceEnter 220ms var(--ease-out-expo) both" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-card)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                isPdf ? "bg-[#D92323]/12 text-[#D92323]" : "bg-[#107C41]/12 text-[#107C41]",
              )}
            >
              {isPdf ? (
                <FileText className="h-4 w-4" aria-hidden="true" />
              ) : (
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <h2
                id="export-preview-title"
                className="truncate text-sm font-bold tracking-tight text-[var(--ink-primary)]"
              >
                {isPdf ? "PDF Report Preview" : "Excel Spreadsheet Preview"}
              </h2>
              <p className="truncate text-xs text-[var(--ink-secondary)]">
                {isPdf
                  ? pdfFilename || "Review report layout before downloading."
                  : `Showing up to ${EXCEL_PREVIEW_LIMIT} rows · ${formatNumber(excelTotal)} total matching events`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasFilters && (
              <div
                role="group"
                aria-label="Export data scope"
                className="inline-flex items-center rounded-xl border border-[var(--border-card)] bg-[var(--surface-sand)] p-0.5 text-xs font-semibold"
              >
                <button
                  type="button"
                  aria-pressed={scope === "filtered"}
                  onClick={() => setScope("filtered")}
                  className={cn(
                    "rounded-lg px-2.5 py-1 transition-colors",
                    scope === "filtered"
                      ? "bg-[var(--navy)] text-white"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                  )}
                >
                  Filtered Data
                </button>
                <button
                  type="button"
                  aria-pressed={scope === "all"}
                  onClick={() => setScope("all")}
                  className={cn(
                    "rounded-lg px-2.5 py-1 transition-colors",
                    scope === "all"
                      ? "bg-[var(--navy)] text-white"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
                  )}
                >
                  All Data
                </button>
              </div>
            )}

            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!canDownload}
              onClick={() => void handleDownload()}
            >
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
              )}
              <span>
                {downloading
                  ? "Downloading..."
                  : isPdf
                    ? "Download PDF"
                    : "Download Excel (.xlsx)"}
              </span>
            </Button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-sand)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Preview Body */}
        <div className="flex min-h-0 flex-1 flex-col bg-[var(--surface-input)] p-4">
          {error && <ErrorBanner message={error} />}

          {loading ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2.5 text-sm text-[var(--ink-secondary)]">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--gold)]" aria-hidden="true" />
              <span>{isPdf ? "Rendering PDF preview..." : "Loading spreadsheet preview..."}</span>
            </div>
          ) : isPdf ? (
            pdfUrl ? (
              <iframe
                title="PDF Report Preview"
                src={`${pdfUrl}#toolbar=1&navpanes=0`}
                className="h-full w-full flex-1 rounded-xl border border-[var(--border-card)] bg-white"
              />
            ) : null
          ) : excelRows.length === 0 ? (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState
                title="No rows to export"
                description={
                  scope === "filtered"
                    ? "Switch to All Data above or adjust your active filters."
                    : "There are no recorded crossing events yet."
                }
              />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              {/* Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)] px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-4 tabular-nums">
                  <span>
                    <span className="text-[var(--ink-muted)]">Total rows: </span>
                    <strong className="text-[var(--ink-primary)]">{formatNumber(excelTotal)}</strong>
                  </span>
                  <span>
                    <span className="text-[var(--ink-muted)]">Previewing: </span>
                    <strong className="text-[var(--ink-primary)]">
                      {formatNumber(excelRows.length)}
                    </strong>
                  </span>
                  <span className="text-[var(--emerald)]">
                    In: <strong>{formatNumber(excelSummary.entries)}</strong>
                  </span>
                  <span className="text-[var(--gold)]">
                    Out: <strong>{formatNumber(excelSummary.exits)}</strong>
                  </span>
                </div>
                {excelTotal > EXCEL_PREVIEW_LIMIT && (
                  <span className="text-[11px] text-[var(--ink-muted)]">
                    Full export includes all {formatNumber(excelTotal)} rows.
                  </span>
                )}
              </div>

              {/* Spreadsheet Table */}
              <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-[var(--border-card)] bg-[var(--surface-card)]">
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-[var(--navy)] text-[10px] font-bold tracking-wider text-white uppercase">
                    <tr>
                      <th className="border-r border-white/15 px-3 py-2.5 text-center">#</th>
                      <th className="border-r border-white/15 px-3 py-2.5">Timestamp</th>
                      <th className="border-r border-white/15 px-3 py-2.5">Camera</th>
                      <th className="border-r border-white/15 px-3 py-2.5">Location</th>
                      <th className="border-r border-white/15 px-3 py-2.5">Vehicle</th>
                      <th className="border-r border-white/15 px-3 py-2.5">Direction</th>
                      <th className="border-r border-white/15 px-3 py-2.5">Track</th>
                      <th className="px-3 py-2.5 text-right">Confidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {excelRows.map((evt, idx) => (
                      <tr
                        key={evt.event_id}
                        className="odd:bg-[var(--surface-card)] even:bg-[var(--surface-input)]/60"
                      >
                        <td className="border-r border-[var(--border-subtle)] px-3 py-2 text-center font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="border-r border-[var(--border-subtle)] px-3 py-2 font-medium whitespace-nowrap text-[var(--ink-primary)] tabular-nums">
                          {formatLocalDateTime(evt.crossed_at)}
                        </td>
                        <td className="border-r border-[var(--border-subtle)] px-3 py-2 font-mono text-[11px] whitespace-nowrap text-[var(--ink-secondary)]">
                          {evt.camera_id}
                        </td>
                        <td className="border-r border-[var(--border-subtle)] px-3 py-2 whitespace-nowrap text-[var(--ink-primary)]">
                          {siteNameByCode.get(evt.site_id) ?? evt.site_id}
                        </td>
                        <td className="border-r border-[var(--border-subtle)] px-3 py-2 whitespace-nowrap text-[var(--ink-primary)]">
                          {formatVehicleType(evt.vehicle_type)}
                        </td>
                        <td className="border-r border-[var(--border-subtle)] px-3 py-2 whitespace-nowrap">
                          <Badge tone={evt.direction === "in" ? "emerald" : "gold"}>
                            {evt.direction === "in" ? (
                              <ArrowDownLeft className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            )}
                            {evt.lane_label || evt.direction.toUpperCase()}
                          </Badge>
                        </td>
                        <td className="border-r border-[var(--border-subtle)] px-3 py-2 font-mono text-[11px] text-[var(--ink-secondary)] tabular-nums">
                          #{evt.track_id}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[11px] font-semibold text-[var(--ink-primary)] tabular-nums">
                          {(evt.confidence * 100).toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
