package dto

import (
	"fmt"
	"time"

	"go-detector/backend-system/internal/model"
)

const minSegmentLengthSq = 1e-6

type NormalizedPointDTO struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type CountingBranchDTO struct {
	ID    string               `json:"id" binding:"required,min=1,max=64"`
	Label string               `json:"label" binding:"required,min=1,max=120"`
	Color string               `json:"color,omitempty" binding:"omitempty,max=32"`
	Line  []NormalizedPointDTO `json:"line" binding:"required,len=2"`
}

type CountingLaneDTO struct {
	ID        string               `json:"id" binding:"required,min=1,max=64"`
	Label     string               `json:"label" binding:"required,min=1,max=120"`
	Direction string               `json:"direction" binding:"required,oneof=in out"`
	Color     string               `json:"color,omitempty" binding:"omitempty,max=32"`
	EntryLine []NormalizedPointDTO `json:"entry_line" binding:"required,len=2"`
	ExitLine  []NormalizedPointDTO `json:"exit_line" binding:"required,len=2"`
}

type CountingZoneDTO struct {
	EntryLine        []NormalizedPointDTO `json:"entry_line" binding:"required,len=2"`
	ExitLine         []NormalizedPointDTO `json:"exit_line" binding:"required,len=2"`
	InDirection      string               `json:"in_direction" binding:"required,oneof=entry_to_exit exit_to_entry"`
	DirectionMode    string               `json:"direction_mode,omitempty" binding:"omitempty,oneof=in out both"`
	ShowLinesOverlay *bool                `json:"show_lines_overlay,omitempty"`
	Branches         []CountingBranchDTO  `json:"branches,omitempty"`
	Lanes            []CountingLaneDTO    `json:"lanes,omitempty"`
}

type CreateCameraRequest struct {
	CameraID            string               `json:"camera_id" binding:"required,min=2,max=64"`
	SiteID              string               `json:"site_id" binding:"required,min=2,max=64"`
	Name                string               `json:"name" binding:"required,min=2,max=120"`
	GateType            string               `json:"gate_type" binding:"required,oneof=four_wheeler motorcycle mixed"`
	AssignedWorker      string               `json:"assigned_worker" binding:"omitempty,max=64"`
	SourceRTSPURL       string               `json:"source_rtsp_url" binding:"omitempty,max=512"`
	RTSPURL             string               `json:"rtsp_url" binding:"omitempty,max=512"`
	WebRTCURL           string               `json:"webrtc_url" binding:"omitempty,max=512"`
	TargetFPS           *float64             `json:"target_fps" binding:"omitempty,gt=0,lte=60"`
	ConfidenceThreshold *float64             `json:"confidence_threshold" binding:"omitempty,gt=0,lt=1"`
	MinTrackFrames      *int                 `json:"min_track_frames" binding:"omitempty,min=1,max=60"`
	TrackBufferSeconds  *float64             `json:"track_buffer_seconds" binding:"omitempty,gte=1,lte=30"`
	CountTTLSeconds     *float64             `json:"count_ttl_seconds" binding:"omitempty,gte=5,lte=3600"`
	ROIPolygon          []NormalizedPointDTO `json:"roi_polygon"`
	CountingZone        CountingZoneDTO      `json:"counting_zone" binding:"required"`
}

type UpdateCameraConfigRequest struct {
	Name                *string              `json:"name" binding:"omitempty,min=2,max=120"`
	GateType            *string              `json:"gate_type" binding:"omitempty,oneof=four_wheeler motorcycle mixed"`
	AssignedWorker      *string              `json:"assigned_worker" binding:"omitempty,max=64"`
	SourceRTSPURL       *string              `json:"source_rtsp_url" binding:"omitempty,max=512"`
	RTSPURL             *string              `json:"rtsp_url" binding:"omitempty,max=512"`
	WebRTCURL           *string              `json:"webrtc_url" binding:"omitempty,max=512"`
	TargetFPS           *float64             `json:"target_fps" binding:"omitempty,gt=0,lte=60"`
	ConfidenceThreshold *float64             `json:"confidence_threshold" binding:"omitempty,gt=0,lt=1"`
	MinTrackFrames      *int                 `json:"min_track_frames" binding:"omitempty,min=1,max=60"`
	TrackBufferSeconds  *float64             `json:"track_buffer_seconds" binding:"omitempty,gte=1,lte=30"`
	CountTTLSeconds     *float64             `json:"count_ttl_seconds" binding:"omitempty,gte=5,lte=3600"`
	ROIPolygon          []NormalizedPointDTO `json:"roi_polygon"`
	CountingZone        *CountingZoneDTO     `json:"counting_zone"`
}

