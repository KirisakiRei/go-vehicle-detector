package service

import (
	"bytes"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/xuri/excelize/v2"

	"go-detector/backend-system/internal/model"
)

const (
	maxExportRows    = 50_000
	summarySheetName = "Summary & Charts"
	eventsSheetName  = "Crossing Events"
	colorNavyHex     = "152850"
	colorGoldHex     = "C9A25F"
	colorGoldSoftHex = "FBF5E4"
	colorIvoryHex    = "FAF7F1"
	colorBorderHex   = "E2D5BC"
	colorInkHex      = "1E293B"
	colorMutedHex    = "64748B"
	colorEmeraldHex  = "0F9D75"
	colorAmberHex    = "B68F4C"
)

type ExcelReportInput struct {
	Events      []model.CrossingEvent
	TotalCount  int64
	CameraNames map[string]string
	SiteNames   map[string]string
	SiteFilter  string
	Vehicle     string
	Direction   string
	From        *time.Time
	To          *time.Time
	ExportedAt  time.Time
	Location    *time.Location
	TZLabel     string
}

type gateAggregate struct {
	GateLabel string
	CountIn   int64
	CountOut  int64
}

type reportSummary struct {
	TotalIn  int64
	TotalOut int64
	R4In     int64
	R4Out    int64
	MotoIn   int64
	MotoOut  int64
	Gates    []gateAggregate
}

func summarizeReport(input ExcelReportInput) reportSummary {
	var sum reportSummary
	gateMap := make(map[string]*gateAggregate)

	for _, ev := range input.Events {
		label := ev.CameraCode
		if name, ok := input.CameraNames[ev.CameraCode]; ok && strings.TrimSpace(name) != "" {
			label = name
		}
		agg, exists := gateMap[ev.CameraCode]
		if !exists {
			agg = &gateAggregate{GateLabel: label}
			gateMap[ev.CameraCode] = agg
		}

		if ev.Direction == "in" {
			sum.TotalIn++
			agg.CountIn++
			if ev.VehicleType == "four_wheeler" {
				sum.R4In++
			} else {
				sum.MotoIn++
			}
		} else {
			sum.TotalOut++
			agg.CountOut++
			if ev.VehicleType == "four_wheeler" {
				sum.R4Out++
			} else {
				sum.MotoOut++
			}
		}
	}

	gates := make([]gateAggregate, 0, len(gateMap))
	for _, g := range gateMap {
		gates = append(gates, *g)
	}
	sort.Slice(gates, func(i, j int) bool {
		ti := gates[i].CountIn + gates[i].CountOut
		tj := gates[j].CountIn + gates[j].CountOut
		if ti != tj {
			return ti > tj
		}
		return gates[i].GateLabel < gates[j].GateLabel
	})
	sum.Gates = gates
	return sum
}

func formatReportPeriod(from, to *time.Time, loc *time.Location) string {
	if from != nil && to != nil {
		return fmt.Sprintf(
			"%s - %s",
			from.In(loc).Format("02 Jan 2006"),
			to.In(loc).Format("02 Jan 2006"),
		)
	}
	if from != nil {
		return fmt.Sprintf("From %s", from.In(loc).Format("02 Jan 2006"))
	}
	if to != nil {
		return fmt.Sprintf("Up to %s", to.In(loc).Format("02 Jan 2006"))
	}
	return "All Time"
}

func formatAppliedFilters(input ExcelReportInput) string {
	siteLabel := "All Sites"
	if input.SiteFilter != "" {
		if name, ok := input.SiteNames[input.SiteFilter]; ok && name != "" {
			siteLabel = name
		} else {
			siteLabel = input.SiteFilter
		}
	}
	vehicleLabel := "All Vehicles"
	if input.Vehicle != "" {
		vehicleLabel = formatVehicleLabel(input.Vehicle)
	}
	dirLabel := "All Directions"
	if input.Direction != "" {
		dirLabel = strings.ToUpper(input.Direction)
	}
	return fmt.Sprintf("Site: %s  |  Vehicle: %s  |  Direction: %s", siteLabel, vehicleLabel, dirLabel)
}

