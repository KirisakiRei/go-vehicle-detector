package model

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type Site struct {
	ID        uuid.UUID      `gorm:"type:uuid;primaryKey"`
	Code      string         `gorm:"type:varchar(64);uniqueIndex:uq_sites_code_active,where:deleted_at IS NULL;not null"`
	Name      string         `gorm:"type:varchar(120);not null"`
	Location  string         `gorm:"type:varchar(255);not null;default:''"`
	CreatedAt time.Time      `gorm:"not null"`
	UpdatedAt time.Time      `gorm:"not null"`
	DeletedAt gorm.DeletedAt `gorm:"index"`
}

func (Site) TableName() string {
	return "sites"
}