type ListCamerasQuery struct {
	PaginationQuery
	SiteID         string `form:"site_id" binding:"omitempty,max=64"`
	GateType       string `form:"gate_type" binding:"omitempty,oneof=four_wheeler motorcycle mixed"`
	Status         string `form:"status" binding:"omitempty,oneof=online reconnecting offline degraded"`
	AssignedWorker string `form:"assigned_worker" binding:"omitempty,max=64"`
}

type CameraResponse struct {
	ID                  string               `json:"id"`
	CameraID            string               `json:"camera_id"`
	SiteID              string               `json:"site_id"`
	SiteUUID            string               `json:"site_uuid"`
	Name                string               `json:"name"`
	GateType            string               `json:"gate_type"`
	AssignedWorker      string               `json:"assigned_worker"`
	SourceRTSPURL       string               `json:"source_rtsp_url"`
	RTSPURL             string               `json:"rtsp_url"`
	WebRTCURL           string               `json:"webrtc_url"`
	ConfigVersion       int                  `json:"config_version"`
	TargetFPS           float64              `json:"target_fps"`
	ConfidenceThreshold float64              `json:"confidence_threshold"`
	MinTrackFrames      int                  `json:"min_track_frames"`
	TrackBufferSeconds  float64              `json:"track_buffer_seconds"`
	CountTTLSeconds     float64              `json:"count_ttl_seconds"`
	ROIPolygon          []NormalizedPointDTO `json:"roi_polygon"`
	CountingZone        CountingZoneDTO      `json:"counting_zone"`
	Status              string               `json:"status"`
	EffectiveFPS        float64              `json:"effective_fps"`
	LastFrameAt         *time.Time           `json:"last_frame_at"`
	ReconnectCount      int                  `json:"reconnect_count"`
	LastHeartbeatAt     *time.Time           `json:"last_heartbeat_at"`
	CreatedAt           time.Time            `json:"created_at"`
	UpdatedAt           time.Time            `json:"updated_at"`
}

// CameraDetectionConfigResponse matches the shared contract in root AGENTS.md Section 4.C.
type CameraDetectionConfigResponse struct {
	CameraID            string               `json:"camera_id"`
	SiteID              string               `json:"site_id"`
	ConfigVersion       int                  `json:"config_version"`
	GateType            string               `json:"gate_type"`
	AssignedWorker      string               `json:"assigned_worker"`
	RTSPURL             string               `json:"rtsp_url"`
	TargetFPS           float64              `json:"target_fps"`
	ConfidenceThreshold float64              `json:"confidence_threshold"`
	MinTrackFrames      int                  `json:"min_track_frames"`
	TrackBufferSeconds  float64              `json:"track_buffer_seconds"`
	CountTTLSeconds     float64              `json:"count_ttl_seconds"`
	ROIPolygon          []NormalizedPointDTO `json:"roi_polygon"`
	CountingZone        CountingZoneDTO      `json:"counting_zone"`
}

func ValidateROIPolygon(points []NormalizedPointDTO) error {
	if len(points) == 1 || len(points) == 2 {
		return fmt.Errorf("roi_polygon must be empty or contain at least 3 points")
	}
	for i, pt := range points {
		if err := validateNormalizedPoint(pt); err != nil {
			return fmt.Errorf("roi_polygon[%d]: %w", i, err)
		}
	}
	return nil
}

