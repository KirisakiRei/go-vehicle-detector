import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dashboardApi } from "../api/dashboardApi";
import { LiveMonitorRail, type MonitorRailCamera } from "./LiveMonitorRail";

function renderRail(cameras: MonitorRailCamera[], intervalMs = 30_000) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LiveMonitorRail cameras={cameras} intervalMs={intervalMs} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const SAMPLE_CAMERAS: MonitorRailCamera[] = [
  {
    camera_id: "cam-entry-01",
    camera_name: "North Entry Gate",
    site_id: "site-central",
    gate_type: "four_wheeler",
    direction_mode: "in",
    status: "online",
    effective_fps: 12.0,
    count_in: 50,
    count_out: 0,
    webrtc_url: "",
  },
  {
    camera_id: "cam-exit-02",
    camera_name: "South Exit Gate",
    site_id: "site-central",
    gate_type: "motorcycle",
    direction_mode: "out",
    status: "online",
    effective_fps: 15.0,
    count_in: 0,
    count_out: 72,
    webrtc_url: "",
  },
];

describe("LiveMonitorRail", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders empty state when no cameras are provided", () => {
    renderRail([]);
    expect(screen.getByText("No active camera")).toBeInTheDocument();
  });

  it("renders today/total metrics, hourly chart, and rotates automatically every interval", async () => {
    vi.useFakeTimers();
    vi.spyOn(dashboardApi, "getSummary").mockImplementation(async (params) => ({
      total_in: params.camera_id === "cam-entry-01" ? 13 : 0,
      total_out: params.camera_id === "cam-exit-02" ? 19 : 0,
      net_inside: 0,
      by_vehicle_type: {
        four_wheeler: { in: 0, out: 0 },
        motorcycle: { in: 0, out: 0 },
      },
      camera_health: { total: 1, online: 1, reconnecting: 0, offline: 0, degraded: 0 },
      camera_breakdown: [],
    }));
    vi.spyOn(dashboardApi, "getHourly").mockResolvedValue([
      { hour: "2026-12-08T01:00:00Z", count_in: 5, count_out: 1 },
      { hour: "2026-12-08T02:00:00Z", count_in: 8, count_out: 2 },
    ]);

    renderRail(SAMPLE_CAMERAS, 30_000);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(screen.getByText("North Entry Gate")).toBeInTheDocument();
    expect(screen.getByText("13")).toBeInTheDocument();
    expect(screen.getByText("IN TODAY")).toBeInTheDocument();
    expect(screen.getByText("50")).toBeInTheDocument();
    expect(screen.getByText("IN TOTAL")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Hourly in and out traffic/i })).toBeInTheDocument();

    // Auto-advance after 30s switches to camera 2 with OUT labels
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(screen.getByText("South Exit Gate")).toBeInTheDocument();
    expect(screen.getByText("19")).toBeInTheDocument();
    expect(screen.getByText("OUT TODAY")).toBeInTheDocument();
    expect(screen.getByText("72")).toBeInTheDocument();
    expect(screen.getByText("OUT TOTAL")).toBeInTheDocument();
  });

  it("pauses slideshow and supports manual navigation via buttons and dots", async () => {
    vi.useFakeTimers();
    vi.spyOn(dashboardApi, "getSummary").mockResolvedValue({
      total_in: 4,
      total_out: 2,
      net_inside: 2,
      by_vehicle_type: {
        four_wheeler: { in: 4, out: 2 },
        motorcycle: { in: 0, out: 0 },
      },
      camera_health: { total: 1, online: 1, reconnecting: 0, offline: 0, degraded: 0 },
      camera_breakdown: [],
    });
    vi.spyOn(dashboardApi, "getHourly").mockResolvedValue([]);

    renderRail(SAMPLE_CAMERAS, 30_000);

    fireEvent.click(screen.getByRole("button", { name: "Pause slideshow" }));
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText("North Entry Gate")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next camera" }));
    expect(screen.getByText("South Exit Gate")).toBeInTheDocument();
    expect(screen.getByText("South Exit Gate").closest(".animate-carousel-next")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Previous camera" }));
    expect(screen.getByText("North Entry Gate")).toBeInTheDocument();
    expect(screen.getByText("North Entry Gate").closest(".animate-carousel-prev")).not.toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Show South Exit Gate" }));
    expect(screen.getByText("South Exit Gate")).toBeInTheDocument();
  });
});
