package middleware

import (
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/pkg/httpx"
)

// SecurityHeaders hardens all API responses against XSS, MIME sniffing, and clickjacking.
func SecurityHeaders() gin.HandlerFunc {
	return func(c *gin.Context) {
		h := c.Writer.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		c.Next()
	}
}

// MaxBodyBytes guards endpoints against oversized payload OOM/DoS attacks.
func MaxBodyBytes(maxBytes int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		if maxBytes > 0 && c.Request.Body != nil {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBytes)
		}
		c.Next()
	}
}

type ipBucket struct {
	tokens     float64
	lastRefill time.Time
}

// RateLimiter enforces per-IP token-bucket throttling with bounded memory cleanup.
type RateLimiter struct {
	ratePerSec float64
	burst      float64

	mu      sync.Mutex
	buckets map[string]*ipBucket
	lastGC  time.Time
}

func NewRateLimiter(requestsPerMinute int, burst int) *RateLimiter {
	if requestsPerMinute <= 0 {
		requestsPerMinute = 300
	}
	if burst <= 0 {
		burst = 30
	}
	return &RateLimiter{
		ratePerSec: float64(requestsPerMinute) / 60.0,
		burst:      float64(burst),
		buckets:    make(map[string]*ipBucket),
		lastGC:     time.Now(),
	}
}

func (rl *RateLimiter) Allow(key string, now time.Time) (bool, time.Duration) {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	if now.Sub(rl.lastGC) > 5*time.Minute {
		for k, b := range rl.buckets {
			if now.Sub(b.lastRefill) > 10*time.Minute {
				delete(rl.buckets, k)
			}
		}
		rl.lastGC = now
	}

	b, ok := rl.buckets[key]
	if !ok {
		rl.buckets[key] = &ipBucket{tokens: rl.burst - 1, lastRefill: now}
		return true, 0
	}

	elapsed := now.Sub(b.lastRefill).Seconds()
	if elapsed > 0 {
		b.tokens = min(rl.burst, b.tokens+elapsed*rl.ratePerSec)
		b.lastRefill = now
	}
	if b.tokens >= 1.0 {
		b.tokens -= 1.0
		return true, 0
	}
	waitSec := (1.0 - b.tokens) / rl.ratePerSec
	return false, time.Duration(waitSec*float64(time.Second)) + time.Second
}

func (rl *RateLimiter) Middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		key := c.ClientIP()
		allowed, retryAfter := rl.Allow(key, time.Now())
		if !allowed {
			retrySec := max(1, int(retryAfter.Seconds()))
			c.Writer.Header().Set("Retry-After", fmt.Sprintf("%d", retrySec))
			httpx.Error(
				c,
				http.StatusTooManyRequests,
				"RATE_LIMITED",
				fmt.Sprintf("too many requests; try again in %d seconds", retrySec),
				gin.H{"retry_after_seconds": retrySec},
			)
			c.Abort()
			return
		}
		c.Next()
	}
}

type loginAttemptState struct {
	failures    int
	lockedUntil time.Time
	lastSeen    time.Time
}

// LoginGuard blocks brute-force password guessing via temporary lockout after consecutive failures.
type LoginGuard struct {
	maxFailures int
	lockout     time.Duration

	mu       sync.Mutex
	attempts map[string]*loginAttemptState
}

func NewLoginGuard(maxFailures int, lockout time.Duration) *LoginGuard {
	if maxFailures <= 0 {
		maxFailures = 5
	}
	if lockout <= 0 {
		lockout = 15 * time.Minute
	}
	return &LoginGuard{
		maxFailures: maxFailures,
		lockout:     lockout,
		attempts:    make(map[string]*loginAttemptState),
	}
}

func loginGuardKey(ip, username string) string {
	return strings.TrimSpace(ip) + "|" + strings.ToLower(strings.TrimSpace(username))
}

func (g *LoginGuard) IsLocked(ip, username string, now time.Time) (bool, time.Duration) {
	g.mu.Lock()
	defer g.mu.Unlock()

	key := loginGuardKey(ip, username)
	st, ok := g.attempts[key]
	if !ok {
		return false, 0
	}
	if !st.lockedUntil.IsZero() && now.Before(st.lockedUntil) {
		return true, st.lockedUntil.Sub(now)
	}
	if !st.lockedUntil.IsZero() && !now.Before(st.lockedUntil) {
		delete(g.attempts, key)
	}
	return false, 0
}

func (g *LoginGuard) RecordFailure(ip, username string, now time.Time) {
	g.mu.Lock()
	defer g.mu.Unlock()

	// Opportunistic bound so credential stuffing across random usernames cannot grow RAM unbounded.
	if len(g.attempts) > 4096 {
		for k, v := range g.attempts {
			if now.Sub(v.lastSeen) > 30*time.Minute {
				delete(g.attempts, k)
			}
		}
	}

	key := loginGuardKey(ip, username)
	st, ok := g.attempts[key]
	if !ok {
		st = &loginAttemptState{}
		g.attempts[key] = st
	}
	st.failures++
	st.lastSeen = now
	if st.failures >= g.maxFailures {
		st.lockedUntil = now.Add(g.lockout)
	}
}

func (g *LoginGuard) RecordSuccess(ip, username string) {
	g.mu.Lock()
	delete(g.attempts, loginGuardKey(ip, username))
	g.mu.Unlock()
}
