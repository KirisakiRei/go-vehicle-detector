package handler

import (
	"crypto/subtle"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/middleware"
	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/internal/service"
	"go-detector/backend-system/pkg/httpx"
)

const sessionTokenTTL = 24 * time.Hour

type AuthHandler struct {
	authSecret    string
	adminUsername string
	adminPassword string
	rbacSvc       service.RBACService
	loginGuard    *middleware.LoginGuard
}

func NewAuthHandler(
	authSecret, adminUsername, adminPassword string,
	rbacSvc service.RBACService,
	loginGuard *middleware.LoginGuard,
) *AuthHandler {
	return &AuthHandler{
		authSecret:    strings.TrimSpace(authSecret),
		adminUsername: strings.TrimSpace(adminUsername),
		adminPassword: adminPassword,
		rbacSvc:       rbacSvc,
		loginGuard:    loginGuard,
	}
}

func (h *AuthHandler) Status(c *gin.Context) {
	httpx.OK(c, "auth status", gin.H{
		"auth_enabled": h.authSecret != "",
	})
}

type loginRequest struct {
	Username string `json:"username" binding:"required,min=1,max=120"`
	Password string `json:"password" binding:"required,min=1,max=256"`
}

func (h *AuthHandler) Login(c *gin.Context) {
	if h.authSecret == "" {
		httpx.OK(c, "authentication disabled", gin.H{
			"auth_enabled": false,
			"username":     "local",
			"access_token": "",
		})
		return
	}

	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "username and password are required", nil)
		return
	}

	clientIP := c.ClientIP()
	now := time.Now().UTC()
	if h.loginGuard != nil {
		if locked, remaining := h.loginGuard.IsLocked(clientIP, req.Username, now); locked {
			retrySec := max(1, int(remaining.Seconds()))
			c.Writer.Header().Set("Retry-After", fmt.Sprintf("%d", retrySec))
			httpx.Error(
				c,
				http.StatusTooManyRequests,
				"ACCOUNT_LOCKED",
				fmt.Sprintf("too many failed login attempts; try again in %d minutes", max(1, (retrySec+59)/60)),
				gin.H{"retry_after_seconds": retrySec},
			)
			return
		}
	}

	if h.rbacSvc != nil {
		user, err := h.rbacSvc.Authenticate(c.Request.Context(), req.Username, req.Password)
		if err != nil {
			if h.loginGuard != nil {
				h.loginGuard.RecordFailure(clientIP, req.Username, now)
			}
			httpx.Error(c, http.StatusUnauthorized, "INVALID_CREDENTIALS", "invalid username or password", nil)
			return
		}
		if h.loginGuard != nil {
			h.loginGuard.RecordSuccess(clientIP, req.Username)
		}
		token, expiresAt, err := middleware.SignUserSessionToken(h.authSecret, user.ID, user.Username, sessionTokenTTL)
		if err != nil {
			httpx.Error(c, http.StatusInternalServerError, "TOKEN_ERROR", "failed to issue session token", nil)
			return
		}
		httpx.OK(c, "login succeeded", gin.H{
			"username":     user.Username,
			"access_token": token,
			"expires_at":   expiresAt.Format(time.RFC3339),
			"user":         user,
		})
		return
	}

	// Fallback when running without DB (e.g. isolated handler unit tests).
	userMatch := subtle.ConstantTimeCompare([]byte(strings.TrimSpace(req.Username)), []byte(h.adminUsername)) == 1
	passMatch := h.adminPassword != "" && subtle.ConstantTimeCompare([]byte(req.Password), []byte(h.adminPassword)) == 1
	if !userMatch || !passMatch {
		if h.loginGuard != nil {
			h.loginGuard.RecordFailure(clientIP, req.Username, now)
		}
		httpx.Error(c, http.StatusUnauthorized, "INVALID_CREDENTIALS", "invalid username or password", nil)
		return
	}
	if h.loginGuard != nil {
		h.loginGuard.RecordSuccess(clientIP, req.Username)
	}
	token, expiresAt, err := middleware.SignSessionToken(h.authSecret, h.adminUsername, sessionTokenTTL)
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "TOKEN_ERROR", "failed to issue session token", nil)
		return
	}
	httpx.OK(c, "login succeeded", gin.H{
		"username":     h.adminUsername,
		"access_token": token,
		"expires_at":   expiresAt.Format(time.RFC3339),
	})
}

func (h *AuthHandler) Me(c *gin.Context) {
	principal := middleware.GetPrincipal(c)
	if h.rbacSvc != nil && principal.UserID != "" {
		user, err := h.rbacSvc.GetUser(c.Request.Context(), principal.UserID)
		if err == nil {
			httpx.OK(c, "session profile", gin.H{
				"auth_enabled": h.authSecret != "",
				"user":         user,
			})
			return
		}
	}

	perms := model.AllPermissions
	httpx.OK(c, "session profile", gin.H{
		"auth_enabled": h.authSecret != "",
		"user": dto.UserResponse{
			ID:               principal.UserID,
			Username:         principal.Username,
			FullName:         principal.FullName,
			RoleCode:         principal.RoleCode,
			RoleName:         principal.RoleName,
			Permissions:      perms,
			AllowedSiteIDs:   []string{},
			AllowedGateTypes: []string{},
			IsActive:         true,
		},
	})
}

func (h *AuthHandler) ChangePassword(c *gin.Context) {
	if h.rbacSvc == nil {
		httpx.Error(c, http.StatusBadRequest, "UNSUPPORTED", "password change requires database authentication", nil)
		return
	}
	principal := middleware.GetPrincipal(c)
	if principal.UserID == "" {
		httpx.Error(c, http.StatusBadRequest, "UNSUPPORTED", "cannot change password for local bypass session", nil)
		return
	}
	var req dto.ChangeOwnPasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "current password and new password (min 8 chars) are required", nil)
		return
	}
	if err := h.rbacSvc.ChangeOwnPassword(c.Request.Context(), principal.UserID, req); err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "password updated", nil)
}
