import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { camerasApi } from "../../cameras/api/camerasApi";
import { sitesApi } from "../api/sitesApi";
import { SitesPage } from "./SitesPage";

function renderSitesPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SitesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("SitesPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("supports creating and editing sites via modal and guards deletion when cameras are assigned", async () => {
    vi.spyOn(sitesApi, "list").mockResolvedValue({
      items: [
        {
          id: "site-uuid-1",
          code: "site-central",
          name: "Mall Central",
          location: "Medan",
          created_at: "2026-12-01T08:00:00Z",
          updated_at: "2026-12-01T08:00:00Z",
        },
        {
          id: "site-uuid-2",
          code: "site-empty",
          name: "Annex Building",
          location: "Medan Utara",
          created_at: "2026-12-02T08:00:00Z",
          updated_at: "2026-12-02T08:00:00Z",
        },
      ],
      meta: { current_page: 1, per_page: 50, total_items: 2, total_pages: 1 },
    });

    vi.spyOn(camerasApi, "list").mockResolvedValue({
      items: [
        {
          id: "cam-uuid-1",
          camera_id: "cam-north-r4",
          site_id: "site-central",
          site_uuid: "site-uuid-1",
          name: "North Gate R4",
          gate_type: "four_wheeler",
          rtsp_url: "rtsp://localhost:8554/cam-north-r4",
          webrtc_url: "http://localhost:8889/cam-north-r4/whep",
          config_version: 1,
          target_fps: 12,
          confidence_threshold: 0.35,
          min_track_frames: 4,
          track_buffer_seconds: 2,
          count_ttl_seconds: 120,
          roi_polygon: [],
          counting_zone: {
            entry_line: [
              { x: 0.1, y: 0.5 },
              { x: 0.9, y: 0.5 },
            ],
            exit_line: [
              { x: 0.1, y: 0.6 },
              { x: 0.9, y: 0.6 },
            ],
            in_direction: "entry_to_exit",
            direction_mode: "in",
          },
          status: "online",
          effective_fps: 12,
          last_frame_at: null,
          reconnect_count: 0,
          last_heartbeat_at: null,
          created_at: "2026-12-01T08:00:00Z",
          updated_at: "2026-12-01T08:00:00Z",
        },
      ],
      meta: { current_page: 1, per_page: 100, total_items: 1, total_pages: 1 },
    });

    const createSpy = vi.spyOn(sitesApi, "create").mockResolvedValue({
      id: "site-uuid-3",
      code: "site-west-plaza",
      name: "West Plaza",
      location: "Binjai",
      created_at: "2026-12-08T08:00:00Z",
      updated_at: "2026-12-08T08:00:00Z",
    });
    const updateSpy = vi.spyOn(sitesApi, "update").mockResolvedValue({
      id: "site-uuid-1",
      code: "site-central",
      name: "Mall Central Updated",
      location: "Medan Kota",
      created_at: "2026-12-01T08:00:00Z",
      updated_at: "2026-12-08T08:00:00Z",
    });
    const removeSpy = vi.spyOn(sitesApi, "remove").mockResolvedValue();

    renderSitesPage();

    expect(await screen.findByText("Mall Central")).toBeInTheDocument();
    expect(screen.getByText("1 camera")).toBeInTheDocument();
    expect(screen.getByText("0 cameras")).toBeInTheDocument();

    // 1. Add Location via modal (auto-slugs Location Code from Location Name)
    fireEvent.click(screen.getByRole("button", { name: /Add Location/i }));
    fireEvent.change(screen.getByLabelText("Location Name"), { target: { value: "West Plaza" } });
    fireEvent.change(screen.getByLabelText("Area / Floor"), { target: { value: "Binjai" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Location" }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        code: "site-west-plaza",
        name: "West Plaza",
        location: "Binjai",
      });
    });

    // 2. Edit Location via modal
    fireEvent.click(screen.getByRole("button", { name: "Edit Mall Central" }));
    fireEvent.change(screen.getByLabelText("Location Name"), {
      target: { value: "Mall Central Updated" },
    });
    fireEvent.change(screen.getByLabelText("Area / Floor"), { target: { value: "Medan Kota" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith("site-central", {
        name: "Mall Central Updated",
        location: "Medan Kota",
      });
    });

    // 3. Delete guard blocks location with assigned cameras
    fireEvent.click(screen.getByRole("button", { name: "Delete Mall Central" }));
    expect(screen.getByText("Cannot Delete Location")).toBeInTheDocument();
    expect(screen.getByText("North Gate R4")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete Location" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    // 4. Empty location allows deletion
    fireEvent.click(screen.getByRole("button", { name: "Delete Annex Building" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete Location" }));

    await waitFor(() => {
      expect(removeSpy).toHaveBeenCalledWith("site-empty");
    });
  });
});
