package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestRateLimiterBlocksBurstOverflow(t *testing.T) {
	rl := NewRateLimiter(60, 2)
	now := time.Now()

	if ok, _ := rl.Allow("10.0.0.1", now); !ok {
		t.Fatal("expected request 1 allowed")
	}
	if ok, _ := rl.Allow("10.0.0.1", now); !ok {
		t.Fatal("expected request 2 allowed")
	}
	if ok, retry := rl.Allow("10.0.0.1", now); ok || retry <= 0 {
		t.Fatalf("expected request 3 blocked with positive retry, got ok=%v retry=%v", ok, retry)
	}
	// After 2 seconds, token refills.
	if ok, _ := rl.Allow("10.0.0.1", now.Add(2*time.Second)); !ok {
		t.Fatal("expected request after refill allowed")
	}
}

func TestLoginGuardLockoutAndReset(t *testing.T) {
	guard := NewLoginGuard(3, 10*time.Minute)
	now := time.Date(2026, 12, 13, 12, 0, 0, 0, time.UTC)

	for range 3 {
		guard.RecordFailure("192.168.1.10", "admin", now)
	}
	locked, rem := guard.IsLocked("192.168.1.10", "admin", now.Add(time.Minute))
	if !locked || rem <= 0 {
		t.Fatalf("expected locked=true, got locked=%v rem=%v", locked, rem)
	}
	// Expires after lockout window.
	if locked, _ := guard.IsLocked("192.168.1.10", "admin", now.Add(11*time.Minute)); locked {
		t.Fatal("expected lockout expired")
	}

	guard.RecordFailure("192.168.1.10", "operator", now)
	guard.RecordSuccess("192.168.1.10", "operator")
	if locked, _ := guard.IsLocked("192.168.1.10", "operator", now); locked {
		t.Fatal("expected reset after success")
	}
}

func TestSecurityHeadersMiddleware(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(SecurityHeaders())
	r.GET("/ping", func(c *gin.Context) { c.Status(http.StatusOK) })

	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/ping", nil))
	if w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("missing nosniff header")
	}
	if w.Header().Get("X-Frame-Options") != "DENY" {
		t.Fatalf("missing X-Frame-Options header")
	}
}
