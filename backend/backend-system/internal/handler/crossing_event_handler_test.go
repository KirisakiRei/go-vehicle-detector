package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/pkg/apperror"
	"go-detector/backend-system/pkg/utils"
)

type stubEventService struct {
	recordFn  func(ctx context.Context, req dto.CreateCrossingEventRequest) (dto.CrossingEventResponse, error)
	summaryFn func(ctx context.Context, query dto.DashboardFilterQuery) (dto.DashboardSummaryResponse, error)
}

func (s *stubEventService) Record(ctx context.Context, req dto.CreateCrossingEventRequest) (dto.CrossingEventResponse, error) {
	return s.recordFn(ctx, req)
}
func (s *stubEventService) List(ctx context.Context, query dto.ListCrossingEventsQuery) ([]dto.CrossingEventResponse, utils.PaginationMeta, error) {
	return []dto.CrossingEventResponse{}, utils.PaginationMeta{CurrentPage: 1, PerPage: 20}, nil
}

func (s *stubEventService) ExportReport(ctx context.Context, query dto.ExportCrossingEventsQuery) ([]byte, string, string, error) {
	if query.Format == "pdf" {
		return []byte("%PDF-1.4"), "crossing-report-test.pdf", "application/pdf", nil
	}
	return []byte("PK-test"), "crossing-report-test.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", nil
}
func (s *stubEventService) GetDashboardSummary(ctx context.Context, query dto.DashboardFilterQuery) (dto.DashboardSummaryResponse, error) {
	return s.summaryFn(ctx, query)
}
func (s *stubEventService) GetHourlyTraffic(ctx context.Context, query dto.DashboardFilterQuery) ([]dto.HourlyTrafficBucket, error) {
	return []dto.HourlyTrafficBucket{}, nil
}

func TestCrossingEventHandler_Create_StatusMapping(t *testing.T) {
	gin.SetMode(gin.TestMode)

	validPayload := map[string]any{
		"event_id":     uuid.NewString(),
		"site_id":      "site-mall-central",
		"camera_id":    "cam-gate-north-r4",
		"gate_type":    "four_wheeler",
		"vehicle_type": "four_wheeler",
		"direction":    "in",
		"track_id":     12,
		"confidence":   0.91,
		"crossed_at":   time.Now().UTC().Format(time.RFC3339Nano),
	}

	tests := []struct {
		name       string
		body       any
		svcErr     error
		wantStatus int
	}{
		{name: "created 201", body: validPayload, svcErr: nil, wantStatus: http.StatusCreated},
		{name: "duplicate conflict 409", body: validPayload, svcErr: apperror.NewAlreadyExists("duplicate"), wantStatus: http.StatusConflict},
		{name: "invalid enum 400", body: map[string]any{"event_id": "bad"}, svcErr: nil, wantStatus: http.StatusBadRequest},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			h := NewCrossingEventHandler(&stubEventService{
				recordFn: func(ctx context.Context, req dto.CreateCrossingEventRequest) (dto.CrossingEventResponse, error) {
					if tc.svcErr != nil {
						return dto.CrossingEventResponse{}, tc.svcErr
					}
					return dto.CrossingEventResponse{EventID: req.EventID, CameraID: req.CameraID}, nil
				},
			})

			raw, _ := json.Marshal(tc.body)
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest(http.MethodPost, "/api/v1/crossing-events", bytes.NewReader(raw))
			c.Request.Header.Set("Content-Type", "application/json")

			h.Create(c)

			if w.Code != tc.wantStatus {
				t.Fatalf("expected status %d, got %d (body: %s)", tc.wantStatus, w.Code, w.Body.String())
			}
		})
	}
}

func TestCrossingEventHandler_DashboardSummary_OK(t *testing.T) {
	gin.SetMode(gin.TestMode)

	h := NewCrossingEventHandler(&stubEventService{
		summaryFn: func(ctx context.Context, query dto.DashboardFilterQuery) (dto.DashboardSummaryResponse, error) {
			return dto.DashboardSummaryResponse{TotalIn: 10, TotalOut: 3, NetInside: 7}, nil
		},
	})

	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/dashboard/summary", nil)

	h.DashboardSummary(c)

	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w.Code)
	}
}
