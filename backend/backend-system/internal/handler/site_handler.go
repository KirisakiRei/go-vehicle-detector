package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/service"
	"go-detector/backend-system/pkg/httpx"
)

type SiteHandler struct {
	svc service.SiteService
}

func NewSiteHandler(svc service.SiteService) *SiteHandler {
	return &SiteHandler{svc: svc}
}

func (h *SiteHandler) Create(c *gin.Context) {
	var req dto.CreateSiteRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid site payload", err.Error())
		return
	}

	res, err := h.svc.Create(c.Request.Context(), req)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.Created(c, "site created", res)
}

func (h *SiteHandler) List(c *gin.Context) {
	var query dto.PaginationQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid query parameters", err.Error())
		return
	}

	items, meta, err := h.svc.List(c.Request.Context(), query)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.OKWithMeta(c, "sites retrieved", items, meta)
}

func (h *SiteHandler) Get(c *gin.Context) {
	res, err := h.svc.Get(c.Request.Context(), c.Param("id"))
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.OK(c, "site retrieved", res)
}

func (h *SiteHandler) Update(c *gin.Context) {
	var req dto.UpdateSiteRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid site update payload", err.Error())
		return
	}

	res, err := h.svc.Update(c.Request.Context(), c.Param("id"), req)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.OK(c, "site updated", res)
}

func (h *SiteHandler) Delete(c *gin.Context) {
	if err := h.svc.Delete(c.Request.Context(), c.Param("id")); err != nil {
		httpx.HandleError(c, err)
		return
	}

	httpx.OK(c, "site deleted", nil)
}
