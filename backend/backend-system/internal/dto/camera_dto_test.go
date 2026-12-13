package dto

import "testing"

func TestValidateAndRoundTripCountingZoneLanes(t *testing.T) {
	zone := CountingZoneDTO{
		EntryLine:   []NormalizedPointDTO{{X: 0.1, Y: 0.4}, {X: 0.9, Y: 0.4}},
		ExitLine:    []NormalizedPointDTO{{X: 0.1, Y: 0.7}, {X: 0.9, Y: 0.7}},
		InDirection: "entry_to_exit",
		Lanes: []CountingLaneDTO{
			{
				ID:        "gate_in",
				Label:     "Gate IN",
				Direction: "in",
				EntryLine: []NormalizedPointDTO{{X: 0.1, Y: 0.4}, {X: 0.45, Y: 0.4}},
				ExitLine:  []NormalizedPointDTO{{X: 0.1, Y: 0.7}, {X: 0.45, Y: 0.7}},
			},
			{
				ID:        "gate_out",
				Label:     "Gate OUT",
				Direction: "out",
				EntryLine: []NormalizedPointDTO{{X: 0.55, Y: 0.7}, {X: 0.9, Y: 0.7}},
				ExitLine:  []NormalizedPointDTO{{X: 0.55, Y: 0.4}, {X: 0.9, Y: 0.4}},
			},
		},
	}

	if err := ValidateCountingZone(zone); err != nil {
		t.Fatalf("expected valid multi-lane zone, got error: %v", err)
	}

	modelZone := ToModelCountingZone(zone)
	if modelZone.DirectionMode != "both" {
		t.Fatalf("expected derived direction_mode 'both', got %q", modelZone.DirectionMode)
	}
	if len(modelZone.Lanes) != 2 || modelZone.Lanes[1].Color != "#f59e0b" {
		t.Fatalf("expected 2 lanes with default amber color for OUT lane, got %+v", modelZone.Lanes)
	}

	roundTrip := FromModelCountingZone(modelZone)
	if len(roundTrip.Lanes) != 2 || roundTrip.Lanes[0].ID != "gate_in" || roundTrip.Lanes[1].Direction != "out" {
		t.Fatalf("unexpected round-trip lanes: %+v", roundTrip.Lanes)
	}

	// Duplicate lane ID must be rejected.
	dupZone := zone
	dupZone.Lanes = []CountingLaneDTO{zone.Lanes[0], zone.Lanes[0]}
	if err := ValidateCountingZone(dupZone); err == nil {
		t.Fatalf("expected duplicate lane id error")
	}

	// Invalid direction must be rejected.
	badDir := zone
	badDir.Lanes = []CountingLaneDTO{
		{
			ID:        "bad",
			Label:     "Bad",
			Direction: "both",
			EntryLine: zone.Lanes[0].EntryLine,
			ExitLine:  zone.Lanes[0].ExitLine,
		},
	}
	if err := ValidateCountingZone(badDir); err == nil {
		t.Fatalf("expected invalid lane direction error")
	}
}
