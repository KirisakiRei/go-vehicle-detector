import { apiClient, getApiBaseUrl, getAuthToken } from "../../../api/client";
import type { CrossingEvent, Direction, GateType, VehicleType } from "../../../types/domain";

export interface CrossingEventsQueryParams {
  page?: number;
  per_page?: number;
  site_id?: string;
  camera_id?: string;
  gate_type?: GateType | "";
  vehicle_type?: VehicleType | "";
  direction?: Direction | "";
  from?: string;
  to?: string;
}

export type ExportFormat = "xlsx" | "pdf";

export type ExportCrossingEventsParams = Omit<CrossingEventsQueryParams, "page" | "per_page"> & {
  format?: ExportFormat;
};

function extractFilename(contentDisposition: string | null, format: ExportFormat): string {
  if (contentDisposition) {
    const match = /filename="?([^";\n]+)"?/i.exec(contentDisposition);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  return `crossing-report-${stamp}.${format}`;
}

export const eventsApi = {
  list(params: CrossingEventsQueryParams, signal?: AbortSignal) {
    return apiClient.getPaginated<CrossingEvent>("/api/v1/crossing-events", {
      params: {
        page: params.page ?? 1,
        per_page: params.per_page ?? 10,
        site_id: params.site_id || undefined,
        camera_id: params.camera_id || undefined,
        gate_type: params.gate_type || undefined,
        vehicle_type: params.vehicle_type || undefined,
        direction: params.direction || undefined,
        from: params.from || undefined,
        to: params.to || undefined,
      },
      signal,
    });
  },

  async fetchExportBlob(
    params: ExportCrossingEventsParams = {},
    signal?: AbortSignal,
  ): Promise<{ blob: Blob; filename: string }> {
    const format: ExportFormat = params.format ?? "xlsx";
    const search = new URLSearchParams();
    search.set("format", format);
    if (params.site_id) search.set("site_id", params.site_id);
    if (params.camera_id) search.set("camera_id", params.camera_id);
    if (params.gate_type) search.set("gate_type", params.gate_type);
    if (params.vehicle_type) search.set("vehicle_type", params.vehicle_type);
    if (params.direction) search.set("direction", params.direction);
    if (params.from) search.set("from", params.from);
    if (params.to) search.set("to", params.to);

    // Send browser timezone offset (minutes east of UTC) so timestamps in reports match local time.
    search.set("tz_offset_min", String(-new Date().getTimezoneOffset()));
    const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tzName) {
      search.set("tz_name", tzName);
    }

    const token = getAuthToken();
    const response = await fetch(
      `${getApiBaseUrl()}/api/v1/crossing-events/export?${search.toString()}`,
      {
        method: "GET",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        signal,
      },
    );

    if (!response.ok) {
      let message = `Export failed (${response.status})`;
      try {
        const errBody = (await response.json()) as { message?: string };
        if (errBody.message) {
          message = errBody.message;
        }
      } catch {
        // Ignore non-JSON error bodies.
      }
      throw new Error(message);
    }

    const blob = await response.blob();
    const filename = extractFilename(response.headers.get("Content-Disposition"), format);
    return { blob, filename };
  },

  triggerBlobDownload(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },

  async exportReport(params: ExportCrossingEventsParams = {}): Promise<string> {
    const { blob, filename } = await eventsApi.fetchExportBlob(params);
    eventsApi.triggerBlobDownload(blob, filename);
    return filename;
  },
};
