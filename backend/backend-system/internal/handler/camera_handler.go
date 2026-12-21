package handler

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/monitoring"
	"go-detector/backend-system/internal/realtime"
	"go-detector/backend-system/internal/relay"
	"go-detector/backend-system/internal/service"
	"go-detector/backend-system/pkg/httpx"
)

type CameraHandler struct {
	svc         service.CameraService
	broadcaster realtime.Broadcaster
	metrics     *monitoring.Collector
}

func NewCameraHandler(svc service.CameraService) *CameraHandler {
	return &CameraHandler{svc: svc}
}

func (h *CameraHandler) WithBroadcaster(broadcaster realtime.Broadcaster) *CameraHandler {
	h.broadcaster = broadcaster
	return h
}

func (h *CameraHandler) WithMetricsCollector(collector *monitoring.Collector) *CameraHandler {
	h.metrics = collector
	return h
}

func (h *CameraHandler) Create(c *gin.Context) {
	var req dto.CreateCameraRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid camera payload", err.Error())
		return
	}

	res, err := h.svc.Create(c.Request.Context(), req)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.Created(c, "camera created", res)
}

func (h *CameraHandler) List(c *gin.Context) {
	var query dto.ListCamerasQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid camera query parameters", err.Error())
		return
	}

	items, meta, err := h.svc.List(c.Request.Context(), query)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.OKWithMeta(c, "cameras retrieved", items, meta)
}

func (h *CameraHandler) Get(c *gin.Context) {
	res, err := h.svc.Get(c.Request.Context(), c.Param("id"))
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.OK(c, "camera retrieved", res)
}

func (h *CameraHandler) GetConfig(c *gin.Context) {
	res, err := h.svc.GetDetectionConfig(c.Request.Context(), c.Param("id"))
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.OK(c, "camera config retrieved", res)
}

func (h *CameraHandler) UpdateConfig(c *gin.Context) {
	var req dto.UpdateCameraConfigRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid camera config payload", err.Error())
		return
	}

	res, err := h.svc.UpdateConfig(c.Request.Context(), c.Param("id"), req)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	if h.broadcaster != nil {
		h.broadcaster.Publish("camera_updated", res)
	}

	httpx.OK(c, "camera config updated", res)
}

func (h *CameraHandler) Delete(c *gin.Context) {
	if err := h.svc.Delete(c.Request.Context(), c.Param("id")); err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.OK(c, "camera deleted", nil)
}

func (h *CameraHandler) Heartbeat(c *gin.Context) {
	var req dto.WorkerHeartbeatRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid heartbeat payload", err.Error())
		return
	}

	res, err := h.svc.ApplyHeartbeat(c.Request.Context(), req)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	if h.metrics != nil {
		entry := monitoring.WorkerTelemetry{
			WorkerID:      req.WorkerID,
			LastSeenAt:    time.Now().UTC(),
			ActiveCameras: len(req.Cameras),
		}
		var totalFPS float64
		for _, cam := range req.Cameras {
			totalFPS += cam.EffectiveFPS
		}
		entry.TotalEffectiveFPS = totalFPS
		if req.Metrics != nil {
			if req.Metrics.ActiveCameras > 0 {
				entry.ActiveCameras = req.Metrics.ActiveCameras
			}
			if req.Metrics.TotalEffectiveFPS > 0 {
				entry.TotalEffectiveFPS = req.Metrics.TotalEffectiveFPS
			}
			entry.GPUName = req.Metrics.GPUName
			entry.GPUUtilPct = req.Metrics.GPUUtilPct
			entry.VRAMUsedMB = req.Metrics.VRAMUsedMB
			entry.VRAMTotalMB = req.Metrics.VRAMTotalMB
			entry.GPUTempC = req.Metrics.GPUTempC
		}
		h.metrics.RecordWorker(entry)
	}

	if h.broadcaster != nil {
		h.broadcaster.Publish("camera_heartbeat", res)
	}

	httpx.OK(c, "heartbeat recorded", res)
}

func (h *CameraHandler) Discover(c *gin.Context) {
	cameras, err := relay.DiscoverONVIFCameras(c.Request.Context(), 2200*time.Millisecond)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "DISCOVERY_FAILED", "network camera scan failed", err.Error())
		return
	}

	httpx.OK(c, "network cameras discovered", cameras)
}
