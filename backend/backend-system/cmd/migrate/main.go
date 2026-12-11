package main

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"go-detector/backend-system/internal/config"
	"go-detector/backend-system/pkg/logx"
)

const migrationsDir = "migrations"

func main() {
	if len(os.Args) < 2 {
		panic("usage: migrate <up|down>")
	}
	direction := strings.ToLower(strings.TrimSpace(os.Args[1]))
	if direction != "up" && direction != "down" {
		panic("migration command must be 'up' or 'down'")
	}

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
		logger.Error("database pool failed", "error", err)
		os.Exit(1)
	}
	defer func() {
		if closeErr := sqlDB.Close(); closeErr != nil {
			logger.Error("database close failed", "error", closeErr)
		}
	}()

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	if err := ensureMigrationTable(ctx, sqlDB); err != nil {
		logger.Error("migration table setup failed", "error", err)
		os.Exit(1)
	}

	if direction == "up" {
		if err := runUp(ctx, sqlDB); err != nil {
			logger.Error("migration up failed", "error", err)
			os.Exit(1)
		}
		logger.Info("migrations applied")
		return
	}

	if err := runDownLast(ctx, sqlDB); err != nil {
		logger.Error("migration down failed", "error", err)
		os.Exit(1)
	}
	logger.Info("last migration reverted")
}

func ensureMigrationTable(ctx context.Context, db *sql.DB) error {
	const ddl = `
	CREATE TABLE IF NOT EXISTS schema_migrations (
		version VARCHAR(128) PRIMARY KEY,
		applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
	);`
	_, err := db.ExecContext(ctx, ddl)
	return err
}

func runUp(ctx context.Context, db *sql.DB) error {
	files, err := filepath.Glob(filepath.Join(migrationsDir, "*.up.sql"))
	if err != nil {
		return fmt.Errorf("list up migrations: %w", err)
	}
	sort.Strings(files)

	for _, file := range files {
		version := strings.TrimSuffix(filepath.Base(file), ".up.sql")
		applied, err := isApplied(ctx, db, version)
		if err != nil {
			return err
		}
		if applied {
			continue
		}

		sqlBytes, err := os.ReadFile(file)
		if err != nil {
			return fmt.Errorf("read %s: %w", file, err)
		}

		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, string(sqlBytes)); err != nil {
			_ = tx.Rollback()
			return fmt.Errorf("execute %s: %w", file, err)
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO schema_migrations (version) VALUES ($1)", version); err != nil {
			_ = tx.Rollback()
			return fmt.Errorf("record version %s: %w", version, err)
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}

func runDownLast(ctx context.Context, db *sql.DB) error {
	var version string
	err := db.QueryRowContext(
		ctx,
		"SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1",
	).Scan(&version)
	if err == sql.ErrNoRows {
		return nil
	}
	if err != nil {
		return err
	}

	downFile := filepath.Join(migrationsDir, version+".down.sql")
	sqlBytes, err := os.ReadFile(downFile)
	if err != nil {
		return fmt.Errorf("read %s: %w", downFile, err)
	}

	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, string(sqlBytes)); err != nil {
		_ = tx.Rollback()
		return fmt.Errorf("execute %s: %w", downFile, err)
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM schema_migrations WHERE version = $1", version); err != nil {
		_ = tx.Rollback()
		return err
	}
	return tx.Commit()
}

func isApplied(ctx context.Context, db *sql.DB, version string) (bool, error) {
	var count int
	err := db.QueryRowContext(
		ctx,
		"SELECT COUNT(1) FROM schema_migrations WHERE version = $1",
		version,
	).Scan(&count)
	if err != nil {
		return false, err
	}
	return count > 0, nil
}
