import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sitesApi } from "../../sites/api/sitesApi";
import { eventsApi } from "../api/eventsApi";
import { EventsPage } from "./EventsPage";

function renderEventsPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("EventsPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("forwards per_page and unified date range preset filters to eventsApi", async () => {
    vi.spyOn(sitesApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 50, total_items: 0, total_pages: 0 },
    });

    const listSpy = vi.spyOn(eventsApi, "list").mockResolvedValue({
      items: [
        {
          event_id: "evt-1",
          site_id: "site-dev-samples",
          camera_id: "cam-vigi-c440",
          gate_type: "mixed",
          vehicle_type: "four_wheeler",
          direction: "in",
          track_id: 101,
          confidence: 0.88,
          crossed_at: "2026-12-01T08:00:00Z",
          snapshot_path: null,
        },
      ],
      meta: { current_page: 1, per_page: 10, total_items: 1, total_pages: 1 },
    });

    renderEventsPage();

    expect(await screen.findByText("cam-vigi-c440")).toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, per_page: 10 }),
      expect.anything(),
    );

    fireEvent.change(screen.getByLabelText("Rows per page"), { target: { value: "50" } });

    // Open unified date range picker and select "Today" preset
    fireEvent.click(screen.getByRole("button", { name: "Select date range" }));
    fireEvent.click(screen.getByRole("button", { name: "Today" }));

    await waitFor(() => {
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          page: 1,
          per_page: 50,
          from: expect.any(String),
          to: expect.any(String),
        }),
        expect.anything(),
      );
    });
  });

  it("exports directly without filters and offers filtered vs all scope when filters are active", async () => {
    vi.spyOn(sitesApi, "list").mockResolvedValue({
      items: [],
      meta: { current_page: 1, per_page: 50, total_items: 0, total_pages: 0 },
    });
    vi.spyOn(eventsApi, "list").mockResolvedValue({
      items: [
        {
          event_id: "evt-1",
          site_id: "site-dev-samples",
          camera_id: "cam-vigi-c440",
          gate_type: "mixed",
          vehicle_type: "four_wheeler",
          direction: "in",
          track_id: 101,
          confidence: 0.88,
          crossed_at: "2026-12-01T08:00:00Z",
          snapshot_path: null,
        },
      ],
      meta: { current_page: 1, per_page: 10, total_items: 1, total_pages: 1 },
    });
    const exportSpy = vi
      .spyOn(eventsApi, "exportReport")
      .mockResolvedValue("crossing-report-20261208.pdf");

    renderEventsPage();

    expect(await screen.findByText("cam-vigi-c440")).toBeInTheDocument();

    // No filters active -> 1-click direct PDF export
    fireEvent.click(screen.getByRole("button", { name: /Export PDF/i }));
    await waitFor(() => {
      expect(exportSpy).toHaveBeenCalledWith({ format: "pdf" });
    });

    // Activate a filter -> button opens scope menu (Filtered vs All)
    fireEvent.change(screen.getByLabelText("Filter by direction"), { target: { value: "in" } });
    expect(await screen.findByText("cam-vigi-c440")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Export Excel/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Filtered Data/i }));

    await waitFor(() => {
      expect(exportSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ format: "xlsx", direction: "in" }),
      );
    });
  });
});
