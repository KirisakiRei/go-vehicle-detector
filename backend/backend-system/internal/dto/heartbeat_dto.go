package dto

import "time"

// WorkerHeartbeatRequest matches root AGENTS.md Section 4.D.
type WorkerHeartbeatRequest struct {
	WorkerID   string                `json:"worker_id" binding:"required,min=1,max=120"`
	ReportedAt string                `json:"reported_at" binding:"required"`
	Cameras    []CameraHeartbeatItem `json:"cameras" binding:"required,min=1,dive"`
}

type CameraHeartbeatItem struct {
	CameraID       string  `json:"camera_id" binding:"required,min=1,max=64"`
	Status         string  `json:"status" binding:"required,oneof=online reconnecting offline degraded"`
	EffectiveFPS   float64 `json:"effective_fps" binding:"gte=0,lte=120"`
	ConfigVersion  int     `json:"config_version" binding:"min=1"`
	LastFrameAt    *string `json:"last_frame_at"`
	ReconnectCount int     `json:"reconnect_count" binding:"min=0"`
}

type CameraConfigSyncHint struct {
	CameraID      string `json:"camera_id"`
	ConfigVersion int    `json:"config_version"`
	NeedsReload   bool   `json:"needs_reload"`
}

type WorkerHeartbeatResponse struct {
	WorkerID   string                 `json:"worker_id"`
	AcceptedAt time.Time              `json:"accepted_at"`
	Cameras    []CameraConfigSyncHint `json:"cameras"`
}
