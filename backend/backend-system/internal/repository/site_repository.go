package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/pkg/apperror"
)

type SiteListFilter struct {
	Search string
	SortBy string
	Order  string
	Offset int
	Limit  int
}

type SiteRepository interface {
	Create(ctx context.Context, site *model.Site) error
	FindByIdentifier(ctx context.Context, identifier string) (*model.Site, error)
	List(ctx context.Context, filter SiteListFilter) ([]model.Site, int64, error)
	Update(ctx context.Context, site *model.Site) error
	CountCameras(ctx context.Context, siteID uuid.UUID) (int64, error)
	Delete(ctx context.Context, id uuid.UUID) error
}

type gormSiteRepository struct {
	db *gorm.DB
}

func NewSiteRepository(db *gorm.DB) SiteRepository {
	return &gormSiteRepository{db: db}
}

var allowedSiteSortColumns = map[string]string{
	"created_at": "created_at",
	"updated_at": "updated_at",
	"name":       "name",
	"code":       "code",
}

func (r *gormSiteRepository) Create(ctx context.Context, site *model.Site) error {
	err := r.db.WithContext(ctx).Create(site).Error
	if err == nil {
		return nil
	}
	if isDuplicateKeyError(err) {
		return apperror.NewAlreadyExists("site code already exists")
	}
	return fmt.Errorf("create site: %w", err)
}

func (r *gormSiteRepository) FindByIdentifier(ctx context.Context, identifier string) (*model.Site, error) {
	var site model.Site
	query := r.db.WithContext(ctx)
	if scope := model.AccessScopeFromContext(ctx); len(scope.SiteCodes) > 0 {
		query = query.Where("code IN ?", scope.SiteCodes)
	}

	if parsedID, err := uuid.Parse(identifier); err == nil {
		query = query.Where("id = ?", parsedID)
	} else {
		query = query.Where("code = ?", identifier)
	}

	err := query.First(&site).Error
	if err == nil {
		return &site, nil
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, apperror.NewNotFound("site not found")
	}
	return nil, fmt.Errorf("find site: %w", err)
}

func (r *gormSiteRepository) List(ctx context.Context, filter SiteListFilter) ([]model.Site, int64, error) {
	base := r.db.WithContext(ctx).Model(&model.Site{})
	if scope := model.AccessScopeFromContext(ctx); len(scope.SiteCodes) > 0 {
		base = base.Where("code IN ?", scope.SiteCodes)
	}

	search := strings.TrimSpace(filter.Search)
	if search != "" {
		pattern := "%" + search + "%"
		base = base.Where("name ILIKE ? OR code ILIKE ? OR location ILIKE ?", pattern, pattern, pattern)
	}

	var total int64
	if err := base.Count(&total).Error; err != nil {
		return nil, 0, fmt.Errorf("count sites: %w", err)
	}

	orderClause := safeOrderClause(filter.SortBy, filter.Order, allowedSiteSortColumns, "created_at")
	var sites []model.Site
	err := base.Order(orderClause).Offset(filter.Offset).Limit(filter.Limit).Find(&sites).Error
	if err != nil {
		return nil, 0, fmt.Errorf("list sites: %w", err)
	}

	return sites, total, nil
}

func (r *gormSiteRepository) Update(ctx context.Context, site *model.Site) error {
	err := r.db.WithContext(ctx).Save(site).Error
	if err == nil {
		return nil
	}
	if isDuplicateKeyError(err) {
		return apperror.NewAlreadyExists("site code already exists")
	}
	return fmt.Errorf("update site: %w", err)
}

func (r *gormSiteRepository) CountCameras(ctx context.Context, siteID uuid.UUID) (int64, error) {
	var count int64
	if err := r.db.WithContext(ctx).Model(&model.Camera{}).Where("site_id = ?", siteID).Count(&count).Error; err != nil {
		return 0, fmt.Errorf("count cameras for site: %w", err)
	}
	return count, nil
}

func (r *gormSiteRepository) Delete(ctx context.Context, id uuid.UUID) error {
	result := r.db.WithContext(ctx).Delete(&model.Site{}, "id = ?", id)
	if result.Error != nil {
		return fmt.Errorf("delete site: %w", result.Error)
	}
	if result.RowsAffected == 0 {
		return apperror.NewNotFound("site not found")
	}
	return nil
}
