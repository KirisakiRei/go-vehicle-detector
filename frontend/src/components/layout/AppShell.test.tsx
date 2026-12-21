import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../../lib/i18n";
import { camerasApi } from "../../features/cameras/api/camerasApi";
import { AppShell } from "./AppShell";

vi.mock("../../api/useRealtimeEvents", () => ({
  useRealtimeEvents: () => "live" as const,
}));

describe("AppShell operational header", () => {
  it("shows live clock and camera online summary without breadcrumbs", async () => {
    vi.spyOn(camerasApi, "list").mockResolvedValue({
      items: [
        {
          id: "c-1",
          camera_id: "cam-north",
          site_id: "site-1",
          site_uuid: "uuid-site-1",
          name: "North Entrance",
          gate_type: "four_wheeler",
          rtsp_url: "rtsp://localhost/cam-north",
          webrtc_url: "",
          target_fps: 12,
          confidence_threshold: 0.35,
          min_track_frames: 4,
          track_buffer_seconds: 5,
          count_ttl_seconds: 30,
          config_version: 1,
          status: "online",
          effective_fps: 12,
          last_frame_at: null,
          last_heartbeat_at: null,
          reconnect_count: 0,
          roi_polygon: [],
          counting_zone: {
            entry_line: [
              { x: 0.2, y: 0.5 },
              { x: 0.8, y: 0.5 },
            ],
            exit_line: [
              { x: 0.2, y: 0.6 },
              { x: 0.8, y: 0.6 },
            ],
            in_direction: "entry_to_exit",
            direction_mode: "in",
          },
          created_at: "2026-12-13T00:00:00Z",
          updated_at: "2026-12-13T00:00:00Z",
        },
        {
          id: "c-2",
          camera_id: "cam-south",
          site_id: "site-1",
          site_uuid: "uuid-site-1",
          name: "South Exit",
          gate_type: "motorcycle",
          rtsp_url: "rtsp://localhost/cam-south",
          webrtc_url: "",
          target_fps: 12,
          confidence_threshold: 0.35,
          min_track_frames: 4,
          track_buffer_seconds: 5,
          count_ttl_seconds: 30,
          config_version: 1,
          status: "offline",
          effective_fps: 0,
          last_frame_at: null,
          last_heartbeat_at: null,
          reconnect_count: 2,
          roi_polygon: [],
          counting_zone: {
            entry_line: [
              { x: 0.2, y: 0.5 },
              { x: 0.8, y: 0.5 },
            ],
            exit_line: [
              { x: 0.2, y: 0.6 },
              { x: 0.8, y: 0.6 },
            ],
            in_direction: "entry_to_exit",
            direction_mode: "out",
          },
          created_at: "2026-12-13T00:00:00Z",
          updated_at: "2026-12-13T00:00:00Z",
        },
      ],
      meta: { current_page: 1, per_page: 100, total_items: 2, total_pages: 1 },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <LanguageProvider>
          <MemoryRouter initialEntries={["/cameras/cam-north/calibrate"]}>
            <AppShell>
              <div>workspace</div>
            </AppShell>
          </MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>,
    );

    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).not.toBeInTheDocument();
    expect(await screen.findByText("1/2 Cameras Online")).toBeInTheDocument();
  });
});
