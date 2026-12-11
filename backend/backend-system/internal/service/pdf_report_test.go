package service

import (
	"bytes"
	"testing"
	"time"

	"github.com/google/uuid"

	"go-detector/backend-system/internal/model"
)

func TestBuildCrossingEventsPDF(t *testing.T) {
	offset := 420
	loc, tzLabel := resolveExportLocation(&offset, "Asia/Jakarta")
	now := time.Date(2026, 12, 8, 11, 30, 0, 0, time.UTC)

	events := []model.CrossingEvent{
		{
			ID:          uuid.New(),
			SiteCode:    "site-mall-central",
			CameraCode:  "cam-north-r4",
			GateType:    "four_wheeler",
			VehicleType: "four_wheeler",
			Direction:   "in",
			TrackID:     12,
			Confidence:  0.92,
			CrossedAt:   now.Add(-1 * time.Hour),
		},
		{
			ID:          uuid.New(),
			SiteCode:    "site-mall-central",
			CameraCode:  "cam-south-moto",
			GateType:    "motorcycle",
			VehicleType: "motorcycle",
			Direction:   "out",
			TrackID:     44,
			Confidence:  0.85,
			CrossedAt:   now.Add(-15 * time.Minute),
		},
	}

	raw, err := BuildCrossingEventsPDF(ExcelReportInput{
		Events:      events,
		TotalCount:  2,
		CameraNames: map[string]string{"cam-north-r4": "North Gate R4", "cam-south-moto": "South Gate Moto"},
		SiteNames:   map[string]string{"site-mall-central": "Mall Central"},
		ExportedAt:  now,
		Location:    loc,
		TZLabel:     tzLabel,
	})
	if err != nil {
		t.Fatalf("BuildCrossingEventsPDF failed: %v", err)
	}
	if !bytes.HasPrefix(raw, []byte("%PDF-")) {
		t.Fatalf("expected valid PDF header, got prefix %q", string(raw[:min(16, len(raw))]))
	}
	if len(raw) < 1000 {
		t.Fatalf("expected substantial PDF payload, got %d bytes", len(raw))
	}
}

func TestBuildCrossingEventsPDFEmpty(t *testing.T) {
	raw, err := BuildCrossingEventsPDF(ExcelReportInput{
		Events:     nil,
		TotalCount: 0,
		ExportedAt: time.Now().UTC(),
		Location:   time.UTC,
		TZLabel:    "UTC",
	})
	if err != nil {
		t.Fatalf("BuildCrossingEventsPDF empty failed: %v", err)
	}
	if !bytes.HasPrefix(raw, []byte("%PDF-")) {
		t.Fatalf("expected valid PDF header")
	}
}
