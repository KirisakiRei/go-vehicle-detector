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

type CountingZone struct {
	EntryLine     []NormalizedPoint `json:"entry_line"`
	ExitLine      []NormalizedPoint `json:"exit_line"`
	InDirection   string            `json:"in_direction"`
	DirectionMode string            `json:"direction_mode,omitempty"`
}

// EffectiveDirectionMode normalizes legacy counting zones without an explicit direction_mode.
func (z CountingZone) EffectiveDirectionMode() string {
	switch z.DirectionMode {
	case "in", "out", "both":
		return z.DirectionMode
	default:
		return "both"
	}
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
