package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/pkg/httpx"
)

type DBPinger interface {
	PingContext(ctx context.Context) error
}

type HealthHandler struct {
	pinger DBPinger
}

func NewHealthHandler(pinger DBPinger) *HealthHandler {
	return &HealthHandler{pinger: pinger}
}

func (h *HealthHandler) Check(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
	defer cancel()

	if h.pinger != nil {
		if err := h.pinger.PingContext(ctx); err != nil {
			httpx.Error(c, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "database unavailable", nil)
			return
		}
	}

	httpx.OK(c, "service healthy", gin.H{
		"status": "ok",
		"time":   time.Now().UTC().Format(time.RFC3339),
	})
}
