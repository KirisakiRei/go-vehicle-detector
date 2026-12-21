package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/pkg/apperror"
	"go-detector/backend-system/pkg/utils"
)

type stubSiteService struct {
	err error
}

func (s *stubSiteService) Create(ctx context.Context, req dto.CreateSiteRequest) (dto.SiteResponse, error) {
	if s.err != nil {
		return dto.SiteResponse{}, s.err
	}
	return dto.SiteResponse{Code: req.Code, Name: req.Name}, nil
}
func (s *stubSiteService) Get(ctx context.Context, id string) (dto.SiteResponse, error) {
	if s.err != nil {
		return dto.SiteResponse{}, s.err
	}
	return dto.SiteResponse{Code: id}, nil
}
func (s *stubSiteService) List(ctx context.Context, query dto.PaginationQuery) ([]dto.SiteResponse, utils.PaginationMeta, error) {
	return []dto.SiteResponse{{Code: "site-1"}}, utils.PaginationMeta{CurrentPage: 1, PerPage: 20, TotalItems: 1, TotalPages: 1}, s.err
}
func (s *stubSiteService) Update(ctx context.Context, id string, req dto.UpdateSiteRequest) (dto.SiteResponse, error) {
	return dto.SiteResponse{Code: id}, s.err
}
func (s *stubSiteService) Delete(ctx context.Context, id string) error {
	return s.err
}

type stubPinger struct{ err error }

func (p stubPinger) PingContext(ctx context.Context) error { return p.err }

func TestHealthHandler_Check(t *testing.T) {
	gin.SetMode(gin.TestMode)

	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/health", nil)
	NewHealthHandler(stubPinger{}).Check(c)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", w.Code)
	}

	w2 := httptest.NewRecorder()
	c2, _ := gin.CreateTestContext(w2)
	c2.Request = httptest.NewRequest(http.MethodGet, "/health", nil)
	NewHealthHandler(stubPinger{err: errors.New("down")}).Check(c2)
	if w2.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503, got %d", w2.Code)
	}
}

func TestSiteHandler_CRUD(t *testing.T) {
	gin.SetMode(gin.TestMode)
	h := NewSiteHandler(&stubSiteService{})

	raw, _ := json.Marshal(map[string]any{"code": "site-1", "name": "Mall Central"})
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodPost, "/api/v1/sites", bytes.NewReader(raw))
	c.Request.Header.Set("Content-Type", "application/json")
	h.Create(c)
	if w.Code != http.StatusCreated {
		t.Fatalf("create expected 201, got %d", w.Code)
	}

	w = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/sites?page=1&per_page=10", nil)
	h.List(c)
	if w.Code != http.StatusOK {
		t.Fatalf("list expected 200, got %d", w.Code)
	}

	w = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(w)
	c.Params = gin.Params{{Key: "id", Value: "site-1"}}
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/sites/site-1", nil)
	h.Get(c)
	if w.Code != http.StatusOK {
		t.Fatalf("get expected 200, got %d", w.Code)
	}

	upd, _ := json.Marshal(map[string]any{"name": "Updated Mall"})
	w = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(w)
	c.Params = gin.Params{{Key: "id", Value: "site-1"}}
	c.Request = httptest.NewRequest(http.MethodPatch, "/api/v1/sites/site-1", bytes.NewReader(upd))
	c.Request.Header.Set("Content-Type", "application/json")
	h.Update(c)
	if w.Code != http.StatusOK {
		t.Fatalf("update expected 200, got %d", w.Code)
	}

	w = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(w)
	c.Params = gin.Params{{Key: "id", Value: "site-1"}}
	c.Request = httptest.NewRequest(http.MethodDelete, "/api/v1/sites/site-1", nil)
	h.Delete(c)
	if w.Code != http.StatusOK {
		t.Fatalf("delete expected 200, got %d", w.Code)
	}

	errHandler := NewSiteHandler(&stubSiteService{err: apperror.ErrNotFound})
	w = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(w)
	c.Params = gin.Params{{Key: "id", Value: "missing"}}
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/sites/missing", nil)
	errHandler.Get(c)
	if w.Code != http.StatusNotFound {
		t.Fatalf("not found expected 404, got %d", w.Code)
	}
}

func TestCameraAndEventHandlers_ListGetDelete(t *testing.T) {
	gin.SetMode(gin.TestMode)

	camHandler := NewCameraHandler(&stubCameraService{
		createFn: func(ctx context.Context, req dto.CreateCameraRequest) (dto.CameraResponse, error) {
			return dto.CameraResponse{CameraID: req.CameraID}, nil
		},
		getConfigFn: func(ctx context.Context, id string) (dto.CameraDetectionConfigResponse, error) {
			return dto.CameraDetectionConfigResponse{CameraID: id, ConfigVersion: 1}, nil
		},
	})

	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/cameras?page=1&per_page=10", nil)
	camHandler.List(c)
	if w.Code != http.StatusOK {
		t.Fatalf("camera list expected 200, got %d", w.Code)
	}

	w = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(w)
	c.Params = gin.Params{{Key: "id", Value: "cam-1"}}
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/cameras/cam-1", nil)
	camHandler.Get(c)
	if w.Code != http.StatusOK {
		t.Fatalf("camera get expected 200, got %d", w.Code)
	}

	w = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(w)
	c.Params = gin.Params{{Key: "id", Value: "cam-1"}}
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/cameras/cam-1/config", nil)
	camHandler.GetConfig(c)
	if w.Code != http.StatusOK {
		t.Fatalf("camera config expected 200, got %d", w.Code)
	}

	w = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(w)
	c.Params = gin.Params{{Key: "id", Value: "cam-1"}}
	c.Request = httptest.NewRequest(http.MethodDelete, "/api/v1/cameras/cam-1", nil)
	camHandler.Delete(c)
	if w.Code != http.StatusOK {
		t.Fatalf("camera delete expected 200, got %d", w.Code)
	}

	evtHandler := NewCrossingEventHandler(&stubEventService{})
	w = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/crossing-events?page=1&per_page=20", nil)
	evtHandler.List(c)
	if w.Code != http.StatusOK {
		t.Fatalf("events list expected 200, got %d", w.Code)
	}

	w = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/dashboard/hourly", nil)
	evtHandler.DashboardHourly(c)
	if w.Code != http.StatusOK {
		t.Fatalf("hourly expected 200, got %d", w.Code)
	}
}
