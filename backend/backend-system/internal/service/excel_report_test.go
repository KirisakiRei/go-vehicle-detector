package service

import (
	"bytes"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/xuri/excelize/v2"

	"go-detector/backend-system/internal/model"
)

func TestBuildCrossingEventsWorkbookWithDataAndCharts(t *testing.T) {
	offset := 420 // UTC+07:00
	loc, tzLabel := resolveExportLocation(&offset, "Asia/Jakarta")
	now := time.Date(2026, 12, 8, 11, 30, 0, 0, time.UTC)
	from := time.Date(2026, 12, 1, 0, 0, 0, 0, loc)
	to := time.Date(2026, 12, 8, 23, 59, 59, 0, loc)

	events := []model.CrossingEvent{
		{
			ID:          uuid.New(),
			SiteCode:    "site-mall-central",
			CameraCode:  "cam-north-r4",
			GateType:    "four_wheeler",
			VehicleType: "four_wheeler",
			Direction:   "in",
			TrackID:     101,
			Confidence:  0.91,
			CrossedAt:   now.Add(-2 * time.Hour),
		},
		{
			ID:          uuid.New(),
			SiteCode:    "site-mall-central",
			CameraCode:  "cam-north-r4",
			GateType:    "four_wheeler",
			VehicleType: "four_wheeler",
			Direction:   "out",
			TrackID:     102,
			Confidence:  0.88,
			CrossedAt:   now.Add(-1 * time.Hour),
		},
		{
			ID:          uuid.New(),
			SiteCode:    "site-mall-central",
			CameraCode:  "cam-south-moto",
			GateType:    "motorcycle",
			VehicleType: "motorcycle",
			Direction:   "in",
			TrackID:     205,
			Confidence:  0.84,
			CrossedAt:   now.Add(-30 * time.Minute),
		},
	}

	raw, err := BuildCrossingEventsWorkbook(ExcelReportInput{
		Events:      events,
		TotalCount:  int64(len(events)),
		CameraNames: map[string]string{"cam-north-r4": "North Gate R4", "cam-south-moto": "South Gate Moto"},
		SiteNames:   map[string]string{"site-mall-central": "Mall Central"},
		SiteFilter:  "site-mall-central",
		From:        &from,
		To:          &to,
		ExportedAt:  now,
		Location:    loc,
		TZLabel:     tzLabel,
	})
	if err != nil {
		t.Fatalf("BuildCrossingEventsWorkbook returned error: %v", err)
	}
	if len(raw) == 0 {
		t.Fatal("expected non-empty xlsx payload")
	}

	wb, err := excelize.OpenReader(bytes.NewReader(raw))
	if err != nil {
		t.Fatalf("failed to open generated xlsx: %v", err)
	}
	defer func() { _ = wb.Close() }()

	if sheets := wb.GetSheetList(); len(sheets) != 2 || sheets[0] != summarySheetName || sheets[1] != eventsSheetName {
		t.Fatalf("unexpected sheets: %v", sheets)
	}

	// Verify KPI values & vehicle breakdown on Summary sheet
	valIn, err := wb.GetCellValue(summarySheetName, "A10")
	if err != nil || valIn != "2" {
		t.Fatalf("expected Vehicles In = 2, got %q (err=%v)", valIn, err)
	}
	valOut, err := wb.GetCellValue(summarySheetName, "B10")
	if err != nil || valOut != "1" {
		t.Fatalf("expected Vehicles Out = 1, got %q (err=%v)", valOut, err)
	}
	gateLabel, err := wb.GetCellValue(summarySheetName, "A20")
	if err != nil || gateLabel != "North Gate R4" {
		t.Fatalf("expected top gate 'North Gate R4', got %q (err=%v)", gateLabel, err)
	}

	// Verify raw rows on Crossing Events sheet
	rows, err := wb.GetRows(eventsSheetName)
	if err != nil {
		t.Fatalf("failed to read events sheet rows: %v", err)
	}
	// Row 1 banner, row 2 blank, row 3 header, rows 4-6 data (3 events)
	if len(rows) < 6 {
		t.Fatalf("expected at least 6 rows on events sheet, got %d", len(rows))
	}
	if rows[3][3] != "North Gate R4" {
		t.Fatalf("expected human camera name 'North Gate R4' in row 4, got %q", rows[3][3])
	}
}

func TestBuildCrossingEventsWorkbookEmptyDataset(t *testing.T) {
	raw, err := BuildCrossingEventsWorkbook(ExcelReportInput{
		Events:     nil,
		TotalCount: 0,
		ExportedAt: time.Now().UTC(),
		Location:   time.UTC,
		TZLabel:    "UTC",
	})
	if err != nil {
		t.Fatalf("expected empty workbook to succeed, got: %v", err)
	}
	wb, err := excelize.OpenReader(bytes.NewReader(raw))
	if err != nil {
		t.Fatalf("failed to open empty xlsx: %v", err)
	}
	_ = wb.Close()
}
