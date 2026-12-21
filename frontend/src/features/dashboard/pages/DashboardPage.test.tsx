import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toaster, toast } from "../../../components/ui/Toast";
import { camerasApi } from "../../cameras/api/camerasApi";
import { sitesApi } from "../../sites/api/sitesApi";
import { dashboardApi } from "../api/dashboardApi";
import { DashboardPage } from "./DashboardPage";

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Toaster />
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("DashboardPage", () => {
  afterEach(() => {
    toast.clear();
    vi.restoreAllMocks();
  });

  it("renders operational KPIs, live monitor rail, and syncs gate tile clicks to spotlight", async () => {
    vi.spyOn(sitesApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 50, total_items: 0, total_pages: 0 },
    });
    vi.spyOn(camerasApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 100, total_items: 0, total_pages: 0 },
    });
    vi.spyOn(dashboardApi, "getHourly").mockResolvedValue([]);
    vi.spyOn(dashboardApi, "getSummary").mockResolvedValue({
      total_in: 120,
      total_out: 45,
      net_inside: 75,
      by_vehicle_type: {
        four_wheeler: { in: 80, out: 30 },
        motorcycle: { in: 40, out: 15 },
      },
      camera_health: { total: 2, online: 2, reconnecting: 0, offline: 0, degraded: 0 },
      camera_breakdown: [
        {
          camera_id: "cam-gate-north-r4",
          camera_name: "North Gate R4",
          site_id: "site-mall-central",
          gate_type: "four_wheeler",
          direction_mode: "in",
          status: "online",
          effective_fps: 14.8,
          count_in: 80,
          count_out: 0,
        },
        {
          camera_id: "cam-gate-south-moto",
          camera_name: "South Gate Moto",
          site_id: "site-mall-central",
          gate_type: "motorcycle",
          direction_mode: "out",
          status: "online",
          effective_fps: 12.0,
          count_in: 0,
          count_out: 45,
        },
      ],
    });

    renderDashboard();

    expect(await screen.findByText("Gate Breakdown")).toBeInTheDocument();
    expect(screen.getAllByText("120").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("75")).toBeInTheDocument();
    expect(screen.getByText("IN TODAY")).toBeInTheDocument();
    expect(screen.getByText("IN TOTAL")).toBeInTheDocument();

    // Clicking the second gate tile focuses it in the Live Monitor Rail
    fireEvent.click(screen.getByRole("button", { name: "Monitor South Gate Moto" }));
    expect(screen.getByText("OUT TODAY")).toBeInTheDocument();
    expect(screen.getByText("OUT TOTAL")).toBeInTheDocument();
  });

  it("paginates gate tiles cleanly at 6 per page when more than 6 cameras exist", async () => {
    vi.spyOn(sitesApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 50, total_items: 0, total_pages: 0 },
    });
    vi.spyOn(camerasApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 100, total_items: 0, total_pages: 0 },
    });
    vi.spyOn(dashboardApi, "getHourly").mockResolvedValue([]);
    vi.spyOn(dashboardApi, "getSummary").mockResolvedValue({
      total_in: 70,
      total_out: 0,
      net_inside: 70,
      by_vehicle_type: {
        four_wheeler: { in: 70, out: 0 },
        motorcycle: { in: 0, out: 0 },
      },
      camera_health: { total: 7, online: 7, reconnecting: 0, offline: 0, degraded: 0 },
      camera_breakdown: Array.from({ length: 7 }, (_, i) => ({
        camera_id: `cam-${i + 1}`,
        camera_name: `Gate Camera ${i + 1}`,
        site_id: "site-central",
        gate_type: "four_wheeler" as const,
        direction_mode: "in" as const,
        status: "online" as const,
        effective_fps: 12,
        count_in: 10,
        count_out: 0,
      })),
    });

    renderDashboard();

    expect(await screen.findByText("1/2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Monitor Gate Camera 6" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Monitor Gate Camera 7" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next gates" }));
    expect(screen.getByText("2/2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Monitor Gate Camera 7" })).toBeInTheDocument();
  });

  it("shows a clean toast notification instead of an inline banner when summary API fails", async () => {
    vi.spyOn(sitesApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 50, total_items: 0, total_pages: 0 },
    });
    vi.spyOn(camerasApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 100, total_items: 0, total_pages: 0 },
    });
    vi.spyOn(dashboardApi, "getHourly").mockResolvedValue([]);
    vi.spyOn(dashboardApi, "getSummary").mockRejectedValue(new Error("Backend unreachable"));

    renderDashboard();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Traffic overview unavailable");
    expect(alert).not.toHaveTextContent(/backend/i);
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
