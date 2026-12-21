package monitoring

import (
	"context"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"sync"
	"time"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/mem"
)

const workerStaleThreshold = 90 * time.Second

// WorkerTelemetry represents runtime and GPU health reported by a detector worker.
type WorkerTelemetry struct {
	WorkerID          string    `json:"worker_id"`
	Status            string    `json:"status"`
	LastSeenAt        time.Time `json:"last_seen_at"`
	ActiveCameras     int       `json:"active_cameras"`
	TotalEffectiveFPS float64   `json:"total_effective_fps"`
	GPUName           string    `json:"gpu_name,omitempty"`
	GPUUtilPct        *float64  `json:"gpu_util_pct,omitempty"`
	VRAMUsedMB        *float64  `json:"vram_used_mb,omitempty"`
	VRAMTotalMB       *float64  `json:"vram_total_mb,omitempty"`
	GPUTempC          *float64  `json:"gpu_temp_c,omitempty"`
}

// HostMetrics captures live CPU, RAM, and disk utilization on the backend host.
type HostMetrics struct {
	CPUUsagePct  float64 `json:"cpu_usage_pct"`
	RAMUsedMB    float64 `json:"ram_used_mb"`
	RAMTotalMB   float64 `json:"ram_total_mb"`
	RAMUsagePct  float64 `json:"ram_usage_pct"`
	DiskPath     string  `json:"disk_path"`
	DiskUsedGB   float64 `json:"disk_used_gb"`
	DiskTotalGB  float64 `json:"disk_total_gb"`
	DiskFreeGB   float64 `json:"disk_free_gb"`
	DiskUsagePct float64 `json:"disk_usage_pct"`
	Goroutines   int     `json:"goroutines"`
}

// SystemMetricsSnapshot is returned by GET /api/v1/system/metrics.
type SystemMetricsSnapshot struct {
	CollectedAt   time.Time         `json:"collected_at"`
	UptimeSeconds int64             `json:"uptime_seconds"`
	Host          HostMetrics       `json:"host"`
	Workers       []WorkerTelemetry `json:"workers"`
}

// Collector tracks in-memory worker telemetry and queries host resource utilization.
type Collector struct {
	startedAt time.Time
	diskPath  string

	mu      sync.RWMutex
	workers map[string]WorkerTelemetry
}

func NewCollector(diskPath string) *Collector {
	return &Collector{
		startedAt: time.Now().UTC(),
		diskPath:  diskPath,
		workers:   make(map[string]WorkerTelemetry),
	}
}

func (c *Collector) RecordWorker(entry WorkerTelemetry) {
	if entry.WorkerID == "" {
		return
	}
	if entry.LastSeenAt.IsZero() {
		entry.LastSeenAt = time.Now().UTC()
	}
	c.mu.Lock()
	c.workers[entry.WorkerID] = entry
	c.mu.Unlock()
}

func (c *Collector) Collect(ctx context.Context) SystemMetricsSnapshot {
	now := time.Now().UTC()
	host := HostMetrics{
		Goroutines: runtime.NumGoroutine(),
		DiskPath:   resolveExistingPath(c.diskPath),
	}

	if percents, err := cpu.PercentWithContext(ctx, 0, false); err == nil && len(percents) > 0 {
		host.CPUUsagePct = round1(percents[0])
	}
	if vm, err := mem.VirtualMemoryWithContext(ctx); err == nil && vm != nil {
		host.RAMUsedMB = round1(float64(vm.Used) / (1024 * 1024))
		host.RAMTotalMB = round1(float64(vm.Total) / (1024 * 1024))
		host.RAMUsagePct = round1(vm.UsedPercent)
	}
	if du, err := disk.UsageWithContext(ctx, host.DiskPath); err == nil && du != nil {
		const gb = 1024 * 1024 * 1024
		host.DiskUsedGB = round2(float64(du.Used) / gb)
		host.DiskTotalGB = round2(float64(du.Total) / gb)
		host.DiskFreeGB = round2(float64(du.Free) / gb)
		host.DiskUsagePct = round1(du.UsedPercent)
	}

	c.mu.RLock()
	workers := make([]WorkerTelemetry, 0, len(c.workers))
	for _, w := range c.workers {
		status := "online"
		if now.Sub(w.LastSeenAt) > workerStaleThreshold {
			status = "stale"
		}
		w.Status = status
		workers = append(workers, w)
	}
	c.mu.RUnlock()

	sort.Slice(workers, func(i, j int) bool {
		return workers[i].WorkerID < workers[j].WorkerID
	})

	return SystemMetricsSnapshot{
		CollectedAt:   now,
		UptimeSeconds: int64(now.Sub(c.startedAt).Seconds()),
		Host:          host,
		Workers:       workers,
	}
}

func resolveExistingPath(path string) string {
	if path != "" {
		if abs, err := filepath.Abs(path); err == nil {
			if _, statErr := os.Stat(abs); statErr == nil {
				return abs
			}
		}
	}
	if cwd, err := os.Getwd(); err == nil {
		return cwd
	}
	return "."
}

func round1(v float64) float64 {
	return math.Round(v*10) / 10
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}
