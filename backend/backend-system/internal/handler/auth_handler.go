package handler

import (
	"crypto/subtle"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/internal/middleware"
	"go-detector/backend-system/pkg/httpx"
)

const sessionTokenTTL = 24 * time.Hour

type AuthHandler struct {
	authSecret    string
	adminUsername string
	adminPassword string
}

func NewAuthHandler(authSecret, adminUsername, adminPassword string) *AuthHandler {
	return &AuthHandler{
		authSecret:    strings.TrimSpace(authSecret),
		adminUsername: strings.TrimSpace(adminUsername),
		adminPassword: adminPassword,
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
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "username and password are required", err.Error())
		return
	}

	userMatch := subtle.ConstantTimeCompare([]byte(strings.TrimSpace(req.Username)), []byte(h.adminUsername)) == 1
	passMatch := h.adminPassword != "" && subtle.ConstantTimeCompare([]byte(req.Password), []byte(h.adminPassword)) == 1
	if !userMatch || !passMatch {
		httpx.Error(c, http.StatusUnauthorized, "INVALID_CREDENTIALS", "invalid username or password", nil)
		return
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
