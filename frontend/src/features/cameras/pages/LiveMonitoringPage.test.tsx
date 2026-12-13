import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Camera, DirectionMode } from "../../../types/domain";
import { dashboardApi } from "../../dashboard/api/dashboardApi";
import { eventsApi } from "../../events/api/eventsApi";
import { camerasApi } from "../api/camerasApi";
import { LiveMonitoringPage } from "./LiveMonitoringPage";

function makeCamera(overrides: Partial<Camera> & { id: string; camera_id: string; name: string }, directionMode: DirectionMode = "both"): Camera {
  return {
    site_id: "site-1",
    site_uuid: "s-1",
    gate_type: "mixed",
    rtsp_url: `rtsp://localhost:8554/${overrides.camera_id}`,
    webrtc_url: `http://localhost:8889/${overrides.camera_id}/whep`,
    config_version: 2,
    target_fps: 15,
    confidence_threshold: 0.35,
    min_track_frames: 3,
    track_buffer_seconds: 6,
    count_ttl_seconds: 180,
    roi_polygon: [
      { x: 0.1, y: 0.2 },
      { x: 0.9, y: 0.2 },
      { x: 0.95, y: 0.95 },
      { x: 0.05, y: 0.95 },
    ],
    counting_zone: {
      entry_line: [
        { x: 0.15, y: 0.55 },
        { x: 0.85, y: 0.55 },
      ],
      exit_line: [
        { x: 0.15, y: 0.7 },
        { x: 0.85, y: 0.7 },
      ],
      in_direction: "entry_to_exit",
      direction_mode: directionMode,
    },
    status: "online",
    effective_fps: 14.8,
    last_frame_at: "2026-11-30T10:00:00Z",
    reconnect_count: 0,
    last_heartbeat_at: "2026-11-30T10:00:00Z",
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
    ...overrides,
  };
}

