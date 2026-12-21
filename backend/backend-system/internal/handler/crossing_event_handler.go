package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/realtime"
	"go-detector/backend-system/internal/service"
	"go-detector/backend-system/pkg/httpx"
)

type CrossingEventHandler struct {
	svc         service.CrossingEventService
	broadcaster realtime.Broadcaster
}

func NewCrossingEventHandler(svc service.CrossingEventService) *CrossingEventHandler {
	return &CrossingEventHandler{svc: svc}
}

func (h *CrossingEventHandler) WithBroadcaster(broadcaster realtime.Broadcaster) *CrossingEventHandler {
	h.broadcaster = broadcaster
	return h
}

func (h *CrossingEventHandler) Create(c *gin.Context) {
	var req dto.CreateCrossingEventRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid crossing event payload", err.Error())
		return
	}

	res, err := h.svc.Record(c.Request.Context(), req)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	if h.broadcaster != nil {
		h.broadcaster.Publish("crossing_event", res)
	}

	httpx.Created(c, "crossing event recorded", res)
}

func (h *CrossingEventHandler) List(c *gin.Context) {
	var query dto.ListCrossingEventsQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid event query parameters", err.Error())
		return
	}

	items, meta, err := h.svc.List(c.Request.Context(), query)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.OKWithMeta(c, "crossing events retrieved", items, meta)
}

func (h *CrossingEventHandler) Export(c *gin.Context) {
	var query dto.ExportCrossingEventsQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid export query parameters", err.Error())
		return
	}

	data, filename, contentType, err := h.svc.ExportReport(c.Request.Context(), query)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	c.Header("Content-Disposition", `attachment; filename="`+filename+`"`)
	c.Data(http.StatusOK, contentType, data)
}

func (h *CrossingEventHandler) DashboardSummary(c *gin.Context) {
	var query dto.DashboardFilterQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid dashboard query parameters", err.Error())
		return
	}

	res, err := h.svc.GetDashboardSummary(c.Request.Context(), query)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.OK(c, "dashboard summary retrieved", res)
}

func (h *CrossingEventHandler) DashboardHourly(c *gin.Context) {
	var query dto.DashboardFilterQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid hourly query parameters", err.Error())
		return
	}

	res, err := h.svc.GetHourlyTraffic(c.Request.Context(), query)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.OK(c, "hourly traffic retrieved", res)
}
