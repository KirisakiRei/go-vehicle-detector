import { apiClient } from "../../../api/client";
import type { DashboardSummary, HourlyTrafficBucket } from "../../../types/domain";

export interface DashboardQueryParams {
  site_id?: string;
  camera_id?: string;
  from?: string;
  to?: string;
}

export const dashboardApi = {
  getSummary(params: DashboardQueryParams, signal?: AbortSignal) {
    return apiClient.get<DashboardSummary>("/api/v1/dashboard/summary", {
      params: {
        site_id: params.site_id || undefined,
        camera_id: params.camera_id || undefined,
        from: params.from || undefined,
        to: params.to || undefined,
      },
      signal,
    });
  },

  getHourly(params: DashboardQueryParams, signal?: AbortSignal) {
    return apiClient.get<HourlyTrafficBucket[]>("/api/v1/dashboard/hourly", {
      params: {
        site_id: params.site_id || undefined,
        camera_id: params.camera_id || undefined,
        from: params.from || undefined,
        to: params.to || undefined,
      },
      signal,
    });
  },
};
