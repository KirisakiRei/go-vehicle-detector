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

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/pkg/utils"
)

type stubCameraService struct {
	createFn       func(ctx context.Context, req dto.CreateCameraRequest) (dto.CameraResponse, error)
	getConfigFn    func(ctx context.Context, id string) (dto.CameraDetectionConfigResponse, error)
	updateConfigFn func(ctx context.Context, id string, req dto.UpdateCameraConfigRequest) (dto.CameraResponse, error)
	heartbeatFn    func(ctx context.Context, req dto.WorkerHeartbeatRequest) (dto.WorkerHeartbeatResponse, error)
}

func (s *stubCameraService) Create(ctx context.Context, req dto.CreateCameraRequest) (dto.CameraResponse, error) {
	return s.createFn(ctx, req)
}
func (s *stubCameraService) Get(ctx context.Context, id string) (dto.CameraResponse, error) {
	return dto.CameraResponse{CameraID: id}, nil
}
func (s *stubCameraService) GetDetectionConfig(ctx context.Context, id string) (dto.CameraDetectionConfigResponse, error) {
	return s.getConfigFn(ctx, id)
}
func (s *stubCameraService) List(ctx context.Context, query dto.ListCamerasQuery) ([]dto.CameraResponse, utils.PaginationMeta, error) {
	return []dto.CameraResponse{}, utils.PaginationMeta{CurrentPage: 1, PerPage: 20}, nil
}
func (s *stubCameraService) UpdateConfig(ctx context.Context, id string, req dto.UpdateCameraConfigRequest) (dto.CameraResponse, error) {
	return s.updateConfigFn(ctx, id, req)
}
func (s *stubCameraService) Delete(ctx context.Context, id string) error { return nil }
func (s *stubCameraService) ApplyHeartbeat(ctx context.Context, req dto.WorkerHeartbeatRequest) (dto.WorkerHeartbeatResponse, error) {
	return s.heartbeatFn(ctx, req)
}
func (s *stubCameraService) SyncRelayPaths(ctx context.Context) {}

func TestCameraHandler_UpdateConfigAndHeartbeat(t *testing.T) {
	gin.SetMode(gin.TestMode)

	h := NewCameraHandler(&stubCameraService{
		updateConfigFn: func(ctx context.Context, id string, req dto.UpdateCameraConfigRequest) (dto.CameraResponse, error) {
			return dto.CameraResponse{CameraID: id, ConfigVersion: 2}, nil
		},
		heartbeatFn: func(ctx context.Context, req dto.WorkerHeartbeatRequest) (dto.WorkerHeartbeatResponse, error) {
			return dto.WorkerHeartbeatResponse{
				WorkerID:   req.WorkerID,
				AcceptedAt: time.Now().UTC(),
				Cameras:    []dto.CameraConfigSyncHint{{CameraID: "cam-1", ConfigVersion: 2, NeedsReload: true}},
			}, nil
		},
	})

	t.Run("update camera config returns 200", func(t *testing.T) {
		raw, _ := json.Marshal(map[string]any{"target_fps": 15})
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Params = gin.Params{{Key: "id", Value: "cam-1"}}
		c.Request = httptest.NewRequest(http.MethodPut, "/api/v1/cameras/cam-1/config", bytes.NewReader(raw))
		c.Request.Header.Set("Content-Type", "application/json")

		h.UpdateConfig(c)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d: %s", w.Code, w.Body.String())
		}
	})

	t.Run("worker heartbeat returns 200", func(t *testing.T) {
		raw, _ := json.Marshal(map[string]any{
			"worker_id":   "worker-01",
			"reported_at": time.Now().UTC().Format(time.RFC3339),
			"cameras": []map[string]any{
				{"camera_id": "cam-1", "status": "online", "effective_fps": 14.5, "config_version": 1},
			},
		})
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(http.MethodPost, "/api/v1/workers/heartbeat", bytes.NewReader(raw))
		c.Request.Header.Set("Content-Type", "application/json")

		h.Heartbeat(c)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d: %s", w.Code, w.Body.String())
		}
	})
}
