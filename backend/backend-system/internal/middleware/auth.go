package middleware

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/pkg/httpx"
)

const (
	WorkerKeyHeader   = "X-Worker-Key"
	principalCtxKey   = "auth_principal"
	authBypassUserKey = "local-dev"
)

var (
	ErrInvalidToken = errors.New("invalid access token")
	ErrExpiredToken = errors.New("access token expired")
)

type SessionClaims struct {
	UserID    string `json:"uid,omitempty"`
	Username  string `json:"sub"`
	ExpiresAt int64  `json:"exp"`
}

// AuthPrincipal holds the authenticated user's live permissions and site/gate visibility scope.
type AuthPrincipal struct {
	UserID           string
	Username         string
	FullName         string
	RoleCode         string
	RoleName         string
	Permissions      map[string]bool
	AllowedSiteIDs   []string
	AllowedGateTypes []string
	IsSuperAdmin     bool
	IsWorker         bool
}

func (p *AuthPrincipal) HasPermission(perm string) bool {
	if p == nil {
		return false
	}
	if p.IsSuperAdmin || p.IsWorker {
		return true
	}
	return p.Permissions[perm]
}

func (p *AuthPrincipal) HasSiteAccess(siteCode string) bool {
	if p == nil || p.IsSuperAdmin || p.IsWorker || len(p.AllowedSiteIDs) == 0 {
		return true
	}
	return slices.Contains(p.AllowedSiteIDs, siteCode)
}

func (p *AuthPrincipal) HasGateAccess(gateType string) bool {
	if p == nil || p.IsSuperAdmin || p.IsWorker || len(p.AllowedGateTypes) == 0 {
		return true
	}
	return slices.Contains(p.AllowedGateTypes, gateType)
}

type PrincipalResolver interface {
	ResolvePrincipal(ctx context.Context, userID string) (*AuthPrincipal, error)
}

func fullAccessPrincipal(username string, isWorker bool) *AuthPrincipal {
	perms := make(map[string]bool, len(model.AllPermissions))
	for _, p := range model.AllPermissions {
		perms[p] = true
	}
	return &AuthPrincipal{
		UserID:       "",
		Username:     username,
		FullName:     username,
		RoleCode:     "super_admin",
		RoleName:     "Super Admin",
		Permissions:  perms,
		IsSuperAdmin: !isWorker,
		IsWorker:     isWorker,
	}
}

func GetPrincipal(c *gin.Context) *AuthPrincipal {
	if val, ok := c.Get(principalCtxKey); ok {
		if p, castOk := val.(*AuthPrincipal); castOk && p != nil {
			return p
		}
	}
	return fullAccessPrincipal(authBypassUserKey, false)
}

func SignSessionToken(secret, username string, ttl time.Duration) (string, time.Time, error) {
	return SignUserSessionToken(secret, "", username, ttl)
}

func SignUserSessionToken(secret, userID, username string, ttl time.Duration) (string, time.Time, error) {
	exp := time.Now().UTC().Add(ttl)
	claims := SessionClaims{
		UserID:    strings.TrimSpace(userID),
		Username:  username,
		ExpiresAt: exp.Unix(),
	}
	raw, err := json.Marshal(claims)
	if err != nil {
		return "", time.Time{}, err
	}
	payloadB64 := base64.RawURLEncoding.EncodeToString(raw)
	mac := computeHMAC(secret, payloadB64)
	return payloadB64 + "." + base64.RawURLEncoding.EncodeToString(mac), exp, nil
}

func VerifySessionToken(secret, token string, now time.Time) (SessionClaims, error) {
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) != 2 {
		return SessionClaims{}, ErrInvalidToken
	}
	expectedMAC := computeHMAC(secret, parts[0])
	providedMAC, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil || !hmac.Equal(expectedMAC, providedMAC) {
		return SessionClaims{}, ErrInvalidToken
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return SessionClaims{}, ErrInvalidToken
	}
	var claims SessionClaims
	if err := json.Unmarshal(raw, &claims); err != nil || claims.Username == "" {
		return SessionClaims{}, ErrInvalidToken
	}
	if now.UTC().Unix() > claims.ExpiresAt {
		return SessionClaims{}, ErrExpiredToken
	}
	return claims, nil
}

func computeHMAC(secret, message string) []byte {
	h := hmac.New(sha256.New, []byte(secret))
	_, _ = h.Write([]byte(message))
	return h.Sum(nil)
}

