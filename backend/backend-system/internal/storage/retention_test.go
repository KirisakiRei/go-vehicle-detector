package storage

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestPruneExpiredFilesAndSubdirs(t *testing.T) {
	root := t.TempDir()
	now := time.Now()
	oldTime := now.Add(-40 * 24 * time.Hour)
	freshTime := now.Add(-2 * 24 * time.Hour)

	snapDir := filepath.Join(root, "snapshots")
	oldSnap := filepath.Join(snapDir, "gate-a", "2026", "01", "old.jpg")
	freshSnap := filepath.Join(snapDir, "gate-a", "2026", "12", "fresh.jpg")
	if err := os.MkdirAll(filepath.Dir(oldSnap), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(freshSnap), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(oldSnap, []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(freshSnap, []byte("fresh"), 0o644); err != nil {
		t.Fatal(err)
	}
	_ = os.Chtimes(oldSnap, oldTime, oldTime)
	_ = os.Chtimes(freshSnap, freshTime, freshTime)

	removedFiles := PruneExpiredFiles(snapDir, 30*24*time.Hour, now)
	if removedFiles != 1 {
		t.Fatalf("expected 1 removed file, got %d", removedFiles)
	}
	if _, err := os.Stat(oldSnap); !os.IsNotExist(err) {
		t.Fatalf("expected old snapshot to be removed")
	}
	if _, err := os.Stat(freshSnap); err != nil {
		t.Fatalf("expected fresh snapshot to remain: %v", err)
	}

	runsDir := filepath.Join(root, "runs")
	oldRun := filepath.Join(runsDir, "run-old")
	freshRun := filepath.Join(runsDir, "run-fresh")
	_ = os.MkdirAll(oldRun, 0o755)
	_ = os.MkdirAll(freshRun, 0o755)
	_ = os.Chtimes(oldRun, oldTime, oldTime)
	_ = os.Chtimes(freshRun, freshTime, freshTime)

	removedRuns := PruneExpiredSubdirs(runsDir, 14*24*time.Hour, now)
	if removedRuns != 1 {
		t.Fatalf("expected 1 removed lab run, got %d", removedRuns)
	}
	if _, err := os.Stat(oldRun); !os.IsNotExist(err) {
		t.Fatalf("expected old lab run to be removed")
	}
	if _, err := os.Stat(freshRun); err != nil {
		t.Fatalf("expected fresh lab run to remain: %v", err)
	}
}
