import {
  AUTH_UNAUTHORIZED_EVENT,
  apiClient,
  ApiError,
  appendAuthTokenToUrl,
  clearAuthToken,
  getApiBaseUrl,
  getAuthToken,
} from "../../../api/client";
import type { ApiErrorResponse, ApiSuccessResponse } from "../../../api/types";
import type { CountingZone, Direction, GateType, NormalizedPoint, VehicleType } from "../../../types/domain";

export type LabVideoSource = "raw-footage" | "uploaded";
export type LabRunStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface LabVideoAsset {
  source: LabVideoSource;
  name: string;
  size_bytes: number;
  modified_at: string;
  stream_url: string;
}

export interface LabStartRunRequest {
  video_source: LabVideoSource;
  video_name: string;
  gate_name: string;
  gate_type: GateType;
  target_fps?: number;
  confidence_threshold?: number;
  min_track_frames?: number;
  track_buffer_seconds?: number;
  start_seconds?: number;
  end_seconds?: number;
  generate_debug_video?: boolean;
  roi_polygon: NormalizedPoint[];
  counting_zone: CountingZone;
}

export interface LabRunProgress {
  status: string;
  frames_processed: number;
  total_frames: number;
  percent: number;
  count_in: number;
  count_out: number;
  counts_by_lane?: Record<string, number>;
}

export interface LabRunEvent {
  event_id: string;
  site_id: string;
  camera_id: string;
  gate_type: GateType;
  vehicle_type: VehicleType;
  direction: Direction;
  track_id: number;
  confidence: number;
  crossed_at: string;
  snapshot_path: string | null;
  snapshot_url?: string | null;
  lane_code?: string | null;
  lane_label?: string | null;
  video_timestamp_seconds?: number | null;
}

export interface LabRunSummary {
  frames_processed: number;
  count_in: number;
  count_out: number;
  counts_by_vehicle_type: Record<string, Record<string, number>>;
  counts_by_lane: Record<string, number>;
  total_events: number;
}

export interface LabRunRecord {
  run_id: string;
  status: LabRunStatus;
  video_source: LabVideoSource;
  video_name: string;
  gate_name: string;
  gate_type: GateType;
  target_fps: number;
  confidence_threshold: number;
  min_track_frames: number;
  track_buffer_seconds: number;
  start_seconds?: number | null;
  end_seconds?: number | null;
  generate_debug_video: boolean;
  roi_polygon: NormalizedPoint[];
  counting_zone: CountingZone;
  created_at: string;
  started_at?: string | null;
  completed_at?: string | null;
  error_message?: string;
  debug_video_url?: string | null;
  progress: LabRunProgress;
  summary?: LabRunSummary | null;
  events?: LabRunEvent[];
}

export function resolveBackendMediaUrl(relativePath?: string | null): string | null {
  if (!relativePath) {
    return null;
  }
  const base = getApiBaseUrl();
  if (/^https?:\/\//i.test(relativePath)) {
    return base && relativePath.startsWith(base)
      ? appendAuthTokenToUrl(relativePath)
      : relativePath;
  }
  const clean = relativePath.startsWith("/") ? relativePath : `/${relativePath}`;
  return appendAuthTokenToUrl(`${base}${clean}`);
}

export const labApi = {
  listVideos(signal?: AbortSignal): Promise<LabVideoAsset[]> {
    return apiClient.get<LabVideoAsset[]>("/api/v1/lab/videos", { signal });
  },

  uploadVideo(file: File, onProgress?: (percent: number) => void): Promise<LabVideoAsset> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${getApiBaseUrl()}/api/v1/lab/videos/upload`);

      const token = getAuthToken();
      if (token) {
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      }

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        }
      };

      xhr.onerror = () => {
        reject(new ApiError(0, "NETWORK_ERROR", "Unable to upload video. Check your connection and try again."));
      };

      xhr.onload = () => {
        let parsed: ApiSuccessResponse<LabVideoAsset> | ApiErrorResponse | null = null;
        try {
          parsed = JSON.parse(xhr.responseText) as
            | ApiSuccessResponse<LabVideoAsset>
            | ApiErrorResponse;
        } catch {
          parsed = null;
        }
        if (xhr.status === 401 && token && typeof window !== "undefined") {
          clearAuthToken();
          window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
        }
        if (xhr.status >= 200 && xhr.status < 300 && parsed && parsed.success) {
          resolve(parsed.data);
          return;
        }
        const errPayload = parsed && !parsed.success ? parsed : null;
        reject(
          new ApiError(
            xhr.status,
            errPayload?.error || "UPLOAD_ERROR",
            errPayload?.message || `Upload failed with status ${xhr.status}`,
            errPayload?.details ?? null,
          ),
        );
      };

      const form = new FormData();
      form.append("file", file);
      xhr.send(form);
    });
  },

  deleteUploadedVideo(name: string): Promise<void> {
    return apiClient.delete(`/api/v1/lab/videos/uploaded/${encodeURIComponent(name)}`);
  },

  startRun(payload: LabStartRunRequest): Promise<LabRunRecord> {
    return apiClient.post<LabRunRecord>("/api/v1/lab/runs", payload);
  },

  listRuns(signal?: AbortSignal): Promise<LabRunRecord[]> {
    return apiClient.get<LabRunRecord[]>("/api/v1/lab/runs", { signal });
  },

  getRun(runId: string, signal?: AbortSignal): Promise<LabRunRecord> {
    return apiClient.get<LabRunRecord>(`/api/v1/lab/runs/${encodeURIComponent(runId)}`, { signal });
  },

  cancelRun(runId: string): Promise<LabRunRecord> {
    return apiClient.post<LabRunRecord>(
      `/api/v1/lab/runs/${encodeURIComponent(runId)}/cancel`,
      {},
    );
  },

  deleteRun(runId: string): Promise<void> {
    return apiClient.delete(`/api/v1/lab/runs/${encodeURIComponent(runId)}`);
  },
};
