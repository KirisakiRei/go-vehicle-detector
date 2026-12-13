import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { systemApi } from "../api/systemApi";
import { SystemMonitoringPage } from "./SystemMonitoringPage";

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("SystemMonitoringPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders host resource cards and GPU worker telemetry", async () => {
    vi.spyOn(systemApi, "getMetrics").mockResolvedValue({
      collected_at: "2026-12-13T10:00:00Z",
      uptime_seconds: 90061,
      host: {
        cpu_usage_pct: 34.5,
        ram_used_mb: 6144,
        ram_total_mb: 16384,
        ram_usage_pct: 37.5,
        disk_path: "/data/go-detector/snapshots",
        disk_used_gb: 120.4,
        disk_total_gb: 500.0,
        disk_free_gb: 379.6,
        disk_usage_pct: 24.1,
        goroutines: 28,
      },
      workers: [
        {
          worker_id: "worker-gpu-01",
          status: "online",
          last_seen_at: "2026-12-13T09:59:55Z",
          active_cameras: 16,
          total_effective_fps: 192.4,
          gpu_name: "NVIDIA GeForce RTX 3050",
          gpu_util_pct: 61.0,
          vram_used_mb: 3100,
          vram_total_mb: 6144,
          gpu_temp_c: 67,
        },
      ],
    });

    renderWithQuery(<SystemMonitoringPage />);

    expect(await screen.findByText("System Monitoring")).toBeInTheDocument();
    expect(screen.getByText("34.5%")).toBeInTheDocument();
    expect(screen.getByText("37.5%")).toBeInTheDocument();
    expect(screen.getByText("24.1%")).toBeInTheDocument();
    expect(screen.getByText("1d 1h 1m")).toBeInTheDocument();
    expect(screen.getByText("worker-gpu-01")).toBeInTheDocument();
    expect(screen.getByText("NVIDIA GeForce RTX 3050")).toBeInTheDocument();
    expect(screen.getByText("67°C")).toBeInTheDocument();
  });

  it("renders empty state when no detector workers have reported", async () => {
    vi.spyOn(systemApi, "getMetrics").mockResolvedValue({
      collected_at: "2026-12-13T10:00:00Z",
      uptime_seconds: 120,
      host: {
        cpu_usage_pct: 12.0,
        ram_used_mb: 2048,
        ram_total_mb: 8192,
        ram_usage_pct: 25.0,
        disk_path: "/data",
        disk_used_gb: 20,
        disk_total_gb: 100,
        disk_free_gb: 80,
        disk_usage_pct: 20,
        goroutines: 15,
      },
      workers: [],
    });

    renderWithQuery(<SystemMonitoringPage />);

    expect(await screen.findByText("No detector worker telemetry yet")).toBeInTheDocument();
  });
});
