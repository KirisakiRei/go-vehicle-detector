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

type CountingZoneDTO struct {
	EntryLine     []NormalizedPointDTO `json:"entry_line" binding:"required,len=2"`
	ExitLine      []NormalizedPointDTO `json:"exit_line" binding:"required,len=2"`
	InDirection   string               `json:"in_direction" binding:"required,oneof=entry_to_exit exit_to_entry"`
	DirectionMode string               `json:"direction_mode,omitempty" binding:"omitempty,oneof=in out both"`
}

type CreateCameraRequest struct {
	CameraID            string               `json:"camera_id" binding:"required,min=2,max=64"`
	SiteID              string               `json:"site_id" binding:"required,min=2,max=64"`
	Name                string               `json:"name" binding:"required,min=2,max=120"`
	GateType            string               `json:"gate_type" binding:"required,oneof=four_wheeler motorcycle mixed"`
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
	SiteID   string `form:"site_id" binding:"omitempty,max=64"`
	GateType string `form:"gate_type" binding:"omitempty,oneof=four_wheeler motorcycle mixed"`
	Status   string `form:"status" binding:"omitempty,oneof=online reconnecting offline degraded"`
}

type CameraResponse struct {
	ID                  string               `json:"id"`
	CameraID            string               `json:"camera_id"`
	SiteID              string               `json:"site_id"`
	SiteUUID            string               `json:"site_uuid"`
	Name                string               `json:"name"`
	GateType            string               `json:"gate_type"`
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
	return model.CountingZone{
		EntryLine:     entry,
		ExitLine:      exit,
		InDirection:   zone.InDirection,
		DirectionMode: mode,
	}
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
	return CountingZoneDTO{
		EntryLine:     entry,
		ExitLine:      exit,
		InDirection:   zone.InDirection,
		DirectionMode: zone.EffectiveDirectionMode(),
	}
}
