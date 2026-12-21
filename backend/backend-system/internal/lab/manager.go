package lab

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/pkg/apperror"
)

var (
	allowedVideoExts = map[string]bool{
		".mp4": true,
		".mov": true,
		".mkv": true,
		".avi": true,
	}
	safeFilenameRe = regexp.MustCompile(`[^a-zA-Z0-9._-]+`)
	slugRe         = regexp.MustCompile(`[^a-z0-9]+`)
)

type VideoAsset struct {
	Source     string    `json:"source"` // "raw-footage" | "uploaded"
	Name       string    `json:"name"`
	SizeBytes  int64     `json:"size_bytes"`
	ModifiedAt time.Time `json:"modified_at"`
	StreamURL  string    `json:"stream_url"`
}

type StartRunRequest struct {
	VideoSource         string                   `json:"video_source" binding:"required,oneof=raw-footage uploaded"`
	VideoName           string                   `json:"video_name" binding:"required,min=1,max=255"`
	GateName            string                   `json:"gate_name" binding:"required,min=2,max=80"`
	GateType            string                   `json:"gate_type" binding:"required,oneof=four_wheeler motorcycle mixed"`
	TargetFPS           float64                  `json:"target_fps" binding:"omitempty,gt=0,lte=60"`
	ConfidenceThreshold float64                  `json:"confidence_threshold" binding:"omitempty,gt=0,lt=1"`
	MinTrackFrames      int                      `json:"min_track_frames" binding:"omitempty,min=1,max=60"`
	TrackBufferSeconds  float64                  `json:"track_buffer_seconds" binding:"omitempty,gte=1,lte=30"`
	StartSeconds        *float64                 `json:"start_seconds" binding:"omitempty,gte=0"`
	EndSeconds          *float64                 `json:"end_seconds" binding:"omitempty,gt=0"`
	GenerateDebugVideo  *bool                    `json:"generate_debug_video"`
	ROIPolygon          []dto.NormalizedPointDTO `json:"roi_polygon"`
	CountingZone        dto.CountingZoneDTO      `json:"counting_zone" binding:"required"`
}

type RunProgress struct {
	Status          string         `json:"status"`
	FramesProcessed int            `json:"frames_processed"`
	TotalFrames     int            `json:"total_frames"`
	Percent         float64        `json:"percent"`
	CountIn         int            `json:"count_in"`
	CountOut        int            `json:"count_out"`
	CountsByLane    map[string]int `json:"counts_by_lane,omitempty"`
}

type RunEvent struct {
	EventID               string   `json:"event_id"`
	SiteID                string   `json:"site_id"`
	CameraID              string   `json:"camera_id"`
	GateType              string   `json:"gate_type"`
	VehicleType           string   `json:"vehicle_type"`
	Direction             string   `json:"direction"`
	TrackID               int      `json:"track_id"`
	Confidence            float64  `json:"confidence"`
	CrossedAt             string   `json:"crossed_at"`
	SnapshotPath          *string  `json:"snapshot_path"`
	SnapshotURL           *string  `json:"snapshot_url,omitempty"`
	LaneCode              *string  `json:"lane_code,omitempty"`
	LaneLabel             *string  `json:"lane_label,omitempty"`
	VideoTimestampSeconds *float64 `json:"video_timestamp_seconds,omitempty"`
}

type RunSummary struct {
	FramesProcessed     int                       `json:"frames_processed"`
	CountIn             int                       `json:"count_in"`
	CountOut            int                       `json:"count_out"`
	CountsByVehicleType map[string]map[string]int `json:"counts_by_vehicle_type"`
	CountsByLane        map[string]int            `json:"counts_by_lane"`
	TotalEvents         int                       `json:"total_events"`
}

