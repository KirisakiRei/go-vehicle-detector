package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/pkg/apperror"
)

type CameraListFilter struct {
	SiteID         *uuid.UUID
	GateType       string
	Status         string
	AssignedWorker string
	Search         string
	SortBy         string
	Order          string
	Offset         int
	Limit          int
}

type CameraHeartbeatUpdate struct {
	CameraCode     string
	Status         string
	EffectiveFPS   float64
	LastFrameAt    *time.Time
	ReconnectCount int
	HeartbeatAt    time.Time
}

type CameraRepository interface {
	Create(ctx context.Context, camera *model.Camera) error
	FindByIdentifier(ctx context.Context, identifier string) (*model.Camera, error)
	List(ctx context.Context, filter CameraListFilter) ([]model.Camera, int64, error)
	ListAllBySite(ctx context.Context, siteID *uuid.UUID, cameraID *uuid.UUID) ([]model.Camera, error)
	Update(ctx context.Context, camera *model.Camera) error
	Delete(ctx context.Context, id uuid.UUID) error
	ApplyHeartbeats(ctx context.Context, updates []CameraHeartbeatUpdate) (map[string]int, error)
}

type gormCameraRepository struct {
	db *gorm.DB
}

func NewCameraRepository(db *gorm.DB) CameraRepository {
	return &gormCameraRepository{db: db}
}

var allowedCameraSortColumns = map[string]string{
	"created_at":  "created_at",
	"updated_at":  "updated_at",
	"name":        "name",
	"camera_code": "camera_code",
	"status":      "status",
}

func applyCameraAccessScope(ctx context.Context, query *gorm.DB) *gorm.DB {
	scope := model.AccessScopeFromContext(ctx)
	if len(scope.SiteCodes) > 0 {
		query = query.Where("site_id IN (SELECT id FROM sites WHERE code IN ? AND deleted_at IS NULL)", scope.SiteCodes)
	}
	if len(scope.GateTypes) > 0 {
		query = query.Where("gate_type IN ?", scope.GateTypes)
	}
	return query
}

func (r *gormCameraRepository) Create(ctx context.Context, camera *model.Camera) error {
	if scope := model.AccessScopeFromContext(ctx); !scope.HasGate(camera.GateType) {
		return apperror.NewForbidden("gate type is outside your assigned access scope")
	}
	err := r.db.WithContext(ctx).Create(camera).Error
	if err == nil {
		return nil
	}
	if isDuplicateKeyError(err) {
		return apperror.NewAlreadyExists("camera_id already exists")
	}
	return fmt.Errorf("create camera: %w", err)
}

func (r *gormCameraRepository) FindByIdentifier(ctx context.Context, identifier string) (*model.Camera, error) {
	var camera model.Camera
	query := applyCameraAccessScope(ctx, r.db.WithContext(ctx).Preload("Site"))

	if parsedID, err := uuid.Parse(identifier); err == nil {
		query = query.Where("id = ?", parsedID)
	} else {
		query = query.Where("camera_code = ?", identifier)
	}

	err := query.First(&camera).Error
	if err == nil {
		return &camera, nil
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, apperror.NewNotFound("camera not found")
	}
	return nil, fmt.Errorf("find camera: %w", err)
}

func (r *gormCameraRepository) List(ctx context.Context, filter CameraListFilter) ([]model.Camera, int64, error) {
	base := applyCameraAccessScope(ctx, r.db.WithContext(ctx).Model(&model.Camera{}))

	if filter.SiteID != nil {
		base = base.Where("site_id = ?", *filter.SiteID)
	}
	if filter.GateType != "" {
		base = base.Where("gate_type = ?", filter.GateType)
	}
	if filter.Status != "" {
		base = base.Where("status = ?", filter.Status)
	}
	if worker := strings.TrimSpace(filter.AssignedWorker); worker != "" {
		base = base.Where("assigned_worker = ?", worker)
	}
	if search := strings.TrimSpace(filter.Search); search != "" {
		pattern := "%" + search + "%"
		base = base.Where("name ILIKE ? OR camera_code ILIKE ?", pattern, pattern)
	}

	var total int64
	if err := base.Count(&total).Error; err != nil {
		return nil, 0, fmt.Errorf("count cameras: %w", err)
	}

	orderClause := safeOrderClause(filter.SortBy, filter.Order, allowedCameraSortColumns, "created_at")
	var cameras []model.Camera
	err := base.Preload("Site").
		Order(orderClause).
		Offset(filter.Offset).
		Limit(filter.Limit).
		Find(&cameras).Error
	if err != nil {
		return nil, 0, fmt.Errorf("list cameras: %w", err)
	}

	return cameras, total, nil
}

func (r *gormCameraRepository) ListAllBySite(
	ctx context.Context,
	siteID *uuid.UUID,
	cameraID *uuid.UUID,
) ([]model.Camera, error) {
	query := applyCameraAccessScope(ctx, r.db.WithContext(ctx).Preload("Site"))
	if siteID != nil {
		query = query.Where("site_id = ?", *siteID)
	}
	if cameraID != nil {
		query = query.Where("id = ?", *cameraID)
	}

	var cameras []model.Camera
	if err := query.Order("camera_code ASC").Find(&cameras).Error; err != nil {
		return nil, fmt.Errorf("list cameras for dashboard: %w", err)
	}
	return cameras, nil
}

func (r *gormCameraRepository) Update(ctx context.Context, camera *model.Camera) error {
	err := r.db.WithContext(ctx).Save(camera).Error
	if err == nil {
		return nil
	}
	if isDuplicateKeyError(err) {
		return apperror.NewAlreadyExists("camera_id already exists")
	}
	return fmt.Errorf("update camera: %w", err)
}

func (r *gormCameraRepository) Delete(ctx context.Context, id uuid.UUID) error {
	result := r.db.WithContext(ctx).Delete(&model.Camera{}, "id = ?", id)
	if result.Error != nil {
		return fmt.Errorf("delete camera: %w", result.Error)
	}
	if result.RowsAffected == 0 {
		return apperror.NewNotFound("camera not found")
	}
	return nil
}

func (r *gormCameraRepository) ApplyHeartbeats(
	ctx context.Context,
	updates []CameraHeartbeatUpdate,
) (map[string]int, error) {
	versions := make(map[string]int, len(updates))

	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		codes := make([]string, 0, len(updates))
		for _, upd := range updates {
			codes = append(codes, upd.CameraCode)
		}

		var existing []model.Camera
		if err := tx.Where("camera_code IN ?", codes).Find(&existing).Error; err != nil {
			return fmt.Errorf("fetch cameras for heartbeat: %w", err)
		}

		byCode := make(map[string]model.Camera, len(existing))
		for _, cam := range existing {
			byCode[cam.CameraCode] = cam
		}

		for _, upd := range updates {
			cam, ok := byCode[upd.CameraCode]
			if !ok {
				return apperror.NewNotFound("camera not found: " + upd.CameraCode)
			}

			fields := map[string]any{
				"status":            upd.Status,
				"effective_fps":     upd.EffectiveFPS,
				"last_frame_at":     upd.LastFrameAt,
				"reconnect_count":   upd.ReconnectCount,
				"last_heartbeat_at": upd.HeartbeatAt,
				"updated_at":        upd.HeartbeatAt,
			}
			if err := tx.Model(&model.Camera{}).Where("id = ?", cam.ID).Updates(fields).Error; err != nil {
				return fmt.Errorf("update camera heartbeat %s: %w", upd.CameraCode, err)
			}
			versions[upd.CameraCode] = cam.ConfigVersion
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	return versions, nil
}
