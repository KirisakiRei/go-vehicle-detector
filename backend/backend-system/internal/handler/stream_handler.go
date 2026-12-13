package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/middleware"
	"go-detector/backend-system/internal/realtime"
)

const ssePingInterval = 25 * time.Second

type StreamHandler struct {
	broker *realtime.Broker
}

func NewStreamHandler(broker *realtime.Broker) *StreamHandler {
	return &StreamHandler{broker: broker}
}

func (h *StreamHandler) Events(c *gin.Context) {
	flusher, ok := c.Writer.(http.Flusher)
	if !ok {
		c.Status(http.StatusInternalServerError)
		return
	}

	c.Writer.Header().Set("Content-Type", "text/event-stream")
	c.Writer.Header().Set("Cache-Control", "no-cache")
	c.Writer.Header().Set("Connection", "keep-alive")
	c.Writer.Header().Set("X-Accel-Buffering", "no")
	c.Status(http.StatusOK)

	_, _ = fmt.Fprint(c.Writer, ": connected\n\n")
	flusher.Flush()

	principal := middleware.GetPrincipal(c)
	events, unsubscribe := h.broker.Subscribe()
	defer unsubscribe()

	ticker := time.NewTicker(ssePingInterval)
	defer ticker.Stop()

	ctx := c.Request.Context()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			_, _ = fmt.Fprint(c.Writer, ": ping\n\n")
			flusher.Flush()
		case evt, open := <-events:
			if !open {
				return
			}
			if !eventVisibleToPrincipal(principal, evt) {
				continue
			}
			payload, err := json.Marshal(evt.Data)
			if err != nil {
				continue
			}
			_, _ = fmt.Fprintf(c.Writer, "event: %s\ndata: %s\n\n", evt.Type, payload)
			flusher.Flush()
		}
	}
}

func eventVisibleToPrincipal(p *middleware.AuthPrincipal, evt realtime.Event) bool {
	if p == nil || p.IsSuperAdmin || p.IsWorker {
		return true
	}
	switch data := evt.Data.(type) {
	case *dto.CrossingEventResponse:
		return data == nil || (p.HasSiteAccess(data.SiteID) && p.HasGateAccess(data.GateType))
	case dto.CrossingEventResponse:
		return p.HasSiteAccess(data.SiteID) && p.HasGateAccess(data.GateType)
	case *dto.CameraResponse:
		return data == nil || (p.HasSiteAccess(data.SiteID) && p.HasGateAccess(data.GateType))
	case dto.CameraResponse:
		return p.HasSiteAccess(data.SiteID) && p.HasGateAccess(data.GateType)
	default:
		return true
	}
}
