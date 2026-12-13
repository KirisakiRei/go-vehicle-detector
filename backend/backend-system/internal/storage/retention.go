package storage

import (
	"context"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"time"
)

// StartRetentionCleaner runs a periodic disk cleanup loop for expired snapshots and Video Lab runs.
// Setting a retentionDays value <= 0 disables cleanup for that target.
func StartRetentionCleaner(
	ctx context.Context,
	logger *slog.Logger,
	snapshotsDir string,
	snapshotRetentionDays int,
	labRunsDir string,
	labRunRetentionDays int,
) {
	if snapshotRetentionDays <= 0 && labRunRetentionDays <= 0 {
		return
	}
	if logger == nil {
		logger = slog.Default()
	}

	runOnce := func() {
		now := time.Now()
		if snapshotRetentionDays > 0 && snapshotsDir != "" {
			removed := PruneExpiredFiles(snapshotsDir, time.Duration(snapshotRetentionDays)*24*time.Hour, now)
			if removed > 0 {
				logger.Info("pruned expired snapshots", "removed_files", removed, "retention_days", snapshotRetentionDays)
			}
		}
		if labRunRetentionDays > 0 && labRunsDir != "" {
			removed := PruneExpiredSubdirs(labRunsDir, time.Duration(labRunRetentionDays)*24*time.Hour, now)
			if removed > 0 {
				logger.Info("pruned expired lab runs", "removed_runs", removed, "retention_days", labRunRetentionDays)
			}
		}
	}

	go func() {
		runOnce()
		ticker := time.NewTicker(12 * time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				runOnce()
			}
		}
	}()
}

// PruneExpiredFiles removes files older than maxAge inside rootDir and cleans empty child folders.
func PruneExpiredFiles(rootDir string, maxAge time.Duration, now time.Time) int {
	info, err := os.Stat(rootDir)
	if err != nil || !info.IsDir() {
		return 0
	}

	cutoff := now.Add(-maxAge)
	removed := 0
	var dirs []string

	_ = filepath.WalkDir(rootDir, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		if d.IsDir() {
			if path != rootDir {
				dirs = append(dirs, path)
			}
			return nil
		}
		fi, statErr := d.Info()
		if statErr != nil {
			return nil
		}
		if fi.ModTime().Before(cutoff) {
			if rmErr := os.Remove(path); rmErr == nil {
				removed++
			}
		}
		return nil
	})

	// Remove empty date folders bottom-up without ever deleting rootDir.
	for i := len(dirs) - 1; i >= 0; i-- {
		entries, readErr := os.ReadDir(dirs[i])
		if readErr == nil && len(entries) == 0 {
			_ = os.Remove(dirs[i])
		}
	}
	return removed
}

// PruneExpiredSubdirs removes top-level run folders older than maxAge inside rootDir.
func PruneExpiredSubdirs(rootDir string, maxAge time.Duration, now time.Time) int {
	entries, err := os.ReadDir(rootDir)
	if err != nil {
		return 0
	}

	cutoff := now.Add(-maxAge)
	removed := 0
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		fi, statErr := entry.Info()
		if statErr != nil {
			continue
		}
		if fi.ModTime().Before(cutoff) {
			if rmErr := os.RemoveAll(filepath.Join(rootDir, entry.Name())); rmErr == nil {
				removed++
			}
		}
	}
	return removed
}