func resolveExportLocation(offsetMin *int, tzName string) (*time.Location, string) {
	if offsetMin != nil {
		off := *offsetMin
		sign := "+"
		absMin := off
		if absMin < 0 {
			sign = "-"
			absMin = -absMin
		}
		utcLabel := fmt.Sprintf("UTC%s%02d:%02d", sign, absMin/60, absMin%60)
		label := utcLabel
		if trimmed := strings.TrimSpace(tzName); trimmed != "" {
			label = fmt.Sprintf("%s (%s)", trimmed, utcLabel)
		}
		return time.FixedZone(utcLabel, off*60), label
	}
	return time.UTC, "UTC"
}

// BuildCrossingEventsWorkbook builds a styled two-sheet Excel workbook with
// native Doughnut (vehicle type) and Clustered Column (in/out per gate) charts.
func BuildCrossingEventsWorkbook(input ExcelReportInput) ([]byte, error) {
	loc := input.Location
	if loc == nil {
		loc = time.UTC
	}
	tzLabel := input.TZLabel
	if tzLabel == "" {
		tzLabel = "UTC"
	}

	f := excelize.NewFile()
	defer func() {
		_ = f.Close()
	}()

	defaultSheet := f.GetSheetName(0)
	if err := f.SetSheetName(defaultSheet, summarySheetName); err != nil {
		return nil, fmt.Errorf("rename summary sheet: %w", err)
	}
	if _, err := f.NewSheet(eventsSheetName); err != nil {
		return nil, fmt.Errorf("create events sheet: %w", err)
	}

	sum := summarizeReport(input)

	styles, err := createWorkbookStyles(f)
	if err != nil {
		return nil, err
	}

	if err := populateSummarySheet(f, styles, input, loc, tzLabel, sum.TotalIn, sum.TotalOut, sum.R4In, sum.R4Out, sum.MotoIn, sum.MotoOut, sum.Gates); err != nil {
		return nil, err
	}
	if err := populateEventsSheet(f, styles, input, loc, tzLabel); err != nil {
		return nil, err
	}

	f.SetActiveSheet(0)

	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		return nil, fmt.Errorf("serialize workbook: %w", err)
	}
	return buf.Bytes(), nil
}

type workbookStyles struct {
	bannerTitle  int
	bannerSub    int
	sectionTitle int
	metaLabel    int
	metaValue    int
	kpiLabel     int
	kpiValue     int
	kpiValueNavy int
	tableHeader  int
	cellText     int
	cellTextAlt  int
	cellNum      int
	cellNumAlt   int
	cellPct      int
	cellPctAlt   int
	cellIn       int
	cellInAlt    int
	cellOut      int
	cellOutAlt   int
	totalLabel   int
	totalNum     int
}

