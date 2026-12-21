import { apiClient } from "../../../api/client";
import type {
  Camera,
  CameraStatus,
  CountingZone,
  DiscoveredCamera,
  GateType,
  NormalizedPoint,
} from "../../../types/domain";

export interface ListCamerasParams {
  page?: number;
  per_page?: number;
  site_id?: string;
  gate_type?: GateType | "";
  status?: CameraStatus | "";
  search?: string;
}

export interface CreateCameraPayload {
  camera_id: string;
  site_id: string;
  name: string;
  gate_type: GateType;
  source_rtsp_url?: string;
  rtsp_url?: string;
  webrtc_url?: string;
  target_fps: number;
  confidence_threshold: number;
  min_track_frames: number;
  roi_polygon: NormalizedPoint[];
  counting_zone: CountingZone;
}

export interface UpdateCameraConfigPayload {
  name?: string;
  gate_type?: GateType;
  source_rtsp_url?: string;
  rtsp_url?: string;
  webrtc_url?: string;
  target_fps?: number;
  confidence_threshold?: number;
  min_track_frames?: number;
  track_buffer_seconds?: number;
  count_ttl_seconds?: number;
  roi_polygon?: NormalizedPoint[];
  counting_zone?: CountingZone;
}

export const camerasApi = {
  list(params: ListCamerasParams = {}, signal?: AbortSignal) {
    return apiClient.getPaginated<Camera>("/api/v1/cameras", {
      params: {
        page: params.page ?? 1,
        per_page: params.per_page ?? 50,
        site_id: params.site_id || undefined,
        gate_type: params.gate_type || undefined,
        status: params.status || undefined,
        search: params.search || undefined,
      },
      signal,
    });
  },

  get(cameraId: string, signal?: AbortSignal) {
    return apiClient.get<Camera>(`/api/v1/cameras/${encodeURIComponent(cameraId)}`, { signal });
  },

  discover() {
    return apiClient.get<DiscoveredCamera[]>("/api/v1/cameras/discover");
  },

  create(payload: CreateCameraPayload) {
    return apiClient.post<Camera>("/api/v1/cameras", payload);
  },

  updateConfig(cameraId: string, payload: UpdateCameraConfigPayload) {
    return apiClient.put<Camera>(
      `/api/v1/cameras/${encodeURIComponent(cameraId)}/config`,
      payload,
    );
  },

  remove(cameraId: string) {
    return apiClient.delete(`/api/v1/cameras/${encodeURIComponent(cameraId)}`);
  },
};
