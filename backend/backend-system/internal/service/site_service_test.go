package service

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"testing"

	"github.com/google/uuid"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/internal/repository"
	"go-detector/backend-system/pkg/apperror"
)

type stubSiteRepo struct {
	site         *model.Site
	cameraCount  int64
	deleteCalled bool
	updatedSite  *model.Site
}

func (r *stubSiteRepo) Create(_ context.Context, site *model.Site) error {
	r.site = site
	return nil
}

func (r *stubSiteRepo) FindByIdentifier(_ context.Context, _ string) (*model.Site, error) {
	if r.site == nil {
		return nil, apperror.NewNotFound("site not found")
	}
	return r.site, nil
}

func (r *stubSiteRepo) List(_ context.Context, _ repository.SiteListFilter) ([]model.Site, int64, error) {
	if r.site == nil {
		return nil, 0, nil
	}
	return []model.Site{*r.site}, 1, nil
}

func (r *stubSiteRepo) Update(_ context.Context, site *model.Site) error {
	r.updatedSite = site
	return nil
}

func (r *stubSiteRepo) CountCameras(_ context.Context, _ uuid.UUID) (int64, error) {
	return r.cameraCount, nil
}

func (r *stubSiteRepo) Delete(_ context.Context, _ uuid.UUID) error {
	r.deleteCalled = true
	return nil
}

func TestSiteServiceDeleteGuardsAssignedCameras(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	repo := &stubSiteRepo{
		site:        &model.Site{ID: uuid.New(), Code: "site-central", Name: "Mall Central"},
		cameraCount: 2,
	}
	svc := NewSiteService(repo, logger)

	err := svc.Delete(context.Background(), "site-central")
	if err == nil {
		t.Fatal("expected conflict error when cameras are assigned")
	}
	var appErr *apperror.AppError
	if !errors.As(err, &appErr) || appErr.Status != http.StatusConflict {
		t.Fatalf("expected 409 Conflict AppError, got: %v", err)
	}
	if repo.deleteCalled {
		t.Fatal("repo.Delete must not be called when site has assigned cameras")
	}
}

func TestSiteServiceDeleteAllowsEmptySiteAndUpdateWorks(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	repo := &stubSiteRepo{
		site:        &model.Site{ID: uuid.New(), Code: "site-east", Name: "East Wing", Location: "Medan"},
		cameraCount: 0,
	}
	svc := NewSiteService(repo, logger)

	newName := "East Wing Annex"
	newLoc := "Medan Baru"
	updated, err := svc.Update(context.Background(), "site-east", dto.UpdateSiteRequest{
		Name:     &newName,
		Location: &newLoc,
	})
	if err != nil {
		t.Fatalf("expected update to succeed, got: %v", err)
	}
	if updated.Name != newName || updated.Location != newLoc {
		t.Fatalf("unexpected updated response: %+v", updated)
	}

	if err := svc.Delete(context.Background(), "site-east"); err != nil {
		t.Fatalf("expected delete to succeed for empty site, got: %v", err)
	}
	if !repo.deleteCalled {
		t.Fatal("expected repo.Delete to be called")
	}
}