func createWorkbookStyles(f *excelize.File) (workbookStyles, error) {
	var s workbookStyles
	var err error

	thinBorder := []excelize.Border{
		{Type: "left", Color: colorBorderHex, Style: 1},
		{Type: "right", Color: colorBorderHex, Style: 1},
		{Type: "top", Color: colorBorderHex, Style: 1},
		{Type: "bottom", Color: colorBorderHex, Style: 1},
	}

	s.bannerTitle, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 15, Bold: true, Color: "FFFFFF"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorNavyHex}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", Indent: 1},
	})
	if err != nil {
		return s, err
	}

	s.bannerSub, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Italic: true, Color: colorGoldHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorNavyHex}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", Indent: 1},
	})
	if err != nil {
		return s, err
	}

	s.sectionTitle, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 11, Bold: true, Color: colorNavyHex},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.metaLabel, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Bold: true, Color: colorMutedHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorIvoryHex}, Pattern: 1},
		Border:    thinBorder,
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", Indent: 1},
	})
	if err != nil {
		return s, err
	}

	s.metaValue, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Bold: false, Color: colorInkHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"FFFFFF"}, Pattern: 1},
		Border:    thinBorder,
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", Indent: 1},
	})
	if err != nil {
		return s, err
	}

	s.kpiLabel, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 9, Bold: true, Color: colorMutedHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorIvoryHex}, Pattern: 1},
		Border:    thinBorder,
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.kpiValue, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 16, Bold: true, Color: colorNavyHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"FFFFFF"}, Pattern: 1},
		Border:    thinBorder,
		NumFmt:    3, // #,##0
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.kpiValueNavy, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 16, Bold: true, Color: "FFFFFF"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorNavyHex}, Pattern: 1},
		Border:    thinBorder,
		NumFmt:    3,
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.tableHeader, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Bold: true, Color: "FFFFFF"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorNavyHex}, Pattern: 1},
		Border:    thinBorder,
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.cellText, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Color: colorInkHex},
		Border:    thinBorder,
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.cellTextAlt, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Color: colorInkHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorIvoryHex}, Pattern: 1},
		Border:    thinBorder,
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.cellNum, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Color: colorInkHex},
		Border:    thinBorder,
		NumFmt:    3,
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.cellNumAlt, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Color: colorInkHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorIvoryHex}, Pattern: 1},
		Border:    thinBorder,
		NumFmt:    3,
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.cellPct, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Color: colorInkHex},
		Border:    thinBorder,
		NumFmt:    10, // 0.00%
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.cellPctAlt, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Color: colorInkHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorIvoryHex}, Pattern: 1},
		Border:    thinBorder,
		NumFmt:    10,
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.cellIn, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Bold: true, Color: colorEmeraldHex},
		Border:    thinBorder,
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.cellInAlt, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Bold: true, Color: colorEmeraldHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorIvoryHex}, Pattern: 1},
		Border:    thinBorder,
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.cellOut, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Bold: true, Color: colorAmberHex},
		Border:    thinBorder,
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.cellOutAlt, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Bold: true, Color: colorAmberHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorIvoryHex}, Pattern: 1},
		Border:    thinBorder,
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.totalLabel, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Bold: true, Color: colorNavyHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorGoldSoftHex}, Pattern: 1},
		Border:    thinBorder,
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	s.totalNum, err = f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Family: "Calibri", Size: 10, Bold: true, Color: colorNavyHex},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{colorGoldSoftHex}, Pattern: 1},
		Border:    thinBorder,
		NumFmt:    3,
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "center"},
	})
	if err != nil {
		return s, err
	}

	return s, nil
}

