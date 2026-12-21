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

  it("opens preview modal for PDF and Excel exports before triggering download", async () => {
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

    const pdfBlob = new Blob(["%PDF-1.4 mock"], { type: "application/pdf" });
    const fetchBlobSpy = vi
      .spyOn(eventsApi, "fetchExportBlob")
      .mockResolvedValue({ blob: pdfBlob, filename: "crossing-report-20261208.pdf" });
    const triggerDownloadSpy = vi
      .spyOn(eventsApi, "triggerBlobDownload")
      .mockImplementation(() => undefined);
    const exportSpy = vi
      .spyOn(eventsApi, "exportReport")
      .mockResolvedValue("crossing-report-20261208.xlsx");
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn().mockReturnValue("blob:mock-pdf-preview");
    URL.revokeObjectURL = vi.fn();

    try {
      renderEventsPage();

      expect(await screen.findByText("cam-vigi-c440")).toBeInTheDocument();

      // 1. Click Export PDF -> opens preview modal first (does not download immediately)
      fireEvent.click(screen.getByRole("button", { name: /Export PDF/i }));
      expect(await screen.findByText("PDF Report Preview")).toBeInTheDocument();
      await waitFor(() => {
        expect(fetchBlobSpy).toHaveBeenCalledWith({ format: "pdf" }, expect.any(AbortSignal));
      });
      expect(triggerDownloadSpy).not.toHaveBeenCalled();

      // Confirm download inside preview modal reuses previewed PDF blob
      const downloadPdfBtn = await screen.findByRole("button", { name: /Download PDF/i });
      await waitFor(() => expect(downloadPdfBtn).not.toBeDisabled());
      fireEvent.click(downloadPdfBtn);
      expect(triggerDownloadSpy).toHaveBeenCalledWith(pdfBlob, "crossing-report-20261208.pdf");

      fireEvent.click(screen.getByRole("button", { name: "Close preview" }));

      // 2. Activate filter -> click Export Excel -> opens spreadsheet preview with scope toggle
      fireEvent.change(screen.getByLabelText("Filter by direction"), { target: { value: "in" } });
      expect(await screen.findByText("cam-vigi-c440")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /Export Excel/i }));
      expect(await screen.findByText("Excel Spreadsheet Preview")).toBeInTheDocument();
      expect(exportSpy).not.toHaveBeenCalled();

      const downloadExcelBtn = await screen.findByRole("button", { name: /Download Excel/i });
      await waitFor(() => expect(downloadExcelBtn).not.toBeDisabled());
      fireEvent.click(downloadExcelBtn);

      await waitFor(() => {
        expect(exportSpy).toHaveBeenCalledWith(
          expect.objectContaining({ format: "xlsx", direction: "in" }),
        );
      });
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
