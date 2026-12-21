package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/internal/repository"
	"go-detector/backend-system/pkg/apperror"
)

type mockCrossingEventRepo struct {
	createFn     func(ctx context.Context, event *model.CrossingEvent) error
	listFn       func(ctx context.Context, filter repository.CrossingEventListFilter) ([]model.CrossingEvent, int64, error)
	aggVehicleFn func(ctx context.Context, filter repository.DashboardAggregationFilter) ([]repository.VehicleDirectionAggRow, error)
	aggCameraFn  func(ctx context.Context, filter repository.DashboardAggregationFilter) ([]repository.CameraDirectionAggRow, error)
	aggHourlyFn  func(ctx context.Context, filter repository.DashboardAggregationFilter) ([]repository.HourlyTrafficAggRow, error)
}

func (m *mockCrossingEventRepo) Create(ctx context.Context, event *model.CrossingEvent) error {
	if m.createFn != nil {
		return m.createFn(ctx, event)
	}
	return nil
}
func (m *mockCrossingEventRepo) List(ctx context.Context, filter repository.CrossingEventListFilter) ([]model.CrossingEvent, int64, error) {
	if m.listFn != nil {
		return m.listFn(ctx, filter)
	}
	return nil, 0, nil
}
func (m *mockCrossingEventRepo) AggregateByVehicleAndDirection(ctx context.Context, filter repository.DashboardAggregationFilter) ([]repository.VehicleDirectionAggRow, error) {
	return m.aggVehicleFn(ctx, filter)
}
func (m *mockCrossingEventRepo) AggregateByCameraAndDirection(ctx context.Context, filter repository.DashboardAggregationFilter) ([]repository.CameraDirectionAggRow, error) {
	return m.aggCameraFn(ctx, filter)
}
func (m *mockCrossingEventRepo) AggregateHourly(ctx context.Context, filter repository.DashboardAggregationFilter) ([]repository.HourlyTrafficAggRow, error) {
	return m.aggHourlyFn(ctx, filter)
}

