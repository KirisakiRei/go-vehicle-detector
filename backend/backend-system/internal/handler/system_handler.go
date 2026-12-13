package handler

import (
	"github.com/gin-gonic/gin"

	"go-detector/backend-system/internal/monitoring"
	"go-detector/backend-system/pkg/httpx"
)

type SystemHandler struct {
	collector *monitoring.Collector
}

func NewSystemHandler(collector *monitoring.Collector) *SystemHandler {
	return &SystemHandler{collector: collector}
}

func (h *SystemHandler) Metrics(c *gin.Context) {
	snapshot := h.collector.Collect(c.Request.Context())
	httpx.OK(c, "system metrics collected", snapshot)
}
