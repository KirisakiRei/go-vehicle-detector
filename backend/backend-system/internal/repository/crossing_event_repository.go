package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/pkg/apperror"
)

type CrossingEventListFilter struct {
	SiteID      *uuid.UUID
	CameraID    *uuid.UUID
	GateType    string
	VehicleType string
	Direction   string
	From        *time.Time
	To          *time.Time
	SortBy      string
	Order       string
	Offset      int
	Limit       int
}

type DashboardAggregationFilter struct {
	SiteID   *uuid.UUID
	CameraID *uuid.UUID
	From     *time.Time
	To       *time.Time
}

type VehicleDirectionAggRow struct {
	VehicleType string
	Direction   string
	Total       int64
}

type CameraDirectionAggRow struct {
	CameraID  uuid.UUID
	Direction string
	Total     int64
}

type HourlyTrafficAggRow struct {
	Hour     time.Time
	CountIn  int64
	CountOut int64
}

type CrossingEventRepository interface {
	Create(ctx context.Context, event *model.CrossingEvent) error
	List(ctx context.Context, filter CrossingEventListFilter) ([]model.CrossingEvent, int64, error)
	AggregateByVehicleAndDirection(ctx context.Context, filter DashboardAggregationFilter) ([]VehicleDirectionAggRow, error)
	AggregateByCameraAndDirection(ctx context.Context, filter DashboardAggregationFilter) ([]CameraDirectionAggRow, error)
	AggregateHourly(ctx context.Context, filter DashboardAggregationFilter) ([]HourlyTrafficAggRow, error)
}

type gormCrossingEventRepository struct {
	db *gorm.DB
}

func NewCrossingEventRepository(db *gorm.DB) CrossingEventRepository {
	return &gormCrossingEventRepository{db: db}
}

var allowedEventSortColumns = map[string]string{
	"crossed_at":   "crossed_at",
	"created_at":   "created_at",
	"confidence":   "confidence",
	"vehicle_type": "vehicle_type",
	"direction":    "direction",
}

func (r *gormCrossingEventRepository) Create(ctx context.Context, event *model.CrossingEvent) error {
	err := r.db.WithContext(ctx).Create(event).Error
	if err == nil {
		return nil
	}
	if isDuplicateKeyError(err) {
		return apperror.NewAlreadyExists("crossing event already recorded")
	}
	return fmt.Errorf("create crossing event: %w", err)
}

func applyEventAccessScope(ctx context.Context, query *gorm.DB) *gorm.DB {
	scope := model.AccessScopeFromContext(ctx)
	if len(scope.SiteCodes) > 0 {
		query = query.Where("site_id IN (SELECT id FROM sites WHERE code IN ? AND deleted_at IS NULL)", scope.SiteCodes)
	}
	if len(scope.GateTypes) > 0 {
		query = query.Where("gate_type IN ?", scope.GateTypes)
	}
	return query
}

func (r *gormCrossingEventRepository) List(
	ctx context.Context,
	filter CrossingEventListFilter,
) ([]model.CrossingEvent, int64, error) {
	base := applyEventAccessScope(ctx, r.db.WithContext(ctx).Model(&model.CrossingEvent{}))

	if filter.SiteID != nil {
		base = base.Where("site_id = ?", *filter.SiteID)
	}
	if filter.CameraID != nil {
		base = base.Where("camera_id = ?", *filter.CameraID)
	}
	if filter.GateType != "" {
		base = base.Where("gate_type = ?", filter.GateType)
	}
	if filter.VehicleType != "" {
		base = base.Where("vehicle_type = ?", filter.VehicleType)
	}
	if filter.Direction != "" {
		base = base.Where("direction = ?", filter.Direction)
	}
	if filter.From != nil {
		base = base.Where("crossed_at >= ?", *filter.From)
	}
	if filter.To != nil {
		base = base.Where("crossed_at <= ?", *filter.To)
	}

	var total int64
	if err := base.Count(&total).Error; err != nil {
		return nil, 0, fmt.Errorf("count crossing events: %w", err)
	}

	orderClause := safeOrderClause(filter.SortBy, filter.Order, allowedEventSortColumns, "crossed_at")
	var events []model.CrossingEvent
	err := base.Order(orderClause).Offset(filter.Offset).Limit(filter.Limit).Find(&events).Error
	if err != nil {
		return nil, 0, fmt.Errorf("list crossing events: %w", err)
	}

	return events, total, nil
}

func (r *gormCrossingEventRepository) AggregateByVehicleAndDirection(
	ctx context.Context,
	filter DashboardAggregationFilter,
) ([]VehicleDirectionAggRow, error) {
	query := applyDashboardFilter(ctx, r.db.WithContext(ctx).Model(&model.CrossingEvent{}), filter)

	var rows []VehicleDirectionAggRow
	err := query.
		Select("vehicle_type, direction, COUNT(*) AS total").
		Group("vehicle_type, direction").
		Scan(&rows).Error
	if err != nil {
		return nil, fmt.Errorf("aggregate crossing events by vehicle type: %w", err)
	}
	return rows, nil
}

func (r *gormCrossingEventRepository) AggregateByCameraAndDirection(
	ctx context.Context,
	filter DashboardAggregationFilter,
) ([]CameraDirectionAggRow, error) {
	query := applyDashboardFilter(ctx, r.db.WithContext(ctx).Model(&model.CrossingEvent{}), filter)

	var rows []CameraDirectionAggRow
	err := query.
		Select("camera_id, direction, COUNT(*) AS total").
		Group("camera_id, direction").
		Scan(&rows).Error
	if err != nil {
		return nil, fmt.Errorf("aggregate crossing events by camera: %w", err)
	}
	return rows, nil
}

func (r *gormCrossingEventRepository) AggregateHourly(
	ctx context.Context,
	filter DashboardAggregationFilter,
) ([]HourlyTrafficAggRow, error) {
	query := applyDashboardFilter(ctx, r.db.WithContext(ctx).Model(&model.CrossingEvent{}), filter)

	var rows []HourlyTrafficAggRow
	err := query.
		Select(`
			DATE_TRUNC('hour', crossed_at) AS hour,
			COUNT(*) FILTER (WHERE direction = 'in') AS count_in,
			COUNT(*) FILTER (WHERE direction = 'out') AS count_out
		`).
		Group("DATE_TRUNC('hour', crossed_at)").
		Order("hour ASC").
		Scan(&rows).Error
	if err != nil {
		return nil, fmt.Errorf("aggregate hourly crossing events: %w", err)
	}
	return rows, nil
}

func applyDashboardFilter(ctx context.Context, query *gorm.DB, filter DashboardAggregationFilter) *gorm.DB {
	query = applyEventAccessScope(ctx, query)
	if filter.SiteID != nil {
		query = query.Where("site_id = ?", *filter.SiteID)
	}
	if filter.CameraID != nil {
		query = query.Where("camera_id = ?", *filter.CameraID)
	}
	if filter.From != nil {
		query = query.Where("crossed_at >= ?", *filter.From)
	}
	if filter.To != nil {
		query = query.Where("crossed_at <= ?", *filter.To)
	}
	return query
}
