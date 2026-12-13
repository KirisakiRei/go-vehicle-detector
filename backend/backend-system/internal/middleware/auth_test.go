package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestSessionTokenRoundTrip(t *testing.T) {
	token, _, err := SignSessionToken("super-secret", "admin", time.Hour)
	if err != nil {
		t.Fatalf("sign failed: %v", err)
	}
	claims, err := VerifySessionToken("super-secret", token, time.Now().UTC())
	if err != nil {
		t.Fatalf("verify failed: %v", err)
	}
	if claims.Username != "admin" {
		t.Fatalf("expected admin, got %s", claims.Username)
	}

	if _, err := VerifySessionToken("wrong-secret", token, time.Now().UTC()); err == nil {
		t.Fatalf("expected verification failure with wrong secret")
	}
	if _, err := VerifySessionToken("super-secret", token, time.Now().UTC().Add(2*time.Hour)); err == nil {
		t.Fatalf("expected expired token error")
	}
}

func TestRequireAuthAndWorkerKey(t *testing.T) {
	gin.SetMode(gin.TestMode)

	r := gin.New()
	r.GET("/admin", RequireAuth("dash-secret", "wk-secret", false), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})
	r.GET("/worker-or-admin", RequireAuth("dash-secret", "wk-secret", true), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})
	r.POST("/ingest", RequireWorkerKey("wk-secret"), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})

	// Unauthenticated request blocked.
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/admin", nil))
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", w.Code)
	}

	// Valid bearer token passes.
	token, _, _ := SignSessionToken("dash-secret", "admin", time.Hour)
	req := httptest.NewRequest(http.MethodGet, "/admin", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 with bearer token, got %d", w.Code)
	}

	// Worker key passes worker-allowed route & ingest, but not admin-only route.
	req = httptest.NewRequest(http.MethodGet, "/worker-or-admin", nil)
	req.Header.Set(WorkerKeyHeader, "wk-secret")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 with worker key on shared route, got %d", w.Code)
	}

	req = httptest.NewRequest(http.MethodPost, "/ingest", nil)
	req.Header.Set(WorkerKeyHeader, "wk-secret")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 on worker ingest, got %d", w.Code)
	}

	req = httptest.NewRequest(http.MethodGet, "/admin", nil)
	req.Header.Set(WorkerKeyHeader, "wk-secret")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on admin-only route with worker key, got %d", w.Code)
	}
}
