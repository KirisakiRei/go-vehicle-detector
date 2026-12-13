package model

import (
	"time"

	"github.com/google/uuid"
)

type CrossingEvent struct {
	ID           uuid.UUID `gorm:"type:uuid;primaryKey"`
	SiteID       uuid.UUID `gorm:"type:uuid;index;not null"`
	SiteCode     string    `gorm:"type:varchar(64);not null"`
	CameraID     uuid.UUID `gorm:"type:uuid;index;not null"`
	CameraCode   string    `gorm:"type:varchar(64);not null"`
	GateType     string    `gorm:"type:varchar(32);not null"`
	VehicleType  string    `gorm:"type:varchar(32);not null"`
	Direction    string    `gorm:"type:varchar(16);not null"`
	TrackID      int       `gorm:"not null"`
	Confidence   float64   `gorm:"not null"`
	CrossedAt    time.Time `gorm:"index;not null"`
	SnapshotPath *string   `gorm:"type:text"`
	LaneCode     *string   `gorm:"type:varchar(64)"`
	LaneLabel    *string   `gorm:"type:varchar(120)"`
	CreatedAt    time.Time `gorm:"not null"`
}

func (CrossingEvent) TableName() string {
	return "crossing_events"
}
