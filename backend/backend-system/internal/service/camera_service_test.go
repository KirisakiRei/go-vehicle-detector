package service

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/internal/repository"
	"go-detector/backend-system/pkg/apperror"
)

type mockSiteRepo struct {
	findFn func(ctx context.Context, identifier string) (*model.Site, error)
}

func (m *mockSiteRepo) Create(ctx context.Context, site *model.Site) error { return nil }
func (m *mockSiteRepo) FindByIdentifier(ctx context.Context, identifier string) (*model.Site, error) {
	return m.findFn(ctx, identifier)
}
func (m *mockSiteRepo) List(ctx context.Context, filter repository.SiteListFilter) ([]model.Site, int64, error) {
	return nil, 0, nil
}
func (m *mockSiteRepo) Update(ctx context.Context, site *model.Site) error            { return nil }
func (m *mockSiteRepo) CountCameras(ctx context.Context, id uuid.UUID) (int64, error) { return 0, nil }
func (m *mockSiteRepo) Delete(ctx context.Context, id uuid.UUID) error                { return nil }

type mockCameraRepo struct {
	createFn          func(ctx context.Context, camera *model.Camera) error
	findFn            func(ctx context.Context, identifier string) (*model.Camera, error)
	listFn            func(ctx context.Context, filter repository.CameraListFilter) ([]model.Camera, int64, error)
	listAllBySiteFn   func(ctx context.Context, siteID *uuid.UUID, cameraID *uuid.UUID) ([]model.Camera, error)
	updateFn          func(ctx context.Context, camera *model.Camera) error
	deleteFn          func(ctx context.Context, id uuid.UUID) error
	applyHeartbeatsFn func(ctx context.Context, updates []repository.CameraHeartbeatUpdate) (map[string]int, error)
}

func (m *mockCameraRepo) Create(ctx context.Context, camera *model.Camera) error {
	if m.createFn != nil {
		return m.createFn(ctx, camera)
	}
	return nil
}
func (m *mockCameraRepo) FindByIdentifier(ctx context.Context, identifier string) (*model.Camera, error) {
	return m.findFn(ctx, identifier)
}
func (m *mockCameraRepo) List(ctx context.Context, filter repository.CameraListFilter) ([]model.Camera, int64, error) {
	if m.listFn != nil {
		return m.listFn(ctx, filter)
	}
	return nil, 0, nil
}
func (m *mockCameraRepo) ListAllBySite(ctx context.Context, siteID *uuid.UUID, cameraID *uuid.UUID) ([]model.Camera, error) {
	if m.listAllBySiteFn != nil {
		return m.listAllBySiteFn(ctx, siteID, cameraID)
	}
	return nil, nil
}
func (m *mockCameraRepo) Update(ctx context.Context, camera *model.Camera) error {
	if m.updateFn != nil {
		return m.updateFn(ctx, camera)
	}
	return nil
}
func (m *mockCameraRepo) Delete(ctx context.Context, id uuid.UUID) error {
	if m.deleteFn != nil {
		return m.deleteFn(ctx, id)
	}
	return nil
}
func (m *mockCameraRepo) ApplyHeartbeats(ctx context.Context, updates []repository.CameraHeartbeatUpdate) (map[string]int, error) {
	return m.applyHeartbeatsFn(ctx, updates)
}

func discardLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func validCountingZone() dto.CountingZoneDTO {
	return dto.CountingZoneDTO{
		EntryLine:   []dto.NormalizedPointDTO{{X: 0.1, Y: 0.55}, {X: 0.9, Y: 0.55}},
		ExitLine:    []dto.NormalizedPointDTO{{X: 0.1, Y: 0.68}, {X: 0.9, Y: 0.68}},
		InDirection: "entry_to_exit",
	}
}

