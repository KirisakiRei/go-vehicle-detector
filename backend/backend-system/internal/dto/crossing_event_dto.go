package dto

import "time"

// CreateCrossingEventRequest matches root AGENTS.md Section 4.B.
type CreateCrossingEventRequest struct {
	EventID      string  `json:"event_id" binding:"required,uuid4"`
	SiteID       string  `json:"site_id" binding:"required,min=1,max=64"`
	CameraID     string  `json:"camera_id" binding:"required,min=1,max=64"`
	GateType     string  `json:"gate_type" binding:"required,oneof=four_wheeler motorcycle mixed"`
	VehicleType  string  `json:"vehicle_type" binding:"required,oneof=four_wheeler motorcycle"`
	Direction    string  `json:"direction" binding:"required,oneof=in out"`
	TrackID      int     `json:"track_id" binding:"min=0"`
	Confidence   float64 `json:"confidence" binding:"gte=0,lte=1"`
	CrossedAt    string  `json:"crossed_at" binding:"required"`
	SnapshotPath *string `json:"snapshot_path"`
	LaneCode     *string `json:"lane_code,omitempty" binding:"omitempty,max=64"`
	LaneLabel    *string `json:"lane_label,omitempty" binding:"omitempty,max=120"`
}
type CrossingEventResponse struct {
	EventID      string    `json:"event_id"`
	SiteID       string    `json:"site_id"`
	CameraID     string    `json:"camera_id"`
	GateType     string    `json:"gate_type"`
	VehicleType  string    `json:"vehicle_type"`
	Direction    string    `json:"direction"`
	TrackID      int       `json:"track_id"`
	Confidence   float64   `json:"confidence"`
	CrossedAt    time.Time `json:"crossed_at"`
	SnapshotPath *string   `json:"snapshot_path"`
	LaneCode     *string   `json:"lane_code,omitempty"`
	LaneLabel    *string   `json:"lane_label,omitempty"`
}

type ListCrossingEventsQuery struct {
	PaginationQuery
	SiteID      string `form:"site_id" binding:"omitempty,max=64"`
	CameraID    string `form:"camera_id" binding:"omitempty,max=64"`
	GateType    string `form:"gate_type" binding:"omitempty,oneof=four_wheeler motorcycle mixed"`
	VehicleType string `form:"vehicle_type" binding:"omitempty,oneof=four_wheeler motorcycle"`
	Direction   string `form:"direction" binding:"omitempty,oneof=in out"`
	From        string `form:"from" binding:"omitempty"`
	To          string `form:"to" binding:"omitempty"`
}

type ExportCrossingEventsQuery struct {
	SiteID      string `form:"site_id" binding:"omitempty,max=64"`
	CameraID    string `form:"camera_id" binding:"omitempty,max=64"`
	GateType    string `form:"gate_type" binding:"omitempty,oneof=four_wheeler motorcycle mixed"`
	VehicleType string `form:"vehicle_type" binding:"omitempty,oneof=four_wheeler motorcycle"`
	Direction   string `form:"direction" binding:"omitempty,oneof=in out"`
	From        string `form:"from" binding:"omitempty"`
	To          string `form:"to" binding:"omitempty"`
	Format      string `form:"format" binding:"omitempty,oneof=xlsx pdf"`
	TZOffsetMin *int   `form:"tz_offset_min" binding:"omitempty,gte=-840,lte=840"`
	TZName      string `form:"tz_name" binding:"omitempty,max=64"`
}

type DashboardFilterQuery struct {
	SiteID   string `form:"site_id" binding:"omitempty,max=64"`
	CameraID string `form:"camera_id" binding:"omitempty,max=64"`
	From     string `form:"from" binding:"omitempty"`
	To       string `form:"to" binding:"omitempty"`
}

type VehicleDirectionCount struct {
	In  int64 `json:"in"`
	Out int64 `json:"out"`
}

type CameraTrafficBreakdown struct {
	CameraID      string  `json:"camera_id"`
	CameraName    string  `json:"camera_name"`
	SiteID        string  `json:"site_id"`
	GateType      string  `json:"gate_type"`
	DirectionMode string  `json:"direction_mode"`
	Status        string  `json:"status"`
	EffectiveFPS  float64 `json:"effective_fps"`
	CountIn       int64   `json:"count_in"`
	CountOut      int64   `json:"count_out"`
}

type CameraHealthSummary struct {
	Total        int64 `json:"total"`
	Online       int64 `json:"online"`
	Reconnecting int64 `json:"reconnecting"`
	Offline      int64 `json:"offline"`
	Degraded     int64 `json:"degraded"`
}

type DashboardSummaryResponse struct {
	TotalIn         int64                            `json:"total_in"`
	TotalOut        int64                            `json:"total_out"`
	NetInside       int64                            `json:"net_inside"`
	ByVehicleType   map[string]VehicleDirectionCount `json:"by_vehicle_type"`
	CameraHealth    CameraHealthSummary              `json:"camera_health"`
	CameraBreakdown []CameraTrafficBreakdown         `json:"camera_breakdown"`
}

type HourlyTrafficBucket struct {
	Hour     time.Time `json:"hour"`
	CountIn  int64     `json:"count_in"`
	CountOut int64     `json:"count_out"`
}
