package model

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
)

type NormalizedPoint struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type NormalizedPolygon []NormalizedPoint

func (p NormalizedPolygon) Value() (driver.Value, error) {
	if p == nil {
		return "[]", nil
	}
	raw, err := json.Marshal(p)
	if err != nil {
		return nil, fmt.Errorf("marshal roi_polygon: %w", err)
	}
	return string(raw), nil
}

func (p *NormalizedPolygon) Scan(value any) error {
	if value == nil {
		*p = NormalizedPolygon{}
		return nil
	}
	raw, ok := toJSONBytes(value)
	if !ok {
		return fmt.Errorf("unsupported type for NormalizedPolygon: %T", value)
	}
	var out NormalizedPolygon
	if err := json.Unmarshal(raw, &out); err != nil {
		return fmt.Errorf("unmarshal roi_polygon: %w", err)
	}
	*p = out
	return nil
}

type CountingBranch struct {
	ID    string            `json:"id"`
	Label string            `json:"label"`
	Color string            `json:"color,omitempty"`
	Line  []NormalizedPoint `json:"line"`
}

type CountingLane struct {
	ID        string            `json:"id"`
	Label     string            `json:"label"`
	Direction string            `json:"direction"`
	Color     string            `json:"color,omitempty"`
	EntryLine []NormalizedPoint `json:"entry_line"`
	ExitLine  []NormalizedPoint `json:"exit_line"`
}

type CountingZone struct {
	EntryLine        []NormalizedPoint `json:"entry_line"`
	ExitLine         []NormalizedPoint `json:"exit_line"`
	InDirection      string            `json:"in_direction"`
	DirectionMode    string            `json:"direction_mode,omitempty"`
	ShowLinesOverlay *bool             `json:"show_lines_overlay,omitempty"`
	Branches         []CountingBranch  `json:"branches,omitempty"`
	Lanes            []CountingLane    `json:"lanes,omitempty"`
}

// EffectiveDirectionMode normalizes legacy counting zones without an explicit direction_mode.
func (z CountingZone) EffectiveDirectionMode() string {
	if len(z.Lanes) > 0 {
		hasIn, hasOut := false, false
		for _, lane := range z.Lanes {
			if lane.Direction == "in" {
				hasIn = true
			} else if lane.Direction == "out" {
				hasOut = true
			}
		}
		if hasIn && hasOut {
			return "both"
		}
		if hasOut {
			return "out"
		}
		if hasIn {
			return "in"
		}
	}
	switch z.DirectionMode {
	case "in", "out", "both":
		return z.DirectionMode
	default:
		return "both"
	}
}

// EffectiveShowLinesOverlay defaults to true for legacy zones without an explicit toggle value.
func (z CountingZone) EffectiveShowLinesOverlay() bool {
	if z.ShowLinesOverlay == nil {
		return true
	}
	return *z.ShowLinesOverlay
}

func (z CountingZone) Value() (driver.Value, error) {
	raw, err := json.Marshal(z)
	if err != nil {
		return nil, fmt.Errorf("marshal counting_zone: %w", err)
	}
	return string(raw), nil
}

func (z *CountingZone) Scan(value any) error {
	if value == nil {
		*z = CountingZone{}
		return nil
	}
	raw, ok := toJSONBytes(value)
	if !ok {
		return fmt.Errorf("unsupported type for CountingZone: %T", value)
	}
	var out CountingZone
	if err := json.Unmarshal(raw, &out); err != nil {
		return fmt.Errorf("unmarshal counting_zone: %w", err)
	}
	*z = out
	return nil
}

func toJSONBytes(value any) ([]byte, bool) {
	switch v := value.(type) {
	case []byte:
		return v, true
	case string:
		return []byte(v), true
	default:
		return nil, false
	}
}
