package model

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type Camera struct {
	ID                  uuid.UUID         `gorm:"type:uuid;primaryKey"`
	CameraCode          string            `gorm:"type:varchar(64);uniqueIndex:uq_cameras_camera_code_active,where:deleted_at IS NULL;not null"`
	SiteID              uuid.UUID         `gorm:"type:uuid;index;not null"`
	Site                Site              `gorm:"foreignKey:SiteID"`
	Name                string            `gorm:"type:varchar(120);not null"`
	GateType            string            `gorm:"type:varchar(32);not null"`
	AssignedWorker      string            `gorm:"column:assigned_worker;type:varchar(64);index;not null;default:''"`
	SourceRTSPURL       string            `gorm:"column:source_rtsp_url;type:text;not null;default:''"`
	RTSPURL             string            `gorm:"column:rtsp_url;type:text;not null;default:''"`
	WebRTCURL           string            `gorm:"column:webrtc_url;type:text;not null;default:''"`
	ConfigVersion       int               `gorm:"not null;default:1"`
	TargetFPS           float64           `gorm:"not null;default:12"`
	ConfidenceThreshold float64           `gorm:"not null;default:0.35"`
	MinTrackFrames      int               `gorm:"not null;default:4"`
	TrackBufferSeconds  float64           `gorm:"not null;default:6"`
	CountTTLSeconds     float64           `gorm:"not null;default:180"`
	ROIPolygon          NormalizedPolygon `gorm:"column:roi_polygon;type:jsonb;not null"`
	CountingZone        CountingZone      `gorm:"column:counting_zone;type:jsonb;not null"`
	Status              string            `gorm:"type:varchar(32);index;not null;default:'offline'"`
	EffectiveFPS        float64           `gorm:"not null;default:0"`
	LastFrameAt         *time.Time
	ReconnectCount      int `gorm:"not null;default:0"`
	LastHeartbeatAt     *time.Time
	CreatedAt           time.Time      `gorm:"not null"`
	UpdatedAt           time.Time      `gorm:"not null"`
	DeletedAt           gorm.DeletedAt `gorm:"index"`
}

func (Camera) TableName() string {
	return "cameras"
}