function renderLivePage(initialPath = "/live") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>
        <LiveMonitoringPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("LiveMonitoringPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("displays bidirectional counters, supports fullscreen Escape exit, and disables pager arrows when all cameras fit", async () => {
    vi.spyOn(camerasApi, "list").mockResolvedValue({
      items: [
        makeCamera(
          {
            id: "1",
            camera_id: "cam-entry-r4",
            name: "North Entry R4",
            gate_type: "four_wheeler",
            status: "offline",
            webrtc_url: "",
            effective_fps: 0,
          },
          "in",
        ),
        makeCamera(
          {
            id: "2",
            camera_id: "cam-vigi-c440",
            name: "TP-Link VIGI C440 Live Test",
            gate_type: "mixed",
          },
          "both",
        ),
      ],
      meta: { current_page: 1, per_page: 50, total_items: 2, total_pages: 1 },
    });

    vi.spyOn(dashboardApi, "getSummary").mockResolvedValue({
      total_in: 19,
      total_out: 4,
      net_inside: 15,
      by_vehicle_type: {
        four_wheeler: { in: 14, out: 3 },
        motorcycle: { in: 5, out: 1 },
      },
      camera_health: { total: 2, online: 1, reconnecting: 0, offline: 1, degraded: 0 },
      camera_breakdown: [
        {
          camera_id: "cam-vigi-c440",
          camera_name: "TP-Link VIGI C440 Live Test",
          site_id: "site-1",
          gate_type: "mixed",
          direction_mode: "both",
          status: "online",
          effective_fps: 14.8,
          count_in: 19,
          count_out: 4,
        },
        {
          camera_id: "cam-entry-r4",
          camera_name: "North Entry R4",
          site_id: "site-1",
          gate_type: "four_wheeler",
          direction_mode: "in",
          status: "offline",
          effective_fps: 0,
          count_in: 8,
          count_out: 0,
        },
      ],
    });

    vi.spyOn(eventsApi, "list").mockResolvedValue({
      items: [
        {
          event_id: "evt-1",
          site_id: "site-1",
          camera_id: "cam-vigi-c440",
          gate_type: "mixed",
          vehicle_type: "four_wheeler",
          direction: "in",
          track_id: 42,
          confidence: 0.91,
          crossed_at: "2026-11-30T10:00:05Z",
          snapshot_path: null,
        },
      ],
      meta: { current_page: 1, per_page: 12, total_items: 1, total_pages: 1 },
    });

    renderLivePage("/live?camera=cam-vigi-c440");

    expect(await screen.findByRole("heading", { name: "Live Monitor" })).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /TP-Link VIGI C440 Live Test/i }),
    ).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Two-Way")).toBeInTheDocument();
    expect(screen.getByText("19")).toBeInTheDocument();
    expect(screen.getByText("Net Inside")).toBeInTheDocument();
    expect(screen.getByText("15")).toBeInTheDocument();
    expect(screen.getByText("#42")).toBeInTheDocument();
    expect(screen.getByText("91%")).toBeInTheDocument();

    // Only 2 cameras exist (<= 3 visible slots), so both Prev and Next arrows are disabled.
    expect(screen.getByRole("button", { name: "Previous cameras" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next cameras" })).toBeDisabled();

    // Enter fullscreen, verify Exit Fullscreen button appears, and exit via Escape key.
    fireEvent.click(screen.getByRole("button", { name: "Enter fullscreen" }));
    expect(await screen.findByRole("button", { name: "Exit fullscreen" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Exit fullscreen" })).not.toBeInTheDocument();

    // Clicking the entry-only camera hides OUT and Net Inside.
    fireEvent.click(screen.getByRole("tab", { name: /North Entry R4/i }));
    expect(screen.getByRole("tab", { name: /North Entry R4/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Entry Only")).toBeInTheDocument();
    expect(screen.queryByText("Net Inside")).not.toBeInTheDocument();
    expect(screen.queryByText("OUT")).not.toBeInTheDocument();
  });

  it("paginates the camera switcher without switching the active camera until a tab is clicked", async () => {
    vi.spyOn(camerasApi, "list").mockResolvedValue({
      items: [
        makeCamera({ id: "1", camera_id: "cam-1", name: "Gate 1 Entry" }, "in"),
        makeCamera({ id: "2", camera_id: "cam-2", name: "Gate 2 Exit" }, "out"),
        makeCamera({ id: "3", camera_id: "cam-3", name: "Gate 3 Mixed" }, "both"),
        makeCamera({ id: "4", camera_id: "cam-4", name: "Gate 4 Moto" }, "in"),
      ],
      meta: { current_page: 1, per_page: 50, total_items: 4, total_pages: 1 },
    });

    vi.spyOn(dashboardApi, "getSummary").mockResolvedValue({
      total_in: 10,
      total_out: 2,
      net_inside: 8,
      by_vehicle_type: {
        four_wheeler: { in: 6, out: 1 },
        motorcycle: { in: 4, out: 1 },
      },
      camera_health: { total: 4, online: 4, reconnecting: 0, offline: 0, degraded: 0 },
      camera_breakdown: [],
    });

    vi.spyOn(eventsApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 12, total_items: 0, total_pages: 0 },
    });

    renderLivePage("/live?camera=cam-1");

    expect(await screen.findByRole("tab", { name: /Gate 1 Entry/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.queryByRole("tab", { name: /Gate 4 Moto/i })).not.toBeInTheDocument();

    const prevBtn = screen.getByRole("button", { name: "Previous cameras" });
    const nextBtn = screen.getByRole("button", { name: "Next cameras" });
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).not.toBeDisabled();

    // Clicking Next reveals Gate 4 without changing the active camera (still Gate 1 Entry).
    fireEvent.click(nextBtn);
    expect(screen.getByRole("tab", { name: /Gate 4 Moto/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Gate 2 Exit/i })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    expect(nextBtn).toBeDisabled();
    expect(prevBtn).not.toBeDisabled();

    // Clicking Gate 4 tab actually selects it.
    fireEvent.click(screen.getByRole("tab", { name: /Gate 4 Moto/i }));
    expect(screen.getByRole("tab", { name: /Gate 4 Moto/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("auto-sizes multi-view wall: 4 cams -> 2x2 (no placeholders), 6 cams -> 4x2 (2 placeholders), and click-to-focus", async () => {
    const sixCameras = Array.from({ length: 6 }, (_, idx) =>
      makeCamera(
        {
          id: String(idx + 1),
          camera_id: `cam-${idx + 1}`,
          name: `Gate ${idx + 1}`,
        },
        "both",
      ),
    );
    vi.spyOn(camerasApi, "list").mockResolvedValue({
      items: sixCameras,
      meta: { current_page: 1, per_page: 100, total_items: 6, total_pages: 1 },
    });
    vi.spyOn(dashboardApi, "getSummary").mockResolvedValue({
      total_in: 42,
      total_out: 10,
      net_inside: 32,
      by_vehicle_type: {
        four_wheeler: { in: 20, out: 5 },
        motorcycle: { in: 22, out: 5 },
      },
      camera_health: { total: 6, online: 6, reconnecting: 0, offline: 0, degraded: 0 },
      camera_breakdown: sixCameras.map((cam, idx) => ({
        camera_id: cam.camera_id,
        camera_name: cam.name,
        site_id: cam.site_id,
        gate_type: cam.gate_type,
        direction_mode: "both",
        status: "online",
        effective_fps: 15,
        count_in: idx + 1,
        count_out: 0,
      })),
    });
    vi.spyOn(eventsApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 12, total_items: 0, total_pages: 0 },
    });

    renderLivePage("/live");

    const grid = await screen.findByTestId("live-camera-wall-grid");
    expect(grid).toHaveAttribute("data-layout", "4x2");
    expect(screen.getByTestId("wall-camera-tile-cam-6")).toBeInTheDocument();
    // 6 cameras in 4x2 (8 slots) renders 2 clean placeholders: CH 07 and CH 08.
    expect(screen.getByTestId("wall-placeholder-7")).toBeInTheDocument();
    expect(screen.getByTestId("wall-placeholder-8")).toBeInTheDocument();

    // Multi-view hides the right panel by default until a tile is clicked.
    expect(screen.queryByTestId("wall-camera-drawer")).not.toBeInTheDocument();

    // Multi-view renders only the 2nd (counting) line per tile (halo + stroke = 2 SVG lines).
    const firstOverlay = screen.getAllByTestId("counting-lines-overlay")[0];
    expect(firstOverlay?.querySelectorAll("line")).toHaveLength(2);

    // Single-clicking Gate 2 opens the right slide-over realtime drawer.
    fireEvent.click(screen.getByTestId("wall-camera-tile-cam-2"));
    expect(await screen.findByTestId("wall-camera-drawer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Open 1×1 Focus/i })).toBeInTheDocument();

    // Pressing Escape closes the drawer while keeping the wall open.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("wall-camera-drawer")).not.toBeInTheDocument();

    // Clicking Focus on Gate 2 switches into 1x1 Focus View for cam-2.
    fireEvent.click(screen.getByRole("button", { name: "Focus Gate 2" }));
    expect(screen.queryByTestId("live-camera-wall-grid")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Gate 2/i })).toHaveAttribute("aria-selected", "true");
  });

  it("auto-sizes 18 cameras to 4x4 with 2 pages (up to 32 channels)", async () => {
    const eighteenCameras = Array.from({ length: 18 }, (_, idx) =>
      makeCamera(
        {
          id: String(idx + 1),
          camera_id: `cam-${idx + 1}`,
          name: `Gate ${idx + 1}`,
        },
        "in",
      ),
    );
    vi.spyOn(camerasApi, "list").mockResolvedValue({
      items: eighteenCameras,
      meta: { current_page: 1, per_page: 100, total_items: 18, total_pages: 1 },
    });
    vi.spyOn(dashboardApi, "getSummary").mockResolvedValue({
      total_in: 0,
      total_out: 0,
      net_inside: 0,
      by_vehicle_type: {
        four_wheeler: { in: 0, out: 0 },
        motorcycle: { in: 0, out: 0 },
      },
      camera_health: { total: 18, online: 18, reconnecting: 0, offline: 0, degraded: 0 },
      camera_breakdown: [],
    });
    vi.spyOn(eventsApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 12, total_items: 0, total_pages: 0 },
    });

    renderLivePage("/live");

    const grid = await screen.findByTestId("live-camera-wall-grid");
    expect(grid).toHaveAttribute("data-layout", "4x4");
    expect(screen.getByText("Page 1 / 2")).toBeInTheDocument();
    expect(screen.getByTestId("wall-camera-tile-cam-16")).toBeInTheDocument();
    expect(screen.queryByTestId("wall-camera-tile-cam-17")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next wall page" }));
    expect(screen.getByText("Page 2 / 2")).toBeInTheDocument();
    expect(screen.getByTestId("wall-camera-tile-cam-17")).toBeInTheDocument();
    expect(screen.getByTestId("wall-camera-tile-cam-18")).toBeInTheDocument();
    expect(screen.getByTestId("wall-placeholder-19")).toBeInTheDocument();
    expect(screen.getByTestId("wall-placeholder-32")).toBeInTheDocument();
  });

  it("renders empty state when no cameras exist", async () => {
    vi.spyOn(camerasApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 50, total_items: 0, total_pages: 0 },
    });

    renderLivePage();

    expect(await screen.findByText("No cameras added yet")).toBeInTheDocument();
  });
});