func ValidateCountingZone(zone CountingZoneDTO) error {
	if err := validateVirtualLine("entry_line", zone.EntryLine); err != nil {
		return err
	}
	if err := validateVirtualLine("exit_line", zone.ExitLine); err != nil {
		return err
	}
	if zone.InDirection != "entry_to_exit" && zone.InDirection != "exit_to_entry" {
		return fmt.Errorf("in_direction must be entry_to_exit or exit_to_entry")
	}
	if zone.DirectionMode != "" && zone.DirectionMode != "in" && zone.DirectionMode != "out" && zone.DirectionMode != "both" {
		return fmt.Errorf("direction_mode must be in, out, or both")
	}
	seenBranches := make(map[string]struct{}, len(zone.Branches))
	for i, branch := range zone.Branches {
		if branch.ID == "" {
			return fmt.Errorf("branches[%d].id is required", i)
		}
		if _, dup := seenBranches[branch.ID]; dup {
			return fmt.Errorf("duplicate branch id: %s", branch.ID)
		}
		seenBranches[branch.ID] = struct{}{}
		if err := validateVirtualLine(fmt.Sprintf("branches[%d].line", i), branch.Line); err != nil {
			return err
		}
	}
	if len(zone.Lanes) > 6 {
		return fmt.Errorf("maximum 6 counting lanes allowed")
	}
	seenLanes := make(map[string]struct{}, len(zone.Lanes))
	for i, lane := range zone.Lanes {
		if lane.ID == "" {
			return fmt.Errorf("lanes[%d].id is required", i)
		}
		if lane.Label == "" {
			return fmt.Errorf("lanes[%d].label is required", i)
		}
		if _, dup := seenLanes[lane.ID]; dup {
			return fmt.Errorf("duplicate lane id: %s", lane.ID)
		}
		seenLanes[lane.ID] = struct{}{}
		if lane.Direction != "in" && lane.Direction != "out" {
			return fmt.Errorf("lanes[%d].direction must be in or out", i)
		}
		if err := validateVirtualLine(fmt.Sprintf("lanes[%d].entry_line", i), lane.EntryLine); err != nil {
			return err
		}
		if err := validateVirtualLine(fmt.Sprintf("lanes[%d].exit_line", i), lane.ExitLine); err != nil {
			return err
		}
	}
	return nil
}

func validateVirtualLine(field string, pts []NormalizedPointDTO) error {
	if len(pts) != 2 {
		return fmt.Errorf("%s must contain exactly 2 points", field)
	}
	for i, pt := range pts {
		if err := validateNormalizedPoint(pt); err != nil {
			return fmt.Errorf("%s[%d]: %w", field, i, err)
		}
	}
	dx := pts[1].X - pts[0].X
	dy := pts[1].Y - pts[0].Y
	if (dx*dx + dy*dy) < minSegmentLengthSq {
		return fmt.Errorf("%s endpoints must not coincide", field)
	}
	return nil
}

func validateNormalizedPoint(pt NormalizedPointDTO) error {
	if pt.X < 0.0 || pt.X > 1.0 || pt.Y < 0.0 || pt.Y > 1.0 {
		return fmt.Errorf("coordinates must be within [0.0, 1.0]")
	}
	return nil
}

func ToModelPolygon(points []NormalizedPointDTO) model.NormalizedPolygon {
	if len(points) == 0 {
		return model.NormalizedPolygon{}
	}
	out := make(model.NormalizedPolygon, len(points))
	for i, pt := range points {
		out[i] = model.NormalizedPoint{X: pt.X, Y: pt.Y}
	}
	return out
}

func FromModelPolygon(points model.NormalizedPolygon) []NormalizedPointDTO {
	out := make([]NormalizedPointDTO, len(points))
	for i, pt := range points {
		out[i] = NormalizedPointDTO{X: pt.X, Y: pt.Y}
	}
	return out
}