func TestCameraService_Create_ValidationAndSuccess(t *testing.T) {
	siteID := uuid.New()
	site := &model.Site{ID: siteID, Code: "site-mall-central", Name: "Mall Central"}

	tests := []struct {
		name    string
		req     dto.CreateCameraRequest
		wantErr error
	}{
		{
			name: "valid camera with normalized ROI and lines",
			req: dto.CreateCameraRequest{
				CameraID:     "cam-gate-north-r4",
				SiteID:       "site-mall-central",
				Name:         "North Gate R4",
				GateType:     "four_wheeler",
				ROIPolygon:   []dto.NormalizedPointDTO{{X: 0.1, Y: 0.2}, {X: 0.9, Y: 0.2}, {X: 0.9, Y: 0.9}},
				CountingZone: validCountingZone(),
			},
			wantErr: nil,
		},
		{
			name: "rejects out-of-range ROI coordinate",
			req: dto.CreateCameraRequest{
				CameraID:     "cam-bad-roi",
				SiteID:       "site-mall-central",
				Name:         "Bad ROI",
				GateType:     "four_wheeler",
				ROIPolygon:   []dto.NormalizedPointDTO{{X: 1.5, Y: 0.2}, {X: 0.9, Y: 0.2}, {X: 0.9, Y: 0.9}},
				CountingZone: validCountingZone(),
			},
			wantErr: apperror.ErrBadRequest,
		},
		{
			name: "rejects degenerate line with identical endpoints",
			req: dto.CreateCameraRequest{
				CameraID: "cam-bad-line",
				SiteID:   "site-mall-central",
				Name:     "Bad Line",
				GateType: "four_wheeler",
				CountingZone: dto.CountingZoneDTO{
					EntryLine:   []dto.NormalizedPointDTO{{X: 0.5, Y: 0.5}, {X: 0.5, Y: 0.5}},
					ExitLine:    []dto.NormalizedPointDTO{{X: 0.1, Y: 0.7}, {X: 0.9, Y: 0.7}},
					InDirection: "entry_to_exit",
				},
			},
			wantErr: apperror.ErrBadRequest,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			svc := NewCameraService(
				&mockCameraRepo{},
				&mockSiteRepo{findFn: func(ctx context.Context, identifier string) (*model.Site, error) {
					return site, nil
				}},
				discardLogger(),
			)

			res, err := svc.Create(context.Background(), tc.req)
			if tc.wantErr != nil {
				if !errors.Is(err, tc.wantErr) {
					t.Fatalf("expected error %v, got %v", tc.wantErr, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if res.ConfigVersion != 1 || res.CameraID != tc.req.CameraID || res.SiteID != site.Code {
				t.Fatalf("unexpected camera response: %+v", res)
			}
		})
	}
}

func TestCameraService_UpdateConfig_IncrementsConfigVersion(t *testing.T) {
	cam := &model.Camera{
		ID:            uuid.New(),
		CameraCode:    "cam-gate-north-r4",
		SiteID:        uuid.New(),
		Site:          model.Site{Code: "site-mall-central"},
		Name:          "North Gate",
		GateType:      "four_wheeler",
		ConfigVersion: 2,
		CountingZone:  dto.ToModelCountingZone(validCountingZone()),
	}

	svc := NewCameraService(
		&mockCameraRepo{
			findFn: func(ctx context.Context, identifier string) (*model.Camera, error) {
				return cam, nil
			},
		},
		&mockSiteRepo{},
		discardLogger(),
	)

	newFPS := 15.0
	res, err := svc.UpdateConfig(context.Background(), cam.CameraCode, dto.UpdateCameraConfigRequest{
		TargetFPS: &newFPS,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if res.ConfigVersion != 3 {
		t.Fatalf("expected config_version 3, got %d", res.ConfigVersion)
	}
	if res.TargetFPS != 15.0 {
		t.Fatalf("expected target_fps 15, got %v", res.TargetFPS)
	}
}

func TestCameraService_ApplyHeartbeat_ReturnsNeedsReloadHint(t *testing.T) {
	nowStr := time.Now().UTC().Format(time.RFC3339)

	svc := NewCameraService(
		&mockCameraRepo{
			applyHeartbeatsFn: func(ctx context.Context, updates []repository.CameraHeartbeatUpdate) (map[string]int, error) {
				return map[string]int{
					"cam-1": 4,
					"cam-2": 2,
				}, nil
			},
		},
		&mockSiteRepo{},
		discardLogger(),
	)

	res, err := svc.ApplyHeartbeat(context.Background(), dto.WorkerHeartbeatRequest{
		WorkerID:   "worker-01",
		ReportedAt: nowStr,
		Cameras: []dto.CameraHeartbeatItem{
			{CameraID: "cam-1", Status: "online", EffectiveFPS: 12.1, ConfigVersion: 3, LastFrameAt: &nowStr},
			{CameraID: "cam-2", Status: "online", EffectiveFPS: 12.0, ConfigVersion: 2, LastFrameAt: &nowStr},
		},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(res.Cameras) != 2 {
		t.Fatalf("expected 2 camera hints, got %d", len(res.Cameras))
	}
	if !res.Cameras[0].NeedsReload || res.Cameras[0].ConfigVersion != 4 {
		t.Fatalf("expected cam-1 to need reload to v4, got %+v", res.Cameras[0])
	}
	if res.Cameras[1].NeedsReload {
		t.Fatalf("expected cam-2 not to need reload, got %+v", res.Cameras[1])
	}
}