func matchesSecret(provided, expected string) bool {
	if expected == "" || provided == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(provided), []byte(expected)) == 1
}

// RequireWorkerKey protects worker ingestion routes when WORKER_API_KEY is configured.
func RequireWorkerKey(workerKey string) gin.HandlerFunc {
	trimmedKey := strings.TrimSpace(workerKey)
	return func(c *gin.Context) {
		if trimmedKey == "" {
			c.Set(principalCtxKey, fullAccessPrincipal("worker", true))
			c.Next()
			return
		}
		provided := strings.TrimSpace(c.GetHeader(WorkerKeyHeader))
		if !matchesSecret(provided, trimmedKey) {
			httpx.Error(c, http.StatusUnauthorized, "UNAUTHORIZED", "invalid worker credentials", nil)
			c.Abort()
			return
		}
		c.Set(principalCtxKey, fullAccessPrincipal("worker", true))
		c.Next()
	}
}

// RequireAuth protects routes when DASHBOARD_AUTH_SECRET is configured (legacy overload without DB resolver).
func RequireAuth(authSecret, workerKey string, allowWorkerKey bool) gin.HandlerFunc {
	return RequireAuthWithRBAC(authSecret, workerKey, allowWorkerKey, nil)
}

// RequireAuthWithRBAC validates session tokens and loads live RBAC permissions & scope from DB.
func RequireAuthWithRBAC(
	authSecret, workerKey string,
	allowWorkerKey bool,
	resolver PrincipalResolver,
) gin.HandlerFunc {
	trimmedSecret := strings.TrimSpace(authSecret)
	trimmedWorkerKey := strings.TrimSpace(workerKey)

	return func(c *gin.Context) {
		if trimmedSecret == "" {
			c.Set(principalCtxKey, fullAccessPrincipal(authBypassUserKey, false))
			c.Next()
			return
		}
		if allowWorkerKey && matchesSecret(strings.TrimSpace(c.GetHeader(WorkerKeyHeader)), trimmedWorkerKey) {
			c.Set(principalCtxKey, fullAccessPrincipal("worker", true))
			c.Next()
			return
		}

		token := extractBearerOrQueryToken(c)
		claims, err := VerifySessionToken(trimmedSecret, token, time.Now().UTC())
		if err != nil {
			httpx.Error(c, http.StatusUnauthorized, "UNAUTHORIZED", "authentication required", nil)
			c.Abort()
			return
		}

		var principal *AuthPrincipal
		if resolver != nil && claims.UserID != "" {
			resolved, resolveErr := resolver.ResolvePrincipal(c.Request.Context(), claims.UserID)
			if resolveErr != nil {
				httpx.Error(c, http.StatusUnauthorized, "UNAUTHORIZED", "session is no longer active", nil)
				c.Abort()
				return
			}
			principal = resolved
		} else {
			principal = fullAccessPrincipal(claims.Username, false)
		}

		c.Set(principalCtxKey, principal)
		c.Set("auth_username", principal.Username)
		if !principal.IsSuperAdmin && !principal.IsWorker {
			scope := model.AccessScope{
				SiteCodes: principal.AllowedSiteIDs,
				GateTypes: principal.AllowedGateTypes,
			}
			c.Request = c.Request.WithContext(model.WithAccessScope(c.Request.Context(), scope))
		}
		c.Next()
	}
}

// RequirePermission enforces a specific module:action permission on the authenticated principal.
func RequirePermission(permission string) gin.HandlerFunc {
	return func(c *gin.Context) {
		principal := GetPrincipal(c)
		if !principal.HasPermission(permission) {
			httpx.Error(c, http.StatusForbidden, "FORBIDDEN", "insufficient permissions for this action", nil)
			c.Abort()
			return
		}
		c.Next()
	}
}

// RequireAnyPermission allows access if the authenticated principal holds at least one listed permission.
func RequireAnyPermission(permissions ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		principal := GetPrincipal(c)
		for _, perm := range permissions {
			if principal.HasPermission(perm) {
				c.Next()
				return
			}
		}
		httpx.Error(c, http.StatusForbidden, "FORBIDDEN", "insufficient permissions for this action", nil)
		c.Abort()
	}
}

func extractBearerOrQueryToken(c *gin.Context) string {
	authHeader := strings.TrimSpace(c.GetHeader("Authorization"))
	if len(authHeader) > 7 && strings.EqualFold(authHeader[:7], "Bearer ") {
		return strings.TrimSpace(authHeader[7:])
	}
	return strings.TrimSpace(c.Query("token"))
}