func TestCrossingEventService_Record_Cases(t *testing.T) {
	siteID := uuid.New()
	camID := uuid.New()
	cam := &model.Camera{
		ID:         camID,
		CameraCode: "cam-gate-north-r4",
		SiteID:     siteID,
		Site:       model.Site{ID: siteID, Code: "site-mall-central"},
	}

	tests := []struct {
		name      string
		req       dto.CreateCrossingEventRequest
		createErr error
		wantErr   error
	}{
		{
			name: "records valid crossing event",
			req: dto.CreateCrossingEventRequest{
				EventID:     uuid.NewString(),
				SiteID:      "site-mall-central",
				CameraID:    "cam-gate-north-r4",
				GateType:    "four_wheeler",
				VehicleType: "four_wheeler",
				Direction:   "in",
				TrackID:     42,
				Confidence:  0.88,
				CrossedAt:   "2026-11-26T08:15:30.125Z",
			},
			wantErr: nil,
		},
		{
			name: "returns conflict on duplicate event_id",
			req: dto.CreateCrossingEventRequest{
				EventID:     uuid.NewString(),
				SiteID:      "site-mall-central",
				CameraID:    "cam-gate-north-r4",
				GateType:    "four_wheeler",
				VehicleType: "four_wheeler",
				Direction:   "in",
				TrackID:     42,
				Confidence:  0.88,
				CrossedAt:   "2026-11-26T08:15:30.125Z",
			},
			createErr: apperror.ErrAlreadyExists,
			wantErr:   apperror.ErrAlreadyExists,
		},
		{
			name: "rejects mismatched site_id",
			req: dto.CreateCrossingEventRequest{
				EventID:     uuid.NewString(),
				SiteID:      "site-other",
				CameraID:    "cam-gate-north-r4",
				GateType:    "four_wheeler",
				VehicleType: "four_wheeler",
				Direction:   "in",
				TrackID:     42,
				Confidence:  0.88,
				CrossedAt:   "2026-11-26T08:15:30.125Z",
			},
			wantErr: apperror.ErrBadRequest,
		},
		{
			name: "rejects invalid crossed_at timestamp",
			req: dto.CreateCrossingEventRequest{
				EventID:     uuid.NewString(),
				SiteID:      "site-mall-central",
				CameraID:    "cam-gate-north-r4",
				GateType:    "four_wheeler",
				VehicleType: "four_wheeler",
				Direction:   "in",
				TrackID:     42,
				Confidence:  0.88,
				CrossedAt:   "not-a-timestamp",
			},
			wantErr: apperror.ErrBadRequest,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			svc := NewCrossingEventService(
				&mockCrossingEventRepo{
					createFn: func(ctx context.Context, event *model.CrossingEvent) error {
						return tc.createErr
					},
				},
				&mockCameraRepo{
					findFn: func(ctx context.Context, identifier string) (*model.Camera, error) {
						return cam, nil
					},
				},
				&mockSiteRepo{},
				discardLogger(),
			)

			res, err := svc.Record(context.Background(), tc.req)
			if tc.wantErr != nil {
				if !errors.Is(err, tc.wantErr) {
					t.Fatalf("expected error %v, got %v", tc.wantErr, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if res.EventID != tc.req.EventID || res.CameraID != cam.CameraCode {
				t.Fatalf("unexpected response: %+v", res)
			}
		})
	}
}

func TestCrossingEventService_GetDashboardSummary_AggregatesTotalsAndHealth(t *testing.T) {
	cam1ID := uuid.New()
	cam2ID := uuid.New()

	svc := NewCrossingEventService(
		&mockCrossingEventRepo{
			aggVehicleFn: func(ctx context.Context, filter repository.DashboardAggregationFilter) ([]repository.VehicleDirectionAggRow, error) {
				return []repository.VehicleDirectionAggRow{
					{VehicleType: "four_wheeler", Direction: "in", Total: 25},
					{VehicleType: "four_wheeler", Direction: "out", Total: 10},
					{VehicleType: "motorcycle", Direction: "in", Total: 40},
				}, nil
			},
			aggCameraFn: func(ctx context.Context, filter repository.DashboardAggregationFilter) ([]repository.CameraDirectionAggRow, error) {
				return []repository.CameraDirectionAggRow{
					{CameraID: cam1ID, Direction: "in", Total: 25},
					{CameraID: cam1ID, Direction: "out", Total: 10},
					{CameraID: cam2ID, Direction: "in", Total: 40},
				}, nil
			},
		},
		&mockCameraRepo{
			listAllBySiteFn: func(ctx context.Context, siteID *uuid.UUID, cameraID *uuid.UUID) ([]model.Camera, error) {
				return []model.Camera{
					{ID: cam1ID, CameraCode: "cam-r4", Name: "Gate R4", GateType: "four_wheeler", Status: "online", EffectiveFPS: 14.9, Site: model.Site{Code: "site-1"}},
					{ID: cam2ID, CameraCode: "cam-moto", Name: "Gate Moto", GateType: "motorcycle", Status: "reconnecting", EffectiveFPS: 0, Site: model.Site{Code: "site-1"}},
				}, nil
			},
		},
		&mockSiteRepo{},
		discardLogger(),
	)

	summary, err := svc.GetDashboardSummary(context.Background(), dto.DashboardFilterQuery{})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if summary.TotalIn != 65 || summary.TotalOut != 10 || summary.NetInside != 55 {
		t.Fatalf("unexpected totals: %+v", summary)
	}
	if summary.CameraHealth.Online != 1 || summary.CameraHealth.Reconnecting != 1 || summary.CameraHealth.Total != 2 {
		t.Fatalf("unexpected camera health: %+v", summary.CameraHealth)
	}
	if len(summary.CameraBreakdown) != 2 || summary.CameraBreakdown[0].CountIn != 25 {
		t.Fatalf("unexpected breakdown: %+v", summary.CameraBreakdown)
	}
}

func TestCrossingEventService_GetHourlyTraffic_ReturnsBuckets(t *testing.T) {
	hour := time.Date(2026, 11, 26, 8, 0, 0, 0, time.UTC)

	svc := NewCrossingEventService(
		&mockCrossingEventRepo{
			aggHourlyFn: func(ctx context.Context, filter repository.DashboardAggregationFilter) ([]repository.HourlyTrafficAggRow, error) {
				return []repository.HourlyTrafficAggRow{{Hour: hour, CountIn: 12, CountOut: 5}}, nil
			},
		},
		&mockCameraRepo{},
		&mockSiteRepo{},
		discardLogger(),
	)

	buckets, err := svc.GetHourlyTraffic(context.Background(), dto.DashboardFilterQuery{})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(buckets) != 1 || buckets[0].CountIn != 12 || buckets[0].CountOut != 5 {
		t.Fatalf("unexpected hourly buckets: %+v", buckets)
	}
}