type RunRecord struct {
	RunID              string                   `json:"run_id"`
	Status             string                   `json:"status"` // queued | running | completed | failed | cancelled
	VideoSource        string                   `json:"video_source"`
	VideoName          string                   `json:"video_name"`
	GateName           string                   `json:"gate_name"`
	GateType           string                   `json:"gate_type"`
	TargetFPS          float64                  `json:"target_fps"`
	Confidence         float64                  `json:"confidence_threshold"`
	MinTrackFrames     int                      `json:"min_track_frames"`
	TrackBufferSeconds float64                  `json:"track_buffer_seconds"`
	StartSeconds       *float64                 `json:"start_seconds,omitempty"`
	EndSeconds         *float64                 `json:"end_seconds,omitempty"`
	GenerateDebugVideo bool                     `json:"generate_debug_video"`
	ROIPolygon         []dto.NormalizedPointDTO `json:"roi_polygon"`
	CountingZone       dto.CountingZoneDTO      `json:"counting_zone"`
	CreatedAt          time.Time                `json:"created_at"`
	StartedAt          *time.Time               `json:"started_at,omitempty"`
	CompletedAt        *time.Time               `json:"completed_at,omitempty"`
	ErrorMessage       string                   `json:"error_message,omitempty"`
	DebugVideoURL      *string                  `json:"debug_video_url,omitempty"`
	Progress           RunProgress              `json:"progress"`
	Summary            *RunSummary              `json:"summary,omitempty"`
	Events             []RunEvent               `json:"events,omitempty"`
}

type Manager struct {
	labDir          string
	rawFootageDir   string
	detectorWorkDir string
	workerBin       string
	logger          *slog.Logger

	gpuSem  chan struct{}
	mu      sync.Mutex
	cancels map[string]context.CancelFunc
}

func NewManager(
	labDir string,
	rawFootageDir string,
	detectorWorkDir string,
	workerBin string,
	logger *slog.Logger,
) *Manager {
	if logger == nil {
		logger = slog.Default()
	}
	absLab, _ := filepath.Abs(labDir)
	absRaw, _ := filepath.Abs(rawFootageDir)
	absDet, _ := filepath.Abs(detectorWorkDir)
	resolvedBin := strings.TrimSpace(workerBin)
	if resolvedBin == "" {
		if runtime.GOOS == "windows" {
			resolvedBin = filepath.Join(absDet, ".venv", "Scripts", "detector-worker.exe")
		} else {
			resolvedBin = filepath.Join(absDet, ".venv", "bin", "detector-worker")
		}
	}
	return &Manager{
		labDir:          absLab,
		rawFootageDir:   absRaw,
		detectorWorkDir: absDet,
		workerBin:       resolvedBin,
		logger:          logger,
		gpuSem:          make(chan struct{}, 1),
		cancels:         make(map[string]context.CancelFunc),
	}
}

func (m *Manager) WithMaxConcurrentRuns(limit int) *Manager {
	if limit < 1 {
		limit = 1
	}
	if limit > 8 {
		limit = 8
	}
	m.gpuSem = make(chan struct{}, limit)
	return m
}

func (m *Manager) uploadedVideosDir() string {
	return filepath.Join(m.labDir, "videos")
}

func (m *Manager) runsDir() string {
	return filepath.Join(m.labDir, "runs")
}

func (m *Manager) runDir(runID string) (string, error) {
	if _, err := uuid.Parse(runID); err != nil {
		return "", apperror.NewBadRequest("invalid run_id", nil)
	}
	return filepath.Join(m.runsDir(), runID), nil
}

func (m *Manager) ListVideos() ([]VideoAsset, error) {
	out := make([]VideoAsset, 0)
	sources := []struct {
		name string
		dir  string
	}{
		{name: "raw-footage", dir: m.rawFootageDir},
		{name: "uploaded", dir: m.uploadedVideosDir()},
	}
	for _, src := range sources {
		entries, err := os.ReadDir(src.dir)
		if err != nil {
			if os.IsNotExist(err) {
				continue
			}
			return nil, fmt.Errorf("read %s dir: %w", src.name, err)
		}
		for _, entry := range entries {
			if entry.IsDir() {
				continue
			}
			ext := strings.ToLower(filepath.Ext(entry.Name()))
			if !allowedVideoExts[ext] {
				continue
			}
			info, statErr := entry.Info()
			if statErr != nil {
				continue
			}
			out = append(out, VideoAsset{
				Source:     src.name,
				Name:       entry.Name(),
				SizeBytes:  info.Size(),
				ModifiedAt: info.ModTime().UTC(),
				StreamURL:  fmt.Sprintf("/api/v1/lab/videos/%s/%s", src.name, entry.Name()),
			})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Source != out[j].Source {
			return out[i].Source < out[j].Source
		}
		return out[i].ModifiedAt.After(out[j].ModifiedAt)
	})
	return out, nil
}

