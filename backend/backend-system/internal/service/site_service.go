package service

import (
	"context"
	"fmt"
	"log/slog"
	"strings"

	"github.com/google/uuid"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/internal/repository"
	"go-detector/backend-system/pkg/apperror"
	"go-detector/backend-system/pkg/logx"
	"go-detector/backend-system/pkg/utils"
)

type SiteService interface {
	Create(ctx context.Context, req dto.CreateSiteRequest) (dto.SiteResponse, error)
	Get(ctx context.Context, identifier string) (dto.SiteResponse, error)
	List(ctx context.Context, query dto.PaginationQuery) ([]dto.SiteResponse, utils.PaginationMeta, error)
	Update(ctx context.Context, identifier string, req dto.UpdateSiteRequest) (dto.SiteResponse, error)
	Delete(ctx context.Context, identifier string) error
}

type siteService struct {
	repo   repository.SiteRepository
	logger *slog.Logger
}

func NewSiteService(repo repository.SiteRepository, logger *slog.Logger) SiteService {
	return &siteService{
		repo:   repo,
		logger: logger,
	}
}

func (s *siteService) Create(ctx context.Context, req dto.CreateSiteRequest) (dto.SiteResponse, error) {
	code := strings.TrimSpace(req.Code)
	name := strings.TrimSpace(req.Name)
	if code == "" || name == "" {
		return dto.SiteResponse{}, apperror.NewBadRequest("code and name are required", nil)
	}

	site := &model.Site{
		ID:       uuid.New(),
		Code:     code,
		Name:     name,
		Location: strings.TrimSpace(req.Location),
	}

	if err := s.repo.Create(ctx, site); err != nil {
		return dto.SiteResponse{}, err
	}

	logx.FromContext(ctx, s.logger).Info("site created", "site_id", site.Code)
	return toSiteResponse(site), nil
}

func (s *siteService) Get(ctx context.Context, identifier string) (dto.SiteResponse, error) {
	site, err := s.repo.FindByIdentifier(ctx, strings.TrimSpace(identifier))
	if err != nil {
		return dto.SiteResponse{}, err
	}
	return toSiteResponse(site), nil
}

func (s *siteService) List(
	ctx context.Context,
	query dto.PaginationQuery,
) ([]dto.SiteResponse, utils.PaginationMeta, error) {
	page, perPage, offset := utils.NormalizePagination(query.Page, query.PerPage)

	sites, total, err := s.repo.List(ctx, repository.SiteListFilter{
		Search: query.Search,
		SortBy: query.SortBy,
		Order:  query.Order,
		Offset: offset,
		Limit:  perPage,
	})
	if err != nil {
		return nil, utils.PaginationMeta{}, err
	}

	items := make([]dto.SiteResponse, len(sites))
	for i := range sites {
		items[i] = toSiteResponse(&sites[i])
	}

	return items, utils.BuildPaginationMeta(page, perPage, total), nil
}

func (s *siteService) Update(
	ctx context.Context,
	identifier string,
	req dto.UpdateSiteRequest,
) (dto.SiteResponse, error) {
	site, err := s.repo.FindByIdentifier(ctx, strings.TrimSpace(identifier))
	if err != nil {
		return dto.SiteResponse{}, err
	}

	if req.Name != nil {
		trimmed := strings.TrimSpace(*req.Name)
		if trimmed == "" {
			return dto.SiteResponse{}, apperror.NewBadRequest("name cannot be empty", nil)
		}
		site.Name = trimmed
	}
	if req.Location != nil {
		site.Location = strings.TrimSpace(*req.Location)
	}

	if err := s.repo.Update(ctx, site); err != nil {
		return dto.SiteResponse{}, err
	}

	logx.FromContext(ctx, s.logger).Info("site updated", "site_id", site.Code)
	return toSiteResponse(site), nil
}

func (s *siteService) Delete(ctx context.Context, identifier string) error {
	site, err := s.repo.FindByIdentifier(ctx, strings.TrimSpace(identifier))
	if err != nil {
		return err
	}
	assignedCount, err := s.repo.CountCameras(ctx, site.ID)
	if err != nil {
		return err
	}
	if assignedCount > 0 {
		return apperror.NewConflict(
			fmt.Sprintf("cannot delete site while %d camera(s) are assigned to it; remove or reassign cameras first", assignedCount),
			map[string]any{"assigned_cameras": assignedCount},
		)
	}
	if err := s.repo.Delete(ctx, site.ID); err != nil {
		return err
	}
	logx.FromContext(ctx, s.logger).Info("site deleted", "site_id", site.Code)
	return nil
}

func toSiteResponse(site *model.Site) dto.SiteResponse {
	return dto.SiteResponse{
		ID:        site.ID.String(),
		Code:      site.Code,
		Name:      site.Name,
		Location:  site.Location,
		CreatedAt: site.CreatedAt,
		UpdatedAt: site.UpdatedAt,
	}
}
