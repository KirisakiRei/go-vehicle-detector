package middleware

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/pkg/httpx"
)

const WorkerKeyHeader = "X-Worker-Key"

var (
	ErrInvalidToken = errors.New("invalid access token")
	ErrExpiredToken = errors.New("access token expired")
)

type SessionClaims struct {
	Username  string `json:"sub"`
	ExpiresAt int64  `json:"exp"`
}

func SignSessionToken(secret, username string, ttl time.Duration) (string, time.Time, error) {
	exp := time.Now().UTC().Add(ttl)
	claims := SessionClaims{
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
			c.Next()
			return
		}
		provided := strings.TrimSpace(c.GetHeader(WorkerKeyHeader))
		if !matchesSecret(provided, trimmedKey) {
			httpx.Error(c, http.StatusUnauthorized, "UNAUTHORIZED", "invalid worker credentials", nil)
			c.Abort()
			return
		}
		c.Next()
	}
}

// RequireAuth protects dashboard/API routes when DASHBOARD_AUTH_SECRET is configured.
// When allowWorkerKey is true, valid X-Worker-Key headers are also accepted for worker config sync.
func RequireAuth(authSecret, workerKey string, allowWorkerKey bool) gin.HandlerFunc {
	trimmedSecret := strings.TrimSpace(authSecret)
	trimmedWorkerKey := strings.TrimSpace(workerKey)

	return func(c *gin.Context) {
		if trimmedSecret == "" {
			c.Next()
			return
		}
		if allowWorkerKey && matchesSecret(strings.TrimSpace(c.GetHeader(WorkerKeyHeader)), trimmedWorkerKey) {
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
		c.Set("auth_username", claims.Username)
		c.Next()
	}
}

func extractBearerOrQueryToken(c *gin.Context) string {
	authHeader := strings.TrimSpace(c.GetHeader("Authorization"))
	if len(authHeader) > 7 && strings.EqualFold(authHeader[:7], "Bearer ") {
		return strings.TrimSpace(authHeader[7:])
	}
	return strings.TrimSpace(c.Query("token"))
}
