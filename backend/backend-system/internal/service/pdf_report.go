package service

import (
	"bytes"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/go-pdf/fpdf"
)

// shortcut: PDF log table caps at 2,000 rows to prevent multi-hundred-page memory spikes while summary KPIs & charts still cover all exported rows; upgrade to streaming PDF only if multi-thousand-page PDFs are requested.
const maxPDFLogRows = 2_000

// BuildCrossingEventsPDF generates a styled A4 Light Luxury PDF report with
// executive KPIs, vector doughnut & grouped bar charts, and a paginated event log.
func BuildCrossingEventsPDF(input ExcelReportInput) ([]byte, error) {
	loc := input.Location
	if loc == nil {
		loc = time.UTC
	}
	tzLabel := input.TZLabel
	if tzLabel == "" {
		tzLabel = "UTC"
	}

	sum := summarizeReport(input)

	pdf := fpdf.New("P", "mm", "A4", "")
	pdf.AliasNbPages("")
	pdf.SetMargins(14, 14, 14)
	pdf.SetAutoPageBreak(true, 16)

	exportedStamp := fmt.Sprintf("%s (%s)", input.ExportedAt.In(loc).Format("02 Jan 2006, 15:04:05"), tzLabel)

	pdf.SetFooterFunc(func() {
		pdf.SetY(-12)
		pdf.SetDrawColor(226, 213, 188)
		pdf.SetLineWidth(0.25)
		pdf.Line(14, pdf.GetY(), 196, pdf.GetY())
		pdf.Ln(2)
		pdf.SetFont("Helvetica", "", 8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(110, 5, "Go-Detector Vehicle Counting Report  |  Exported "+exportedStamp, "", 0, "L", false, 0, "")
		pdf.CellFormat(72, 5, fmt.Sprintf("Page %d of {nb}", pdf.PageNo()), "", 0, "R", false, 0, "")
	})

	// ===== PAGE 1: EXECUTIVE SUMMARY & CHARTS =====
	pdf.AddPage()

	// Navy Header Banner + Gold Accent Rule
	pdf.SetFillColor(21, 40, 80)
	pdf.Rect(14, 14, 182, 22, "F")
	pdf.SetFillColor(201, 162, 95)
	pdf.Rect(14, 36, 182, 1.3, "F")

	pdf.SetXY(19, 17.5)
	pdf.SetFont("Helvetica", "B", 13.5)
	pdf.SetTextColor(255, 255, 255)
	pdf.CellFormat(172, 7, "VEHICLE COUNTING & GATE MONITORING REPORT", "", 1, "L", false, 0, "")

	pdf.SetX(19)
	pdf.SetFont("Helvetica", "I", 9)
	pdf.SetTextColor(201, 162, 95)
	pdf.CellFormat(172, 5, "Operational Traffic Summary, Distribution & Gate Breakdown", "", 1, "L", false, 0, "")

	// Metadata Table
	pdf.SetY(42)
	recordsText := fmt.Sprintf("%d events", len(input.Events))
	if input.TotalCount > int64(len(input.Events)) {
		recordsText = fmt.Sprintf("%d of %d events (capped at %d)", len(input.Events), input.TotalCount, maxExportRows)
	}
	metaRows := [][2]string{
		{"Exported At", exportedStamp},
		{"Report Period", formatReportPeriod(input.From, input.To, loc)},
		{"Applied Filters", formatAppliedFilters(input)},
		{"Records Included", recordsText},
	}

	pdf.SetDrawColor(226, 213, 188)
	pdf.SetLineWidth(0.25)
	for _, row := range metaRows {
		pdf.SetFillColor(250, 247, 241)
		pdf.SetFont("Helvetica", "B", 8.5)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(36, 6.5, "  "+row[0], "1", 0, "L", true, 0, "")

		pdf.SetFillColor(255, 255, 255)
		pdf.SetFont("Helvetica", "", 8.5)
		pdf.SetTextColor(30, 41, 59)
		pdf.CellFormat(146, 6.5, "  "+truncateText(row[1], 88), "1", 1, "L", true, 0, "")
	}

	// 4 KPI Cards
	kpiY := pdf.GetY() + 5
	kpiW := 43.25
	kpiGap := 3.0
	kpis := []struct {
		Label string
		Value int64
		Navy  bool
	}{
		{"VEHICLES IN", sum.TotalIn, false},
		{"VEHICLES OUT", sum.TotalOut, false},
		{"NET INSIDE", sum.TotalIn - sum.TotalOut, true},
		{"ACTIVE GATES", int64(len(sum.Gates)), false},
	}

	for i, kpi := range kpis {
		x := 14.0 + float64(i)*(kpiW+kpiGap)
		if kpi.Navy {
			pdf.SetFillColor(21, 40, 80)
			pdf.SetDrawColor(21, 40, 80)
		} else {
			pdf.SetFillColor(255, 255, 255)
			pdf.SetDrawColor(226, 213, 188)
		}
		pdf.RoundedRect(x, kpiY, kpiW, 21, 2.5, "1234", "FD")

		pdf.SetXY(x, kpiY+2.5)
		pdf.SetFont("Helvetica", "B", 7.5)
		if kpi.Navy {
			pdf.SetTextColor(201, 162, 95)
		} else {
			pdf.SetTextColor(100, 116, 139)
		}
		pdf.CellFormat(kpiW, 4.5, kpi.Label, "", 1, "C", false, 0, "")

		pdf.SetX(x)
		pdf.SetFont("Helvetica", "B", 15)
		if kpi.Navy {
			pdf.SetTextColor(255, 255, 255)
		} else {
			pdf.SetTextColor(21, 40, 80)
		}
		pdf.CellFormat(kpiW, 10, formatCommaInt(kpi.Value), "", 1, "C", false, 0, "")
	}

	// Side-by-Side Vector Charts (Doughnut Left + Bar Chart Right)
	chartY := kpiY + 26
	chartH := 70.0
	leftW := 86.0
	rightW := 91.0
	rightX := 14.0 + leftW + 5.0

	drawPDFDoughnutCard(pdf, 14, chartY, leftW, chartH, sum.R4In+sum.R4Out, sum.MotoIn+sum.MotoOut)
	drawPDFGateBarCard(pdf, rightX, chartY, rightW, chartH, sum.Gates)

	// Summary Tables Below Charts
	pdf.SetY(chartY + chartH + 6)
	drawPDFSummaryTables(pdf, sum)

	// ===== PAGE 2+: CROSSING EVENTS LOG =====
	pdf.AddPage()
	drawPDFEventsLog(pdf, input, loc)

	var buf bytes.Buffer
	if err := pdf.Output(&buf); err != nil {
		return nil, fmt.Errorf("serialize pdf report: %w", err)
	}
	return buf.Bytes(), nil
}

func drawPDFDoughnutCard(pdf *fpdf.Fpdf, x, y, w, h float64, r4Total, motoTotal int64) {
	pdf.SetFillColor(255, 255, 255)
	pdf.SetDrawColor(226, 213, 188)
	pdf.SetLineWidth(0.25)
	pdf.RoundedRect(x, y, w, h, 2.5, "1234", "FD")

	pdf.SetXY(x+4, y+3.5)
	pdf.SetFont("Helvetica", "B", 9.5)
	pdf.SetTextColor(21, 40, 80)
	pdf.CellFormat(w-8, 5, "Vehicle Distribution", "", 1, "L", false, 0, "")

	total := r4Total + motoTotal
	cx := x + 26
	cy := y + 38
	outerR := 18.5
	innerR := 10.5

	if total == 0 {
		pdf.SetDrawColor(226, 213, 188)
		pdf.SetLineWidth(3)
		pdf.Circle(cx, cy, 14.5, "D")
		pdf.SetLineWidth(0.25)
		pdf.SetXY(x+4, y+57)
		pdf.SetFont("Helvetica", "", 8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(w-8, 5, "No crossing data available", "", 0, "C", false, 0, "")
		return
	}

	r4Ratio := float64(r4Total) / float64(total)
	r4Sweep := r4Ratio * 360.0
	motoSweep := 360.0 - r4Sweep

	startDeg := -90.0
	if r4Total > 0 {
		drawPieSlice(pdf, cx, cy, outerR, startDeg, startDeg+r4Sweep, 21, 40, 80)
	}
	if motoTotal > 0 {
		drawPieSlice(pdf, cx, cy, outerR, startDeg+r4Sweep, startDeg+r4Sweep+motoSweep, 201, 162, 95)
	}

	// Cut out inner hole to form doughnut
	pdf.SetFillColor(255, 255, 255)
	pdf.Circle(cx, cy, innerR, "F")

	// Center total text
	pdf.SetXY(cx-innerR, cy-3.8)
	pdf.SetFont("Helvetica", "B", 10)
	pdf.SetTextColor(21, 40, 80)
	pdf.CellFormat(innerR*2, 4.5, formatCommaInt(total), "", 1, "C", false, 0, "")
	pdf.SetX(cx - innerR)
	pdf.SetFont("Helvetica", "", 6.5)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(innerR*2, 3.5, "TOTAL", "", 0, "C", false, 0, "")

	// Right-side legend
	legendX := x + 49
	legendItems := []struct {
		Label   string
		Val     int64
		Pct     float64
		R, G, B int
	}{
		{"4-Wheeler", r4Total, r4Ratio * 100, 21, 40, 80},
		{"Motorcycle", motoTotal, (1 - r4Ratio) * 100, 201, 162, 95},
	}

	for idx, item := range legendItems {
		ly := y + 25 + float64(idx)*17
		pdf.SetFillColor(item.R, item.G, item.B)
		pdf.Rect(legendX, ly+1.2, 3, 3, "F")

		pdf.SetXY(legendX+4.5, ly)
		pdf.SetFont("Helvetica", "B", 8.5)
		pdf.SetTextColor(30, 41, 59)
		pdf.CellFormat(30, 4.5, item.Label, "", 1, "L", false, 0, "")

		pdf.SetX(legendX + 4.5)
		pdf.SetFont("Helvetica", "", 8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(30, 4.5, fmt.Sprintf("%s (%.1f%%)", formatCommaInt(item.Val), item.Pct), "", 1, "L", false, 0, "")
	}
}

func drawPieSlice(pdf *fpdf.Fpdf, cx, cy, r, startDeg, endDeg float64, red, green, blue int) {
	span := endDeg - startDeg
	if span <= 0 {
		return
	}
	if span >= 359.9 {
		pdf.SetFillColor(red, green, blue)
		pdf.Circle(cx, cy, r, "F")
		return
	}

	steps := max(4, int(math.Ceil(span/3.0)))
	pts := make([]fpdf.PointType, 0, steps+2)
	pts = append(pts, fpdf.PointType{X: cx, Y: cy})
	for i := 0; i <= steps; i++ {
		angle := (startDeg + span*float64(i)/float64(steps)) * math.Pi / 180.0
		pts = append(pts, fpdf.PointType{
			X: cx + r*math.Cos(angle),
			Y: cy + r*math.Sin(angle),
		})
	}
	pdf.SetFillColor(red, green, blue)
	pdf.Polygon(pts, "F")
}

func drawPDFGateBarCard(pdf *fpdf.Fpdf, x, y, w, h float64, gates []gateAggregate) {
	pdf.SetFillColor(255, 255, 255)
	pdf.SetDrawColor(226, 213, 188)
	pdf.SetLineWidth(0.25)
	pdf.RoundedRect(x, y, w, h, 2.5, "1234", "FD")

	pdf.SetXY(x+4, y+3.5)
	pdf.SetFont("Helvetica", "B", 9.5)
	pdf.SetTextColor(21, 40, 80)
	pdf.CellFormat(w-32, 5, "Traffic In vs Out by Gate", "", 0, "L", false, 0, "")

	// Mini Legend top-right
	pdf.SetFillColor(21, 40, 80)
	pdf.Rect(x+w-25, y+5, 2.5, 2.5, "F")
	pdf.SetXY(x+w-22, y+3.8)
	pdf.SetFont("Helvetica", "B", 7)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(7, 4.5, "IN", "", 0, "L", false, 0, "")

	pdf.SetFillColor(201, 162, 95)
	pdf.Rect(x+w-14, y+5, 2.5, 2.5, "F")
	pdf.SetXY(x+w-11, y+3.8)
	pdf.CellFormat(9, 4.5, "OUT", "", 0, "L", false, 0, "")

	if len(gates) == 0 {
		pdf.SetXY(x+4, y+34)
		pdf.SetFont("Helvetica", "", 8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(w-8, 5, "No gate activity recorded", "", 0, "C", false, 0, "")
		return
	}

	display := gates
	if len(display) > 5 {
		display = display[:5]
	}

	maxVal := int64(1)
	for _, g := range display {
		if g.CountIn > maxVal {
			maxVal = g.CountIn
		}
		if g.CountOut > maxVal {
			maxVal = g.CountOut
		}
	}

	plotX := x + 11
	plotY := y + 14
	plotW := w - 15
	plotH := 42.0
	baseY := plotY + plotH

	// 3 horizontal gridlines
	pdf.SetDrawColor(235, 228, 215)
	pdf.SetFont("Helvetica", "", 6.5)
	pdf.SetTextColor(148, 163, 184)
	for _, ratio := range []float64{0, 0.5, 1.0} {
		gy := baseY - plotH*ratio
		pdf.Line(plotX, gy, plotX+plotW, gy)
		tickVal := int64(math.Round(float64(maxVal) * ratio))
		pdf.SetXY(x+1.5, gy-2)
		pdf.CellFormat(8.5, 4, formatCommaInt(tickVal), "", 0, "R", false, 0, "")
	}

	groupW := plotW / float64(len(display))
	barW := math.Min(7.5, (groupW-5.0)/2.0)

	for i, g := range display {
		cx := plotX + groupW*(float64(i)+0.5)
		inX := cx - barW - 0.6
		outX := cx + 0.6

		inH := (float64(g.CountIn) / float64(maxVal)) * plotH
		outH := (float64(g.CountOut) / float64(maxVal)) * plotH

		if g.CountIn > 0 {
			pdf.SetFillColor(21, 40, 80)
			pdf.Rect(inX, baseY-inH, barW, inH, "F")
			pdf.SetXY(inX-1.5, baseY-inH-4)
			pdf.SetFont("Helvetica", "B", 6.5)
			pdf.SetTextColor(21, 40, 80)
			pdf.CellFormat(barW+3, 3.5, formatCommaInt(g.CountIn), "", 0, "C", false, 0, "")
		}
		if g.CountOut > 0 {
			pdf.SetFillColor(201, 162, 95)
			pdf.Rect(outX, baseY-outH, barW, outH, "F")
			pdf.SetXY(outX-1.5, baseY-outH-4)
			pdf.SetFont("Helvetica", "B", 6.5)
			pdf.SetTextColor(156, 122, 31)
			pdf.CellFormat(barW+3, 3.5, formatCommaInt(g.CountOut), "", 0, "C", false, 0, "")
		}

		pdf.SetXY(plotX+groupW*float64(i), baseY+1.5)
		pdf.SetFont("Helvetica", "", 6.5)
		pdf.SetTextColor(71, 85, 105)
		pdf.CellFormat(groupW, 4, truncateText(g.GateLabel, 13), "", 0, "C", false, 0, "")
	}
}

func drawPDFSummaryTables(pdf *fpdf.Fpdf, sum reportSummary) {
	// Section: Breakdown by Gate
	pdf.SetFont("Helvetica", "B", 10)
	pdf.SetTextColor(21, 40, 80)
	pdf.CellFormat(182, 6, "Gate Breakdown Summary", "", 1, "L", false, 0, "")

	pdf.SetDrawColor(226, 213, 188)
	pdf.SetFillColor(21, 40, 80)
	pdf.SetTextColor(255, 255, 255)
	pdf.SetFont("Helvetica", "B", 8.5)
	pdf.CellFormat(98, 7, "  Gate / Camera", "1", 0, "L", true, 0, "")
	pdf.CellFormat(28, 7, "In", "1", 0, "R", true, 0, "")
	pdf.CellFormat(28, 7, "Out", "1", 0, "R", true, 0, "")
	pdf.CellFormat(28, 7, "Total", "1", 1, "R", true, 0, "")

	if len(sum.Gates) == 0 {
		pdf.SetFillColor(255, 255, 255)
		pdf.SetTextColor(100, 116, 139)
		pdf.SetFont("Helvetica", "", 8.5)
		pdf.CellFormat(182, 7, "  No gate activity recorded for this period.", "1", 1, "L", true, 0, "")
		return
	}

	for idx, g := range sum.Gates {
		if idx%2 == 1 {
			pdf.SetFillColor(250, 247, 241)
		} else {
			pdf.SetFillColor(255, 255, 255)
		}
		pdf.SetTextColor(30, 41, 59)
		pdf.SetFont("Helvetica", "", 8.5)
		pdf.CellFormat(98, 6.5, "  "+truncateText(g.GateLabel, 48), "1", 0, "L", true, 0, "")
		pdf.CellFormat(28, 6.5, formatCommaInt(g.CountIn)+"  ", "1", 0, "R", true, 0, "")
		pdf.CellFormat(28, 6.5, formatCommaInt(g.CountOut)+"  ", "1", 0, "R", true, 0, "")
		pdf.SetFont("Helvetica", "B", 8.5)
		pdf.CellFormat(28, 6.5, formatCommaInt(g.CountIn+g.CountOut)+"  ", "1", 1, "R", true, 0, "")
	}

	// Total row
	pdf.SetFillColor(251, 245, 228)
	pdf.SetTextColor(21, 40, 80)
	pdf.SetFont("Helvetica", "B", 8.5)
	pdf.CellFormat(98, 7, "  Total", "1", 0, "L", true, 0, "")
	pdf.CellFormat(28, 7, formatCommaInt(sum.TotalIn)+"  ", "1", 0, "R", true, 0, "")
	pdf.CellFormat(28, 7, formatCommaInt(sum.TotalOut)+"  ", "1", 0, "R", true, 0, "")
	pdf.CellFormat(28, 7, formatCommaInt(sum.TotalIn+sum.TotalOut)+"  ", "1", 1, "R", true, 0, "")
}

func drawPDFEventsLog(pdf *fpdf.Fpdf, input ExcelReportInput, loc *time.Location) {
	pdf.SetFont("Helvetica", "B", 11)
	pdf.SetTextColor(21, 40, 80)
	pdf.CellFormat(182, 7, "Crossing Events Log", "", 1, "L", false, 0, "")

	events := input.Events
	truncatedForPDF := false
	if len(events) > maxPDFLogRows {
		events = events[:maxPDFLogRows]
		truncatedForPDF = true
	}

	if truncatedForPDF {
		pdf.SetFont("Helvetica", "I", 8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(
			182,
			5,
			fmt.Sprintf("Showing latest %s events in PDF log (export Excel for full %s rows).", formatCommaInt(maxPDFLogRows), formatCommaInt(int64(len(input.Events)))),
			"",
			1,
			"L",
			false,
			0,
			"",
		)
	}
	pdf.Ln(1.5)

	colW := []float64{10, 32, 26, 40, 22, 16, 16, 20}
	headers := []string{"No", "Timestamp", "Site", "Gate / Camera", "Vehicle", "Dir", "Track", "Conf."}
	aligns := []string{"R", "L", "L", "L", "L", "C", "R", "R"}

	drawHeader := func() {
		pdf.SetDrawColor(226, 213, 188)
		pdf.SetFillColor(21, 40, 80)
		pdf.SetTextColor(255, 255, 255)
		pdf.SetFont("Helvetica", "B", 8)
		for i, h := range headers {
			pdf.CellFormat(colW[i], 6.8, h, "1", 0, aligns[i], true, 0, "")
		}
		pdf.Ln(-1)
	}

	drawHeader()

	if len(events) == 0 {
		pdf.SetFillColor(255, 255, 255)
		pdf.SetTextColor(100, 116, 139)
		pdf.SetFont("Helvetica", "", 8.5)
		pdf.CellFormat(182, 8, "  No crossing events match the selected filters.", "1", 1, "L", true, 0, "")
		return
	}

	for idx, ev := range events {
		if pdf.GetY()+6.5 > 278 {
			pdf.AddPage()
			drawHeader()
		}

		if idx%2 == 1 {
			pdf.SetFillColor(250, 247, 241)
		} else {
			pdf.SetFillColor(255, 255, 255)
		}

		siteName := ev.SiteCode
		if name, ok := input.SiteNames[ev.SiteCode]; ok && strings.TrimSpace(name) != "" {
			siteName = name
		}
		camName := ev.CameraCode
		if name, ok := input.CameraNames[ev.CameraCode]; ok && strings.TrimSpace(name) != "" {
			camName = name
		}

		vals := []string{
			fmt.Sprintf("%d", idx+1),
			ev.CrossedAt.In(loc).Format("2006-01-02 15:04:05"),
			truncateText(siteName, 16),
			truncateText(camName, 24),
			formatVehicleLabel(ev.VehicleType),
			strings.ToUpper(ev.Direction),
			fmt.Sprintf("#%d", ev.TrackID),
			fmt.Sprintf("%.1f%%", ev.Confidence*100),
		}

		pdf.SetDrawColor(226, 213, 188)
		for i, val := range vals {
			if i == 5 {
				pdf.SetFont("Helvetica", "B", 7.8)
				if ev.Direction == "in" {
					pdf.SetTextColor(15, 157, 117)
				} else {
					pdf.SetTextColor(182, 143, 76)
				}
			} else {
				pdf.SetFont("Helvetica", "", 7.8)
				pdf.SetTextColor(30, 41, 59)
			}
			pdf.CellFormat(colW[i], 6, val, "1", 0, aligns[i], true, 0, "")
		}
		pdf.Ln(-1)
	}
}

func truncateText(s string, maxLen int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= maxLen {
		return string(r)
	}
	if maxLen <= 3 {
		return string(r[:maxLen])
	}
	return string(r[:maxLen-3]) + "..."
}

func formatCommaInt(n int64) string {
	neg := n < 0
	if neg {
		n = -n
	}
	s := fmt.Sprintf("%d", n)
	if len(s) <= 3 {
		if neg {
			return "-" + s
		}
		return s
	}
	var out []byte
	rem := len(s) % 3
	if rem > 0 {
		out = append(out, s[:rem]...)
	}
	for i := rem; i < len(s); i += 3 {
		if len(out) > 0 {
			out = append(out, ',')
		}
		out = append(out, s[i:i+3]...)
	}
	if neg {
		return "-" + string(out)
	}
	return string(out)
}