func ToModelCountingZone(zone CountingZoneDTO) model.CountingZone {
	entry := make([]model.NormalizedPoint, len(zone.EntryLine))
	for i, pt := range zone.EntryLine {
		entry[i] = model.NormalizedPoint{X: pt.X, Y: pt.Y}
	}
	exit := make([]model.NormalizedPoint, len(zone.ExitLine))
	for i, pt := range zone.ExitLine {
		exit[i] = model.NormalizedPoint{X: pt.X, Y: pt.Y}
	}
	mode := zone.DirectionMode
	if mode == "" {
		mode = "both"
	}
	showOverlay := true
	if zone.ShowLinesOverlay != nil {
		showOverlay = *zone.ShowLinesOverlay
	}
	var branches []model.CountingBranch
	if len(zone.Branches) > 0 {
		branches = make([]model.CountingBranch, len(zone.Branches))
		for i, b := range zone.Branches {
			line := make([]model.NormalizedPoint, len(b.Line))
			for j, pt := range b.Line {
				line[j] = model.NormalizedPoint{X: pt.X, Y: pt.Y}
			}
			color := b.Color
			if color == "" {
				color = "#10b981"
			}
			branches[i] = model.CountingBranch{
				ID:    b.ID,
				Label: b.Label,
				Color: color,
				Line:  line,
			}
		}
	}
	var lanes []model.CountingLane
	if len(zone.Lanes) > 0 {
		lanes = make([]model.CountingLane, len(zone.Lanes))
		for i, l := range zone.Lanes {
			lEntry := make([]model.NormalizedPoint, len(l.EntryLine))
			for j, pt := range l.EntryLine {
				lEntry[j] = model.NormalizedPoint{X: pt.X, Y: pt.Y}
			}
			lExit := make([]model.NormalizedPoint, len(l.ExitLine))
			for j, pt := range l.ExitLine {
				lExit[j] = model.NormalizedPoint{X: pt.X, Y: pt.Y}
			}
			color := l.Color
			if color == "" {
				if l.Direction == "out" {
					color = "#f59e0b"
				} else {
					color = "#10b981"
				}
			}
			lanes[i] = model.CountingLane{
				ID:        l.ID,
				Label:     l.Label,
				Direction: l.Direction,
				Color:     color,
				EntryLine: lEntry,
				ExitLine:  lExit,
			}
		}
	}
	out := model.CountingZone{
		EntryLine:        entry,
		ExitLine:         exit,
		InDirection:      zone.InDirection,
		DirectionMode:    mode,
		ShowLinesOverlay: &showOverlay,
		Branches:         branches,
		Lanes:            lanes,
	}
	if len(lanes) > 0 {
		out.DirectionMode = out.EffectiveDirectionMode()
	}
	return out
}
func FromModelCountingZone(zone model.CountingZone) CountingZoneDTO {
	entry := make([]NormalizedPointDTO, len(zone.EntryLine))
	for i, pt := range zone.EntryLine {
		entry[i] = NormalizedPointDTO{X: pt.X, Y: pt.Y}
	}
	exit := make([]NormalizedPointDTO, len(zone.ExitLine))
	for i, pt := range zone.ExitLine {
		exit[i] = NormalizedPointDTO{X: pt.X, Y: pt.Y}
	}
	showOverlay := zone.EffectiveShowLinesOverlay()
	var branches []CountingBranchDTO
	if len(zone.Branches) > 0 {
		branches = make([]CountingBranchDTO, len(zone.Branches))
		for i, b := range zone.Branches {
			line := make([]NormalizedPointDTO, len(b.Line))
			for j, pt := range b.Line {
				line[j] = NormalizedPointDTO{X: pt.X, Y: pt.Y}
			}
			branches[i] = CountingBranchDTO{
				ID:    b.ID,
				Label: b.Label,
				Color: b.Color,
				Line:  line,
			}
		}
	}
	var lanes []CountingLaneDTO
	if len(zone.Lanes) > 0 {
		lanes = make([]CountingLaneDTO, len(zone.Lanes))
		for i, l := range zone.Lanes {
			lEntry := make([]NormalizedPointDTO, len(l.EntryLine))
			for j, pt := range l.EntryLine {
				lEntry[j] = NormalizedPointDTO{X: pt.X, Y: pt.Y}
			}
			lExit := make([]NormalizedPointDTO, len(l.ExitLine))
			for j, pt := range l.ExitLine {
				lExit[j] = NormalizedPointDTO{X: pt.X, Y: pt.Y}
			}
			lanes[i] = CountingLaneDTO{
				ID:        l.ID,
				Label:     l.Label,
				Direction: l.Direction,
				Color:     l.Color,
				EntryLine: lEntry,
				ExitLine:  lExit,
			}
		}
	}
	return CountingZoneDTO{
		EntryLine:        entry,
		ExitLine:         exit,
		InDirection:      zone.InDirection,
		DirectionMode:    zone.EffectiveDirectionMode(),
		ShowLinesOverlay: &showOverlay,
		Branches:         branches,
		Lanes:            lanes,
	}
}