func (m *Manager) SaveUploadedVideo(originalName string, r io.Reader) (VideoAsset, error) {
	ext := strings.ToLower(filepath.Ext(originalName))
	if !allowedVideoExts[ext] {
		return VideoAsset{}, apperror.NewBadRequest("unsupported video format; upload .mp4, .mov, .mkv, or .avi", nil)
	}
	base := strings.TrimSuffix(filepath.Base(originalName), filepath.Ext(originalName))
	cleanBase := strings.Trim(safeFilenameRe.ReplaceAllString(base, "_"), "._-")
	if cleanBase == "" {
		cleanBase = "sample"
	}
	if len(cleanBase) > 80 {
		cleanBase = cleanBase[:80]
	}
	finalName := fmt.Sprintf("%s_%s%s", cleanBase, time.Now().UTC().Format("20060102_150405"), ext)

	dir := m.uploadedVideosDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return VideoAsset{}, fmt.Errorf("create upload dir: %w", err)
	}
	dstPath := filepath.Join(dir, finalName)
	tmpPath := dstPath + ".part"

	outFile, err := os.Create(tmpPath)
	if err != nil {
		return VideoAsset{}, fmt.Errorf("create temp video file: %w", err)
	}
	written, copyErr := io.Copy(outFile, r)
	closeErr := outFile.Close()
	if copyErr != nil || closeErr != nil {
		_ = os.Remove(tmpPath)
		if copyErr != nil {
			return VideoAsset{}, fmt.Errorf("write uploaded video: %w", copyErr)
		}
		return VideoAsset{}, fmt.Errorf("close uploaded video: %w", closeErr)
	}
	if written == 0 {
		_ = os.Remove(tmpPath)
		return VideoAsset{}, apperror.NewBadRequest("uploaded video file is empty", nil)
	}
	if err := os.Rename(tmpPath, dstPath); err != nil {
		_ = os.Remove(tmpPath)
		return VideoAsset{}, fmt.Errorf("finalize uploaded video: %w", err)
	}
	info, err := os.Stat(dstPath)
	if err != nil {
		return VideoAsset{}, err
	}
	return VideoAsset{
		Source:     "uploaded",
		Name:       finalName,
		SizeBytes:  info.Size(),
		ModifiedAt: info.ModTime().UTC(),
		StreamURL:  fmt.Sprintf("/api/v1/lab/videos/uploaded/%s", finalName),
	}, nil
}