func populateSummarySheet(
	f *excelize.File,
	s workbookStyles,
	input ExcelReportInput,
	loc *time.Location,
	tzLabel string,
	totalIn, totalOut, r4In, r4Out, motoIn, motoOut int64,
	gates []gateAggregate,
) error {
	showGrid := false
	_ = f.SetSheetView(summarySheetName, 0, &excelize.ViewOptions{ShowGridLines: &showGrid})

	// Column widths for crisp readability.
	colWidths := map[string]float64{
		"A": 28,
		"B": 15,
		"C": 15,
		"D": 15,
		"E": 4,
		"F": 14,
		"G": 14,
		"H": 14,
		"I": 14,
		"J": 14,
		"K": 14,
		"L": 14,
	}
	for col, width := range colWidths {
		_ = f.SetColWidth(summarySheetName, col, col, width)
	}

	// Title Banner
	_ = f.MergeCell(summarySheetName, "A1", "L1")
	_ = f.MergeCell(summarySheetName, "A2", "L2")
	_ = f.SetRowHeight(summarySheetName, 1, 30)
	_ = f.SetRowHeight(summarySheetName, 2, 20)
	_ = f.SetCellValue(summarySheetName, "A1", "VEHICLE COUNTING & GATE MONITORING REPORT")
	_ = f.SetCellValue(summarySheetName, "A2", "Operational Traffic Summary, Distribution & Gate Breakdown")
	_ = f.SetCellStyle(summarySheetName, "A1", "L1", s.bannerTitle)
	_ = f.SetCellStyle(summarySheetName, "A2", "L2", s.bannerSub)

	// Metadata Block (Rows 4–7)
	periodText := "All Time"
	if input.From != nil && input.To != nil {
		periodText = fmt.Sprintf(
			"%s – %s",
			input.From.In(loc).Format("02 Jan 2006"),
			input.To.In(loc).Format("02 Jan 2006"),
		)
	} else if input.From != nil {
		periodText = fmt.Sprintf("From %s", input.From.In(loc).Format("02 Jan 2006"))
	} else if input.To != nil {
		periodText = fmt.Sprintf("Up to %s", input.To.In(loc).Format("02 Jan 2006"))
	}

	siteLabel := "All Sites"
	if input.SiteFilter != "" {
		if name, ok := input.SiteNames[input.SiteFilter]; ok && name != "" {
			siteLabel = name
		} else {
			siteLabel = input.SiteFilter
		}
	}
	vehicleLabel := "All Vehicles"
	if input.Vehicle != "" {
		vehicleLabel = formatVehicleLabel(input.Vehicle)
	}
	dirLabel := "All Directions"
	if input.Direction != "" {
		dirLabel = strings.ToUpper(input.Direction)
	}

	recordsText := fmt.Sprintf("%d events", len(input.Events))
	if input.TotalCount > int64(len(input.Events)) {
		recordsText = fmt.Sprintf("%d of %d events (capped at %d)", len(input.Events), input.TotalCount, maxExportRows)
	}

	metaRows := [][2]string{
		{"Exported At", fmt.Sprintf("%s (%s)", input.ExportedAt.In(loc).Format("02 Jan 2006, 15:04:05"), tzLabel)},
		{"Report Period", periodText},
		{"Applied Filters", fmt.Sprintf("Site: %s  |  Vehicle: %s  |  Direction: %s", siteLabel, vehicleLabel, dirLabel)},
		{"Records Included", recordsText},
	}
	for i, row := range metaRows {
		r := 4 + i
		_ = f.SetRowHeight(summarySheetName, r, 21)
		_ = f.MergeCell(summarySheetName, fmt.Sprintf("B%d", r), fmt.Sprintf("D%d", r))
		_ = f.SetCellValue(summarySheetName, fmt.Sprintf("A%d", r), row[0])
		_ = f.SetCellValue(summarySheetName, fmt.Sprintf("B%d", r), row[1])
		_ = f.SetCellStyle(summarySheetName, fmt.Sprintf("A%d", r), fmt.Sprintf("A%d", r), s.metaLabel)
		_ = f.SetCellStyle(summarySheetName, fmt.Sprintf("B%d", r), fmt.Sprintf("D%d", r), s.metaValue)
	}

	// Executive KPI Strip (Rows 9–10)
	_ = f.SetRowHeight(summarySheetName, 9, 20)
	_ = f.SetRowHeight(summarySheetName, 10, 32)
	kpiHeaders := []string{"VEHICLES IN", "VEHICLES OUT", "NET INSIDE", "ACTIVE GATES"}
	kpiValues := []int64{totalIn, totalOut, totalIn - totalOut, int64(len(gates))}
	cols := []string{"A", "B", "C", "D"}
	for idx, col := range cols {
		_ = f.SetCellValue(summarySheetName, fmt.Sprintf("%s9", col), kpiHeaders[idx])
		_ = f.SetCellStyle(summarySheetName, fmt.Sprintf("%s9", col), fmt.Sprintf("%s9", col), s.kpiLabel)
		_ = f.SetCellValue(summarySheetName, fmt.Sprintf("%s10", col), kpiValues[idx])
		valStyle := s.kpiValue
		if idx == 2 {
			valStyle = s.kpiValueNavy
		}
		_ = f.SetCellStyle(summarySheetName, fmt.Sprintf("%s10", col), fmt.Sprintf("%s10", col), valStyle)
	}

	// Table 1: Breakdown by Vehicle Type (Rows 12–16)
	_ = f.SetRowHeight(summarySheetName, 12, 22)
	_ = f.SetCellValue(summarySheetName, "A12", "Traffic by Vehicle Type")
	_ = f.SetCellStyle(summarySheetName, "A12", "D12", s.sectionTitle)

	_ = f.SetRowHeight(summarySheetName, 13, 22)
	for idx, h := range []string{"Vehicle Type", "In", "Out", "Total"} {
		cell := fmt.Sprintf("%s13", cols[idx])
		_ = f.SetCellValue(summarySheetName, cell, h)
		_ = f.SetCellStyle(summarySheetName, cell, cell, s.tableHeader)
	}

	vehicleRows := []struct {
		Label string
		In    int64
		Out   int64
	}{
		{"4-Wheeler", r4In, r4Out},
		{"Motorcycle", motoIn, motoOut},
	}
	for idx, vr := range vehicleRows {
		r := 14 + idx
		_ = f.SetRowHeight(summarySheetName, r, 21)
		textStyle, numStyle := s.cellText, s.cellNum
		if idx%2 == 1 {
			textStyle, numStyle = s.cellTextAlt, s.cellNumAlt
		}
		_ = f.SetCellValue(summarySheetName, fmt.Sprintf("A%d", r), vr.Label)
		_ = f.SetCellValue(summarySheetName, fmt.Sprintf("B%d", r), vr.In)
		_ = f.SetCellValue(summarySheetName, fmt.Sprintf("C%d", r), vr.Out)
		_ = f.SetCellFormula(summarySheetName, fmt.Sprintf("D%d", r), fmt.Sprintf("B%d+C%d", r, r))
		_ = f.SetCellStyle(summarySheetName, fmt.Sprintf("A%d", r), fmt.Sprintf("A%d", r), textStyle)
		_ = f.SetCellStyle(summarySheetName, fmt.Sprintf("B%d", r), fmt.Sprintf("D%d", r), numStyle)
	}
	_ = f.SetRowHeight(summarySheetName, 16, 22)
	_ = f.SetCellValue(summarySheetName, "A16", "Total")
	_ = f.SetCellFormula(summarySheetName, "B16", "SUM(B14:B15)")
	_ = f.SetCellFormula(summarySheetName, "C16", "SUM(C14:C15)")
	_ = f.SetCellFormula(summarySheetName, "D16", "SUM(D14:D15)")
	_ = f.SetCellStyle(summarySheetName, "A16", "A16", s.totalLabel)
	_ = f.SetCellStyle(summarySheetName, "B16", "D16", s.totalNum)

	// Table 2: Traffic In vs Out by Gate (Rows 18+)
	_ = f.SetRowHeight(summarySheetName, 18, 22)
	_ = f.SetCellValue(summarySheetName, "A18", "Traffic by Gate / Camera")
	_ = f.SetCellStyle(summarySheetName, "A18", "D18", s.sectionTitle)

	_ = f.SetRowHeight(summarySheetName, 19, 22)
	for idx, h := range []string{"Gate / Camera", "In", "Out", "Total"} {
		cell := fmt.Sprintf("%s19", cols[idx])
		_ = f.SetCellValue(summarySheetName, cell, h)
		_ = f.SetCellStyle(summarySheetName, cell, cell, s.tableHeader)
	}

	gateStartRow := 20
	if len(gates) == 0 {
		_ = f.SetRowHeight(summarySheetName, gateStartRow, 21)
		_ = f.SetCellValue(summarySheetName, "A20", "No events recorded")
		_ = f.SetCellValue(summarySheetName, "B20", 0)
		_ = f.SetCellValue(summarySheetName, "C20", 0)
		_ = f.SetCellValue(summarySheetName, "D20", 0)
		_ = f.SetCellStyle(summarySheetName, "A20", "A20", s.cellText)
		_ = f.SetCellStyle(summarySheetName, "B20", "D20", s.cellNum)
	} else {
		for idx, g := range gates {
			r := gateStartRow + idx
			_ = f.SetRowHeight(summarySheetName, r, 21)
			textStyle, numStyle := s.cellText, s.cellNum
			if idx%2 == 1 {
				textStyle, numStyle = s.cellTextAlt, s.cellNumAlt
			}
			_ = f.SetCellValue(summarySheetName, fmt.Sprintf("A%d", r), g.GateLabel)
			_ = f.SetCellValue(summarySheetName, fmt.Sprintf("B%d", r), g.CountIn)
			_ = f.SetCellValue(summarySheetName, fmt.Sprintf("C%d", r), g.CountOut)
			_ = f.SetCellFormula(summarySheetName, fmt.Sprintf("D%d", r), fmt.Sprintf("B%d+C%d", r, r))
			_ = f.SetCellStyle(summarySheetName, fmt.Sprintf("A%d", r), fmt.Sprintf("A%d", r), textStyle)
			_ = f.SetCellStyle(summarySheetName, fmt.Sprintf("B%d", r), fmt.Sprintf("D%d", r), numStyle)
		}
		gateEndRow := gateStartRow + len(gates) - 1
		totalRow := gateEndRow + 1
		_ = f.SetRowHeight(summarySheetName, totalRow, 22)
		_ = f.SetCellValue(summarySheetName, fmt.Sprintf("A%d", totalRow), "Total")
		_ = f.SetCellFormula(summarySheetName, fmt.Sprintf("B%d", totalRow), fmt.Sprintf("SUM(B%d:B%d)", gateStartRow, gateEndRow))
		_ = f.SetCellFormula(summarySheetName, fmt.Sprintf("C%d", totalRow), fmt.Sprintf("SUM(C%d:C%d)", gateStartRow, gateEndRow))
		_ = f.SetCellFormula(summarySheetName, fmt.Sprintf("D%d", totalRow), fmt.Sprintf("SUM(D%d:D%d)", gateStartRow, gateEndRow))
		_ = f.SetCellStyle(summarySheetName, fmt.Sprintf("A%d", totalRow), fmt.Sprintf("A%d", totalRow), s.totalLabel)
		_ = f.SetCellStyle(summarySheetName, fmt.Sprintf("B%d", totalRow), fmt.Sprintf("D%d", totalRow), s.totalNum)
	}

	// Native Chart 1: Doughnut Chart — Vehicle Type Distribution (F4)
	if r4In+r4Out+motoIn+motoOut > 0 {
		sheetRef := fmt.Sprintf("'%s'", summarySheetName)
		if err := f.AddChart(summarySheetName, "F4", &excelize.Chart{
			Type: excelize.Doughnut,
			Series: []excelize.ChartSeries{
				{
					Name:       fmt.Sprintf("%s!$D$13", sheetRef),
					Categories: fmt.Sprintf("%s!$A$14:$A$15", sheetRef),
					Values:     fmt.Sprintf("%s!$D$14:$D$15", sheetRef),
				},
			},
			Title: []excelize.RichTextRun{
				{
					Text: "Vehicle Distribution (4-Wheeler vs Motorcycle)",
					Font: &excelize.Font{Family: "Calibri", Size: 11, Bold: true, Color: colorNavyHex},
				},
			},
			Legend: excelize.ChartLegend{Position: "bottom"},
			PlotArea: excelize.ChartPlotArea{
				ShowPercent: true,
				ShowVal:     true,
			},
			HoleSize: 55,
			Dimension: excelize.ChartDimension{
				Width:  540,
				Height: 280,
			},
		}); err != nil {
			return fmt.Errorf("add doughnut chart: %w", err)
		}
	}

	// Native Chart 2: Clustered Column Chart — In vs Out per Gate (F19)
	if len(gates) > 0 {
		gateEndRow := gateStartRow + len(gates) - 1
		sheetRef := fmt.Sprintf("'%s'", summarySheetName)
		if err := f.AddChart(summarySheetName, "F19", &excelize.Chart{
			Type: excelize.Col,
			Series: []excelize.ChartSeries{
				{
					Name:       fmt.Sprintf("%s!$B$19", sheetRef),
					Categories: fmt.Sprintf("%s!$A$%d:$A$%d", sheetRef, gateStartRow, gateEndRow),
					Values:     fmt.Sprintf("%s!$B$%d:$B$%d", sheetRef, gateStartRow, gateEndRow),
					Fill:       excelize.Fill{Type: "pattern", Color: []string{colorNavyHex}, Pattern: 1},
				},
				{
					Name:       fmt.Sprintf("%s!$C$19", sheetRef),
					Categories: fmt.Sprintf("%s!$A$%d:$A$%d", sheetRef, gateStartRow, gateEndRow),
					Values:     fmt.Sprintf("%s!$C$%d:$C$%d", sheetRef, gateStartRow, gateEndRow),
					Fill:       excelize.Fill{Type: "pattern", Color: []string{colorGoldHex}, Pattern: 1},
				},
			},
			Title: []excelize.RichTextRun{
				{
					Text: "Traffic In vs Out by Gate",
					Font: &excelize.Font{Family: "Calibri", Size: 11, Bold: true, Color: colorNavyHex},
				},
			},
			Legend: excelize.ChartLegend{Position: "bottom"},
			PlotArea: excelize.ChartPlotArea{
				ShowVal: true,
			},
			Dimension: excelize.ChartDimension{
				Width:  540,
				Height: 300,
			},
		}); err != nil {
			return fmt.Errorf("add bar chart: %w", err)
		}
	}

	return nil
}

