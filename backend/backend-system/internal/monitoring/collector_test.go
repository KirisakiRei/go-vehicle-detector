package monitoring

import (
	"context"
	"testing"
	"time"
)

func TestCollector_RecordsWorkerAndCollectsHostMetrics(t *testing.T) {
	collector := NewCollector(t.TempDir())
	gpuUtil := 47.5
	vramUsed := 2150.0
	vramTotal := 6144.0
	tempC := 64.0

	collector.RecordWorker(WorkerTelemetry{
		WorkerID:          "worker-gpu-01",
		LastSeenAt:        time.Now().UTC(),
		ActiveCameras:     8,
		TotalEffectiveFPS: 96.4,
		GPUName:           "RTX 3050",
		GPUUtilPct:        &gpuUtil,
		VRAMUsedMB:        &vramUsed,
		VRAMTotalMB:       &vramTotal,
		GPUTempC:          &tempC,
	})
	collector.RecordWorker(WorkerTelemetry{
		WorkerID:      "worker-stale",
		LastSeenAt:    time.Now().UTC().Add(-5 * time.Minute),
		ActiveCameras: 4,
	})

	snap := collector.Collect(context.Background())
	if snap.Host.RAMTotalMB <= 0 {
		t.Fatalf("expected positive RAM total, got %v", snap.Host.RAMTotalMB)
	}
	if snap.Host.DiskTotalGB <= 0 {
		t.Fatalf("expected positive disk total, got %v", snap.Host.DiskTotalGB)
	}
	if len(snap.Workers) != 2 {
		t.Fatalf("expected 2 workers, got %d", len(snap.Workers))
	}
	if snap.Workers[0].WorkerID != "worker-gpu-01" || snap.Workers[0].Status != "online" {
		t.Fatalf("unexpected worker[0]: %+v", snap.Workers[0])
	}
	if snap.Workers[1].WorkerID != "worker-stale" || snap.Workers[1].Status != "stale" {
		t.Fatalf("expected worker-stale to be marked stale, got %+v", snap.Workers[1])
	}
}
