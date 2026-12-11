package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go-detector/backend-system/internal/config"
	"go-detector/backend-system/internal/router"
	"go-detector/backend-system/pkg/logx"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		panic("load config: " + err.Error())
	}

	logger := logx.NewLogger(cfg.AppEnv)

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
	} {
		if err := db.Exec(stmt).Error; err != nil {
			logger.Warn("ensure partial unique code index failed", "statement", stmt, "error", err)
		}
	}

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

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful shutdown failed", "error", err)
		os.Exit(1)
	}

	logger.Info("http server stopped")
}