func populateEventsSheet(
	f *excelize.File,
	s workbookStyles,
	input ExcelReportInput,
	loc *time.Location,
	tzLabel string,
) error {
	// Banner Row 1
	_ = f.MergeCell(eventsSheetName, "A1", "J1")
	_ = f.SetRowHeight(eventsSheetName, 1, 26)
	_ = f.SetCellValue(
		eventsSheetName,
		"A1",
		fmt.Sprintf(
			"CROSSING EVENTS LOG — Exported %s (%s)",
			input.ExportedAt.In(loc).Format("02 Jan 2006, 15:04:05"),
			tzLabel,
		),
	)
	_ = f.SetCellStyle(eventsSheetName, "A1", "J1", s.bannerTitle)

	headers := []string{
		"No",
		"Timestamp",
		"Site",
		"Gate / Camera",
		"Camera ID",
		"Gate Type",
		"Vehicle Type",
		"Direction",
		"Track ID",
		"Confidence",
	}
	widths := []float64{8, 22, 22, 26, 22, 16, 15, 12, 12, 13}
	cols := []string{"A", "B", "C", "D", "E", "F", "G", "H", "I", "J"}

	_ = f.SetRowHeight(eventsSheetName, 3, 24)
	for i, col := range cols {
		_ = f.SetColWidth(eventsSheetName, col, col, widths[i])
		cell := fmt.Sprintf("%s3", col)
		_ = f.SetCellValue(eventsSheetName, cell, headers[i])
		_ = f.SetCellStyle(eventsSheetName, cell, cell, s.tableHeader)
	}

	for idx, ev := range input.Events {
		r := 4 + idx
		_ = f.SetRowHeight(eventsSheetName, r, 20)

		alt := idx%2 == 1
		textStyle, numStyle, pctStyle := s.cellText, s.cellNum, s.cellPct
		inStyle, outStyle := s.cellIn, s.cellOut
		if alt {
			textStyle, numStyle, pctStyle = s.cellTextAlt, s.cellNumAlt, s.cellPctAlt
			inStyle, outStyle = s.cellInAlt, s.cellOutAlt
		}

		siteName := ev.SiteCode
		if name, ok := input.SiteNames[ev.SiteCode]; ok && strings.TrimSpace(name) != "" {
			siteName = name
		}
		camName := ev.CameraCode
		if name, ok := input.CameraNames[ev.CameraCode]; ok && strings.TrimSpace(name) != "" {
			camName = name
		}

		_ = f.SetCellValue(eventsSheetName, fmt.Sprintf("A%d", r), idx+1)
		_ = f.SetCellValue(eventsSheetName, fmt.Sprintf("B%d", r), ev.CrossedAt.In(loc).Format("2006-01-02 15:04:05"))
		_ = f.SetCellValue(eventsSheetName, fmt.Sprintf("C%d", r), siteName)
		_ = f.SetCellValue(eventsSheetName, fmt.Sprintf("D%d", r), camName)
		_ = f.SetCellValue(eventsSheetName, fmt.Sprintf("E%d", r), ev.CameraCode)
		_ = f.SetCellValue(eventsSheetName, fmt.Sprintf("F%d", r), formatGateLabel(ev.GateType))
		_ = f.SetCellValue(eventsSheetName, fmt.Sprintf("G%d", r), formatVehicleLabel(ev.VehicleType))
		_ = f.SetCellValue(eventsSheetName, fmt.Sprintf("H%d", r), strings.ToUpper(ev.Direction))
		_ = f.SetCellValue(eventsSheetName, fmt.Sprintf("I%d", r), ev.TrackID)
		_ = f.SetCellValue(eventsSheetName, fmt.Sprintf("J%d", r), ev.Confidence)

		_ = f.SetCellStyle(eventsSheetName, fmt.Sprintf("A%d", r), fmt.Sprintf("A%d", r), numStyle)
		_ = f.SetCellStyle(eventsSheetName, fmt.Sprintf("B%d", r), fmt.Sprintf("G%d", r), textStyle)
		if ev.Direction == "in" {
			_ = f.SetCellStyle(eventsSheetName, fmt.Sprintf("H%d", r), fmt.Sprintf("H%d", r), inStyle)
		} else {
			_ = f.SetCellStyle(eventsSheetName, fmt.Sprintf("H%d", r), fmt.Sprintf("H%d", r), outStyle)
		}
		_ = f.SetCellStyle(eventsSheetName, fmt.Sprintf("I%d", r), fmt.Sprintf("I%d", r), numStyle)
		_ = f.SetCellStyle(eventsSheetName, fmt.Sprintf("J%d", r), fmt.Sprintf("J%d", r), pctStyle)
	}

	lastRow := max(3, 3+len(input.Events))
	_ = f.AutoFilter(eventsSheetName, fmt.Sprintf("A3:J%d", lastRow), nil)
	_ = f.SetPanes(eventsSheetName, &excelize.Panes{
		Freeze:      true,
		Split:       false,
		XSplit:      0,
		YSplit:      3,
		TopLeftCell: "A4",
		ActivePane:  "bottomLeft",
	})

	return nil
}

func formatVehicleLabel(v string) string {
	switch v {
	case "four_wheeler":
		return "4-Wheeler"
	case "motorcycle":
		return "Motorcycle"
	default:
		return v
	}
}

func formatGateLabel(g string) string {
	switch g {
	case "four_wheeler":
		return "4-Wheeler Gate"
	case "motorcycle":
		return "Motorcycle Gate"
	case "mixed":
		return "Mixed Gate"
	default:
		return g
	}
}
