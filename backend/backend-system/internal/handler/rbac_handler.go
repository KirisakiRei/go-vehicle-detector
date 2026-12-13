package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/middleware"
	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/internal/service"
	"go-detector/backend-system/pkg/httpx"
)

type RBACHandler struct {
	svc service.RBACService
}

func NewRBACHandler(svc service.RBACService) *RBACHandler {
	return &RBACHandler{svc: svc}
}

func (h *RBACHandler) PermissionCatalog(c *gin.Context) {
	httpx.OK(c, "permission catalog", gin.H{
		"permissions": model.AllPermissions,
	})
}

func (h *RBACHandler) ListRoles(c *gin.Context) {
	roles, err := h.svc.ListRoles(c.Request.Context())
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "roles fetched", roles)
}

func (h *RBACHandler) CreateRole(c *gin.Context) {
	var req dto.CreateRoleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid role payload", err.Error())
		return
	}
	role, err := h.svc.CreateRole(c.Request.Context(), req)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.Created(c, "role created", role)
}

func (h *RBACHandler) UpdateRole(c *gin.Context) {
	var req dto.UpdateRoleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid role payload", err.Error())
		return
	}
	role, err := h.svc.UpdateRole(c.Request.Context(), c.Param("id"), req)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "role updated", role)
}

func (h *RBACHandler) DeleteRole(c *gin.Context) {
	if err := h.svc.DeleteRole(c.Request.Context(), c.Param("id")); err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "role deleted", nil)
}

func (h *RBACHandler) ListUsers(c *gin.Context) {
	users, err := h.svc.ListUsers(c.Request.Context())
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "users fetched", users)
}

func (h *RBACHandler) CreateUser(c *gin.Context) {
	var req dto.CreateUserRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid user payload", err.Error())
		return
	}
	user, err := h.svc.CreateUser(c.Request.Context(), req)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.Created(c, "user created", user)
}

func (h *RBACHandler) UpdateUser(c *gin.Context) {
	var req dto.UpdateUserRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid user payload", err.Error())
		return
	}
	actor := middleware.GetPrincipal(c)
	user, err := h.svc.UpdateUser(c.Request.Context(), c.Param("id"), actor.UserID, req)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "user updated", user)
}

func (h *RBACHandler) ResetUserPassword(c *gin.Context) {
	var req dto.ResetUserPasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "new_password (min 8 chars) is required", nil)
		return
	}
	if err := h.svc.ResetUserPassword(c.Request.Context(), c.Param("id"), req); err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "user password reset", nil)
}

func (h *RBACHandler) DeleteUser(c *gin.Context) {
	actor := middleware.GetPrincipal(c)
	if err := h.svc.DeleteUser(c.Request.Context(), c.Param("id"), actor.UserID); err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "user deleted", nil)
}