func (m *Manager) ResolveVideoPath(source, name string) (string, error) {
	var baseDir string
	switch source {
	case "raw-footage":
		baseDir = m.rawFootageDir
	case "uploaded":
		baseDir = m.uploadedVideosDir()
	default:
		return "", apperror.NewBadRequest("invalid video source", nil)
	}
	if strings.ContainsAny(name, `/\`) || name == "" || name == "." || name == ".." {
		return "", apperror.NewBadRequest("invalid video filename", nil)
	}
	resolved, err := ResolveSafeSubpath(baseDir, name)
	if err != nil {
		return "", err
	}
	info, statErr := os.Stat(resolved)
	if statErr != nil || info.IsDir() {
		return "", apperror.NewNotFound("video file not found")
	}
	return resolved, nil
}

func (m *Manager) DeleteUploadedVideo(name string) error {
	resolved, err := m.ResolveVideoPath("uploaded", name)
	if err != nil {
		return err
	}
	if err := os.Remove(resolved); err != nil {
		return fmt.Errorf("delete uploaded video: %w", err)
	}
	return nil
}

func (m *Manager) StartRun(req StartRunRequest) (RunRecord, error) {
	videoPath, err := m.ResolveVideoPath(req.VideoSource, req.VideoName)
	if err != nil {
		return RunRecord{}, err
	}
	if err := dto.ValidateROIPolygon(req.ROIPolygon); err != nil {
		return RunRecord{}, apperror.NewBadRequest(err.Error(), nil)
	}
	if err := dto.ValidateCountingZone(req.CountingZone); err != nil {
		return RunRecord{}, apperror.NewBadRequest(err.Error(), nil)
	}
	if req.StartSeconds != nil && req.EndSeconds != nil && *req.EndSeconds <= *req.StartSeconds {
		return RunRecord{}, apperror.NewBadRequest("end_seconds must be greater than start_seconds", nil)
	}

	targetFPS := req.TargetFPS
	if targetFPS <= 0 {
		targetFPS = 15
	}
	conf := req.ConfidenceThreshold
	if conf <= 0 {
		conf = 0.35
	}
	minFrames := req.MinTrackFrames
	if minFrames <= 0 {
		minFrames = 4
	}
	trackBuf := req.TrackBufferSeconds
	if trackBuf <= 0 {
		trackBuf = 6
	}
	genDebug := true
	if req.GenerateDebugVideo != nil {
		genDebug = *req.GenerateDebugVideo
	}

	runID := uuid.NewString()
	dir := filepath.Join(m.runsDir(), runID)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return RunRecord{}, fmt.Errorf("create lab run dir: %w", err)
	}

	gateSlug := slugify(req.GateName, "lab-gate")
	cameraCode := "lab-" + gateSlug

	// Write YAML-compatible JSON config consumed by `detector-worker run-video`.
	workerCfg := map[string]any{
		"cameras": []map[string]any{
			{
				"camera_id":            cameraCode,
				"site_id":              "video-lab",
				"config_version":       1,
				"gate_type":            req.GateType,
				"target_fps":           targetFPS,
				"confidence_threshold": conf,
				"min_track_frames":     minFrames,
				"track_buffer_seconds": trackBuf,
				"count_ttl_seconds":    180.0,
				"roi_polygon":          req.ROIPolygon,
				"counting_zone":        req.CountingZone,
			},
		},
	}
	cfgBytes, err := json.MarshalIndent(workerCfg, "", "  ")
	if err != nil {
		return RunRecord{}, fmt.Errorf("marshal lab config: %w", err)
	}
	configPath := filepath.Join(dir, "config.yaml")
	if err := os.WriteFile(configPath, cfgBytes, 0o644); err != nil {
		return RunRecord{}, fmt.Errorf("write lab config: %w", err)
	}

	record := RunRecord{
		RunID:              runID,
		Status:             "queued",
		VideoSource:        req.VideoSource,
		VideoName:          req.VideoName,
		GateName:           strings.TrimSpace(req.GateName),
		GateType:           req.GateType,
		TargetFPS:          targetFPS,
		Confidence:         conf,
		MinTrackFrames:     minFrames,
		TrackBufferSeconds: trackBuf,
		StartSeconds:       req.StartSeconds,
		EndSeconds:         req.EndSeconds,
		GenerateDebugVideo: genDebug,
		ROIPolygon:         req.ROIPolygon,
		CountingZone:       req.CountingZone,
		CreatedAt:          time.Now().UTC(),
		Progress: RunProgress{
			Status:       "queued",
			CountsByLane: make(map[string]int),
		},
	}
	if err := writeJSONAtomic(filepath.Join(dir, "meta.json"), record); err != nil {
		return RunRecord{}, fmt.Errorf("write lab run meta: %w", err)
	}

	runCtx, cancel := context.WithCancel(context.Background())
	m.mu.Lock()
	m.cancels[runID] = cancel
	m.mu.Unlock()

	go m.executeRun(runCtx, record, dir, configPath, videoPath, cameraCode, gateSlug)
	return record, nil
}

func (m *Manager) executeRun(
	ctx context.Context,
	record RunRecord,
	dir string,
	configPath string,
	videoPath string,
	cameraCode string,
	gateSlug string,
) {
	defer func() {
		m.mu.Lock()
		if cancel, ok := m.cancels[record.RunID]; ok {
			cancel()
			delete(m.cancels, record.RunID)
		}
		m.mu.Unlock()
	}()

	// Queue cleanly until GPU slot is available or run is cancelled.
	select {
	case m.gpuSem <- struct{}{}:
		defer func() { <-m.gpuSem }()
	case <-ctx.Done():
		now := time.Now().UTC()
		record.Status = "cancelled"
		record.CompletedAt = &now
		record.Progress.Status = "cancelled"
		_ = writeJSONAtomic(filepath.Join(dir, "meta.json"), record)
		return
	}

	now := time.Now().UTC()
	record.Status = "running"
	record.StartedAt = &now
	record.Progress.Status = "running"
	_ = writeJSONAtomic(filepath.Join(dir, "meta.json"), record)

	snapshotsDir := filepath.Join(dir, "snapshots")
	eventsPath := filepath.Join(dir, "events.json")
	progressPath := filepath.Join(dir, "progress.json")
	debugPath := filepath.Join(dir, "annotated.mp4")

	args := []string{
		"run-video",
		"--config", configPath,
		"--camera-id", cameraCode,
		"--source", videoPath,
		"--device", "auto",
		"--snapshots-dir", snapshotsDir,
		"--gate-name", gateSlug,
		"--events-output", eventsPath,
		"--progress-output", progressPath,
	}
	if record.GenerateDebugVideo {
		args = append(args, "--debug-output", debugPath, "--watermark", "Go-Detector Video Lab")
	}
	if record.StartSeconds != nil {
		args = append(args, "--start-sec", strconv.FormatFloat(*record.StartSeconds, 'f', 2, 64))
	}
	if record.EndSeconds != nil {
		args = append(args, "--end-sec", strconv.FormatFloat(*record.EndSeconds, 'f', 2, 64))
	}

	cmd := exec.CommandContext(ctx, m.workerBin, args...)
	cmd.Dir = m.detectorWorkDir

	stdoutBytes, runErr := cmd.CombinedOutput()
	_ = os.WriteFile(filepath.Join(dir, "run.log"), stdoutBytes, 0o644)

	finished := time.Now().UTC()
	record.CompletedAt = &finished

	if errors.Is(ctx.Err(), context.Canceled) {
		record.Status = "cancelled"
		record.Progress.Status = "cancelled"
		_ = writeJSONAtomic(filepath.Join(dir, "meta.json"), record)
		return
	}
	if runErr != nil {
		record.Status = "failed"
		record.Progress.Status = "failed"
		record.ErrorMessage = summarizeCommandError(runErr, stdoutBytes)
		m.logger.Error("video lab run failed", "run_id", record.RunID, "error", record.ErrorMessage)
		_ = writeJSONAtomic(filepath.Join(dir, "meta.json"), record)
		return
	}

	var summary RunSummary
	if parsed, ok := parseTrailingJSONSummary(stdoutBytes); ok {
		summary = parsed
	}
	if record.GenerateDebugVideo {
		if info, statErr := os.Stat(debugPath); statErr == nil && info.Size() > 0 {
			url := fmt.Sprintf("/api/v1/lab/runs/%s/files/annotated.mp4", record.RunID)
			record.DebugVideoURL = &url
		}
	}
	record.Summary = &summary
	record.Status = "completed"
	record.Progress = RunProgress{
		Status:          "completed",
		FramesProcessed: summary.FramesProcessed,
		TotalFrames:     summary.FramesProcessed,
		Percent:         100,
		CountIn:         summary.CountIn,
		CountOut:        summary.CountOut,
		CountsByLane:    summary.CountsByLane,
	}
	_ = writeJSONAtomic(filepath.Join(dir, "meta.json"), record)
}

func (m *Manager) ListRuns() ([]RunRecord, error) {
	entries, err := os.ReadDir(m.runsDir())
	if err != nil {
		if os.IsNotExist(err) {
			return []RunRecord{}, nil
		}
		return nil, fmt.Errorf("read lab runs dir: %w", err)
	}
	out := make([]RunRecord, 0, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		rec, loadErr := m.loadRun(entry.Name(), false)
		if loadErr != nil {
			continue
		}
		out = append(out, rec)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out, nil
}

func (m *Manager) GetRun(runID string) (RunRecord, error) {
	return m.loadRun(runID, true)
}

func (m *Manager) loadRun(runID string, includeEvents bool) (RunRecord, error) {
	dir, err := m.runDir(runID)
	if err != nil {
		return RunRecord{}, err
	}
	raw, err := os.ReadFile(filepath.Join(dir, "meta.json"))
	if err != nil {
		if os.IsNotExist(err) {
			return RunRecord{}, apperror.NewNotFound("lab run not found")
		}
		return RunRecord{}, fmt.Errorf("read run meta: %w", err)
	}
	var rec RunRecord
	if err := json.Unmarshal(raw, &rec); err != nil {
		return RunRecord{}, fmt.Errorf("decode run meta: %w", err)
	}

	// Merge live progress.json while running so the UI gets smooth realtime updates.
	if rec.Status == "running" {
		if progBytes, pErr := os.ReadFile(filepath.Join(dir, "progress.json")); pErr == nil {
			var prog RunProgress
			if json.Unmarshal(progBytes, &prog) == nil {
				rec.Progress = prog
			}
		}
	}

	if includeEvents {
		if evBytes, eErr := os.ReadFile(filepath.Join(dir, "events.json")); eErr == nil {
			var events []RunEvent
			if json.Unmarshal(evBytes, &events) == nil {
				for i := range events {
					if events[i].SnapshotPath != nil && strings.TrimSpace(*events[i].SnapshotPath) != "" {
						cleanRel := strings.TrimLeft(filepath.ToSlash(*events[i].SnapshotPath), "/")
						url := fmt.Sprintf("/api/v1/lab/runs/%s/files/snapshots/%s", rec.RunID, cleanRel)
						events[i].SnapshotURL = &url
					}
				}
				rec.Events = events
			}
		}
		if rec.Events == nil {
			rec.Events = []RunEvent{}
		}
	}
	return rec, nil
}

func (m *Manager) CancelRun(runID string) (RunRecord, error) {
	if _, err := m.runDir(runID); err != nil {
		return RunRecord{}, err
	}
	m.mu.Lock()
	cancel, active := m.cancels[runID]
	m.mu.Unlock()
	if active {
		cancel()
	}
	return m.GetRun(runID)
}

func (m *Manager) DeleteRun(runID string) error {
	dir, err := m.runDir(runID)
	if err != nil {
		return err
	}
	m.mu.Lock()
	cancel, active := m.cancels[runID]
	m.mu.Unlock()
	if active {
		cancel()
		time.Sleep(150 * time.Millisecond)
	}
	if _, statErr := os.Stat(dir); os.IsNotExist(statErr) {
		return apperror.NewNotFound("lab run not found")
	}
	if err := os.RemoveAll(dir); err != nil {
		return fmt.Errorf("remove lab run dir: %w", err)
	}
	return nil
}

func (m *Manager) ResolveRunFile(runID, relPath string) (string, error) {
	dir, err := m.runDir(runID)
	if err != nil {
		return "", err
	}
	resolved, err := ResolveSafeSubpath(dir, relPath)
	if err != nil {
		return "", err
	}
	info, statErr := os.Stat(resolved)
	if statErr != nil || info.IsDir() {
		return "", apperror.NewNotFound("file not found")
	}
	return resolved, nil
}

// ResolveSafeSubpath joins relPath under baseDir and blocks path traversal outside baseDir.
func ResolveSafeSubpath(baseDir, relPath string) (string, error) {
	cleanRel := filepath.Clean(strings.TrimLeft(filepath.FromSlash(relPath), `/\`))
	if cleanRel == "" || cleanRel == "." || strings.HasPrefix(cleanRel, "..") || filepath.IsAbs(cleanRel) {
		return "", apperror.NewBadRequest("invalid file path", nil)
	}
	absBase, err := filepath.Abs(baseDir)
	if err != nil {
		return "", fmt.Errorf("resolve base dir: %w", err)
	}
	absTarget, err := filepath.Abs(filepath.Join(absBase, cleanRel))
	if err != nil {
		return "", fmt.Errorf("resolve target path: %w", err)
	}
	prefix := absBase + string(filepath.Separator)
	if !strings.HasPrefix(absTarget, prefix) {
		return "", apperror.NewBadRequest("path escapes allowed directory", nil)
	}
	return absTarget, nil
}

func writeJSONAtomic(path string, value any) error {
	raw, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return err
	}
	// Retry briefly on Windows where concurrent readers can momentarily hold the target file.
	var renameErr error
	for attempt := 0; attempt < 8; attempt++ {
		renameErr = os.Rename(tmp, path)
		if renameErr == nil {
			return nil
		}
		time.Sleep(time.Duration(attempt+1) * 15 * time.Millisecond)
	}
	_ = os.Remove(tmp)
	if writeErr := os.WriteFile(path, raw, 0o644); writeErr == nil {
		return nil
	}
	return renameErr
}

func slugify(raw, fallback string) string {
	s := strings.Trim(slugRe.ReplaceAllString(strings.ToLower(strings.TrimSpace(raw)), "-"), "-")
	if s == "" {
		return fallback
	}
	if len(s) > 48 {
		return s[:48]
	}
	return s
}

func parseTrailingJSONSummary(output []byte) (RunSummary, bool) {
	// detector-worker prints a pretty-printed JSON summary at the end of stdout.
	text := strings.TrimSpace(string(output))
	idx := strings.LastIndex(text, "\n{")
	var candidate string
	if idx >= 0 {
		candidate = strings.TrimSpace(text[idx+1:])
	} else if strings.HasPrefix(text, "{") {
		candidate = text
	} else {
		return RunSummary{}, false
	}
	var summary RunSummary
	if err := json.Unmarshal([]byte(candidate), &summary); err != nil {
		return RunSummary{}, false
	}
	return summary, true
}

func summarizeCommandError(runErr error, output []byte) string {
	lines := strings.Split(strings.TrimSpace(string(output)), "\n")
	if len(lines) > 0 {
		last := strings.TrimSpace(lines[len(lines)-1])
		if last != "" {
			if len(last) > 240 {
				last = last[:240]
			}
			return last
		}
	}
	return runErr.Error()
}
