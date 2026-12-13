import { apiClient } from "../../../api/client";

export interface HostMetrics {
  cpu_usage_pct: number;
  ram_used_mb: number;
  ram_total_mb: number;
  ram_usage_pct: number;
  disk_path: string;
  disk_used_gb: number;
  disk_total_gb: number;
  disk_free_gb: number;
  disk_usage_pct: number;
  goroutines: number;
}

export interface WorkerTelemetry {
  worker_id: string;
  status: "online" | "stale" | string;
  last_seen_at: string;
  active_cameras: number;
  total_effective_fps: number;
  gpu_name?: string;
  gpu_util_pct?: number;
  vram_used_mb?: number;
  vram_total_mb?: number;
  gpu_temp_c?: number;
}

export interface SystemMetricsSnapshot {
  collected_at: string;
  uptime_seconds: number;
  host: HostMetrics;
  workers: WorkerTelemetry[];
}

export const systemApi = {
  getMetrics(signal?: AbortSignal): Promise<SystemMetricsSnapshot> {
    return apiClient.get<SystemMetricsSnapshot>("/api/v1/system/metrics", { signal });
  },
};
