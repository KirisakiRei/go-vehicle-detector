package model

import (
	"context"
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"
)

const (
	GateTypeFourWheeler = "four_wheeler"
	GateTypeMotorcycle  = "motorcycle"
	GateTypeMixed       = "mixed"

	PermDashboardView   = "dashboard:view"
	PermLiveMonitorView = "live_monitor:view"
	PermEventsView      = "events:view"
	PermEventsExport    = "events:export"
	PermCamerasView     = "cameras:view"
	PermCamerasCreate   = "cameras:create"
	PermCamerasEdit     = "cameras:edit"
	PermCamerasDelete   = "cameras:delete"
	PermSitesView       = "sites:view"
	PermSitesCreate     = "sites:create"
	PermSitesEdit       = "sites:edit"
	PermSitesDelete     = "sites:delete"
	PermSystemView      = "system:view"
	PermVideoLabView    = "video_lab:view"
	PermVideoLabCreate  = "video_lab:create"
	PermVideoLabDelete  = "video_lab:delete"
	PermUsersView       = "users:view"
	PermUsersCreate     = "users:create"
	PermUsersEdit       = "users:edit"
	PermUsersDelete     = "users:delete"
)

// AllPermissions is the authoritative permission catalog for RBAC validation & Super Admin seeding.
var AllPermissions = []string{
	PermDashboardView,
	PermLiveMonitorView,
	PermEventsView,
	PermEventsExport,
	PermCamerasView,
	PermCamerasCreate,
	PermCamerasEdit,
	PermCamerasDelete,
	PermSitesView,
	PermSitesCreate,
	PermSitesEdit,
	PermSitesDelete,
	PermSystemView,
	PermVideoLabView,
	PermVideoLabCreate,
	PermVideoLabDelete,
	PermUsersView,
	PermUsersCreate,
	PermUsersEdit,
	PermUsersDelete,
}

var validPermissionSet = func() map[string]struct{} {
	m := make(map[string]struct{}, len(AllPermissions))
	for _, p := range AllPermissions {
		m[p] = struct{}{}
	}
	return m
}()

func IsValidPermission(perm string) bool {
	_, ok := validPermissionSet[perm]
	return ok
}

// StringList stores a JSON array of strings in PostgreSQL JSONB columns.
type StringList []string

func (s StringList) Value() (driver.Value, error) {
	if s == nil {
		return "[]", nil
	}
	raw, err := json.Marshal([]string(s))
	if err != nil {
		return nil, fmt.Errorf("marshal string list: %w", err)
	}
	return string(raw), nil
}

func (s *StringList) Scan(value any) error {
	if value == nil {
		*s = StringList{}
		return nil
	}
	var bytes []byte
	switch v := value.(type) {
	case []byte:
		bytes = v
	case string:
		bytes = []byte(v)
	default:
		return fmt.Errorf("unsupported string list type %T", value)
	}
	var parsed []string
	if err := json.Unmarshal(bytes, &parsed); err != nil {
		return fmt.Errorf("unmarshal string list: %w", err)
	}
	if parsed == nil {
		parsed = []string{}
	}
	*s = StringList(parsed)
	return nil
}

type Role struct {
	ID          uuid.UUID  `gorm:"type:uuid;primaryKey"`
	Code        string     `gorm:"type:varchar(64);not null;uniqueIndex"`
	Name        string     `gorm:"type:varchar(120);not null"`
	Description string     `gorm:"type:text;not null;default:''"`
	IsSystem    bool       `gorm:"not null;default:false"`
	Permissions StringList `gorm:"type:jsonb;not null;default:'[]'"`
	CreatedAt   time.Time  `gorm:"not null"`
	UpdatedAt   time.Time  `gorm:"not null"`
}

func (Role) TableName() string { return "roles" }

type User struct {
	ID               uuid.UUID  `gorm:"type:uuid;primaryKey"`
	Username         string     `gorm:"type:varchar(64);not null;uniqueIndex"`
	FullName         string     `gorm:"type:varchar(120);not null"`
	PasswordHash     string     `gorm:"type:text;not null"`
	RoleID           uuid.UUID  `gorm:"type:uuid;not null;index"`
	Role             *Role      `gorm:"foreignKey:RoleID"`
	AllowedSiteIDs   StringList `gorm:"type:jsonb;not null;default:'[]'"`
	AllowedGateTypes StringList `gorm:"type:jsonb;not null;default:'[]'"`
	IsActive         bool       `gorm:"not null;default:true"`
	LastLoginAt      *time.Time
	CreatedAt        time.Time `gorm:"not null"`
	UpdatedAt        time.Time `gorm:"not null"`
}

func (User) TableName() string { return "users" }

type accessScopeKey struct{}

// AccessScope restricts repository queries to the authenticated user's assigned sites and gate types.
// Empty slices indicate unrestricted access across all sites or gate types.
type AccessScope struct {
	SiteCodes []string
	GateTypes []string
}

func (s AccessScope) IsUnrestricted() bool {
	return len(s.SiteCodes) == 0 && len(s.GateTypes) == 0
}

func (s AccessScope) HasSite(siteCode string) bool {
	return len(s.SiteCodes) == 0 || slices.Contains(s.SiteCodes, siteCode)
}

func (s AccessScope) HasGate(gateType string) bool {
	return len(s.GateTypes) == 0 || slices.Contains(s.GateTypes, gateType)
}

func WithAccessScope(ctx context.Context, scope AccessScope) context.Context {
	return context.WithValue(ctx, accessScopeKey{}, scope)
}

func AccessScopeFromContext(ctx context.Context) AccessScope {
	if ctx == nil {
		return AccessScope{}
	}
	if scope, ok := ctx.Value(accessScopeKey{}).(AccessScope); ok {
		return scope
	}
	return AccessScope{}
}
