package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"go-detector/backend-system/internal/attestation"
	"go-detector/backend-system/internal/config"
	"go-detector/backend-system/internal/router"
	"go-detector/backend-system/internal/storage"
	"go-detector/backend-system/pkg/logx"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		panic("load config: " + err.Error())
	}

	logger := logx.NewLogger(cfg.AppEnv)
	nodeID := attestation.ComputeFingerprint(cfg.NodeHardwareID)
	if err := attestation.Verify(
		cfg.NodeVerifyPubKey,
		cfg.NodeSignature,
		cfg.NodeSignatureFile,
		nodeID,
		time.Now().UTC(),
	); err != nil {
		logger.Error("runtime environment verification failed", "error", err)
		os.Exit(1)
	}

	db, err := config.OpenDatabase(cfg)
	if err != nil {
		logger.Error("database connection failed", "error", err)
		os.Exit(1)
	}

	sqlDB, err := db.DB()
	if err != nil {
		logger.Error("database pool initialization failed", "error", err)
		os.Exit(1)
	}
	defer func() {
		if closeErr := sqlDB.Close(); closeErr != nil {
			logger.Error("database close failed", "error", closeErr)
		}
	}()

	if err := db.Exec("ALTER TABLE cameras ADD COLUMN IF NOT EXISTS source_rtsp_url TEXT NOT NULL DEFAULT ''").Error; err != nil {
		logger.Warn("ensure source_rtsp_url column failed", "error", err)
	}
	for _, stmt := range []string{
		"ALTER TABLE cameras DROP CONSTRAINT IF EXISTS cameras_camera_code_key",
		"DROP INDEX IF EXISTS idx_cameras_camera_code",
		"CREATE UNIQUE INDEX IF NOT EXISTS uq_cameras_camera_code_active ON cameras (camera_code) WHERE deleted_at IS NULL",
		"ALTER TABLE sites DROP CONSTRAINT IF EXISTS sites_code_key",
		"DROP INDEX IF EXISTS idx_sites_code",
		"CREATE UNIQUE INDEX IF NOT EXISTS uq_sites_code_active ON sites (code) WHERE deleted_at IS NULL",
		"ALTER TABLE crossing_events ADD COLUMN IF NOT EXISTS lane_code VARCHAR(64) NULL",
		"ALTER TABLE crossing_events ADD COLUMN IF NOT EXISTS lane_label VARCHAR(120) NULL",
		"ALTER TABLE cameras ADD COLUMN IF NOT EXISTS assigned_worker VARCHAR(64) NOT NULL DEFAULT ''",
		"CREATE INDEX IF NOT EXISTS idx_cameras_assigned_worker ON cameras (assigned_worker)",
		`CREATE TABLE IF NOT EXISTS roles (
			id UUID PRIMARY KEY,
			code VARCHAR(64) NOT NULL UNIQUE,
			name VARCHAR(120) NOT NULL,
			description TEXT NOT NULL DEFAULT '',
			is_system BOOLEAN NOT NULL DEFAULT FALSE,
			permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,
		`CREATE TABLE IF NOT EXISTS users (
			id UUID PRIMARY KEY,
			username VARCHAR(64) NOT NULL UNIQUE,
			full_name VARCHAR(120) NOT NULL,
			password_hash TEXT NOT NULL,
			role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
			allowed_site_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
			allowed_gate_types JSONB NOT NULL DEFAULT '[]'::jsonb,
			is_active BOOLEAN NOT NULL DEFAULT TRUE,
			last_login_at TIMESTAMPTZ NULL,
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,
		"CREATE INDEX IF NOT EXISTS idx_users_role_id ON users (role_id)",
		"CREATE INDEX IF NOT EXISTS idx_users_is_active ON users (is_active)",
	} {
		if err := db.Exec(stmt).Error; err != nil {
			logger.Warn("ensure partial unique code index failed", "statement", stmt, "error", err)
		}
	}

	bgCtx, bgCancel := context.WithCancel(context.Background())
	defer bgCancel()
	storage.StartRetentionCleaner(
		bgCtx,
		logger,
		cfg.SnapshotsDir,
		cfg.SnapshotRetentionDays,
		filepath.Join(cfg.LabDataDir, "runs"),
		cfg.LabRunRetentionDays,
	)

	engine := router.New(cfg, db, logger)
	srv := &http.Server{
		Addr:              ":" + cfg.AppPort,
		Handler:           engine,
		ReadHeaderTimeout: 10 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("http server started", "port", cfg.AppPort, "env", cfg.AppEnv)
		if listenErr := srv.ListenAndServe(); listenErr != nil && !errors.Is(listenErr, http.ErrServerClosed) {
			errCh <- listenErr
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)

	select {
	case sig := <-stop:
		logger.Info("shutdown signal received", "signal", sig.String())
	case srvErr := <-errCh:
		logger.Error("http server failed", "error", srvErr)
		os.Exit(1)
	}

	bgCancel()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful shutdown failed", "error", err)
		os.Exit(1)
	}

	logger.Info("http server stopped")
}
