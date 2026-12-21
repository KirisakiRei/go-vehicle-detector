package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	AppEnv                string
	AppPort               string
	CORSAllowOrigins      []string
	DBHost                string
	DBPort                string
	DBUser                string
	DBPassword            string
	DBName                string
	DBSSLMode             string
	DBTimeZone            string
	MediaMTXAPIURL        string
	MediaMTXRTSPBase      string
	MediaMTXWebRTCBase    string
	SnapshotsDir          string
	LabDataDir            string
	RawFootageDir         string
	DetectorWorkDir       string
	DetectorWorkerBin     string
	LabMaxConcurrentRuns  int
	SnapshotRetentionDays int
	LabRunRetentionDays   int
	WorkerAPIKey          string
	DashboardAuthSecret   string
	AdminUsername         string
	AdminPassword         string
	NodeVerifyPubKey      string
	NodeSignature         string
	NodeSignatureFile     string
	NodeHardwareID        string
}

func Load() (*Config, error) {
	// Ignore missing .env file so production can inject environment variables directly.
	_ = godotenv.Load()

	cfg := &Config{
		AppEnv:                getEnv("APP_ENV", "development"),
		AppPort:               getEnv("APP_PORT", "8080"),
		CORSAllowOrigins:      splitCSV(getEnv("CORS_ALLOW_ORIGINS", "http://localhost:5173")),
		DBHost:                getEnv("DB_HOST", "localhost"),
		DBPort:                getEnv("DB_PORT", "5432"),
		DBUser:                getEnv("DB_USER", "postgres"),
		DBPassword:            getEnv("DB_PASSWORD", "postgres"),
		DBName:                getEnv("DB_NAME", "go_detector"),
		DBSSLMode:             getEnv("DB_SSLMODE", "disable"),
		DBTimeZone:            getEnv("DB_TIMEZONE", "UTC"),
		MediaMTXAPIURL:        getEnv("MEDIAMTX_API_URL", "http://127.0.0.1:9997"),
		MediaMTXRTSPBase:      getEnv("MEDIAMTX_RTSP_BASE", "rtsp://localhost:8554"),
		MediaMTXWebRTCBase:    getEnv("MEDIAMTX_WEBRTC_BASE", "http://localhost:8889"),
		SnapshotsDir:          getEnv("SNAPSHOTS_DIR", "uploads/snapshots"),
		LabDataDir:            getEnv("LAB_DATA_DIR", "uploads/lab"),
		RawFootageDir:         getEnv("RAW_FOOTAGE_DIR", "../../raw-footage"),
		DetectorWorkDir:       getEnv("DETECTOR_WORK_DIR", "../../../vehicle-detector-worker"),
		DetectorWorkerBin:     getEnv("DETECTOR_WORKER_BIN", ""),
		LabMaxConcurrentRuns:  clampInt(getEnvInt("LAB_MAX_CONCURRENT_RUNS", 1), 1, 8),
		SnapshotRetentionDays: maxInt(getEnvInt("SNAPSHOT_RETENTION_DAYS", 30), 0),
		LabRunRetentionDays:   maxInt(getEnvInt("LAB_RUN_RETENTION_DAYS", 14), 0),
		WorkerAPIKey:          getEnv("WORKER_API_KEY", ""),
		DashboardAuthSecret:   getEnv("DASHBOARD_AUTH_SECRET", ""),
		AdminUsername:         getEnv("ADMIN_USERNAME", "admin"),
		AdminPassword:         getEnv("ADMIN_PASSWORD", ""),
		NodeVerifyPubKey:      getEnv("NODE_VERIFY_PUBKEY", ""),
		NodeSignature:         getEnv("NODE_SIGNATURE", ""),
		NodeSignatureFile:     getEnv("NODE_SIGNATURE_FILE", "/etc/go-detector/node.sig"),
		NodeHardwareID:        getEnv("NODE_HARDWARE_ID", ""),
	}

	if cfg.DBHost == "" || cfg.DBUser == "" || cfg.DBName == "" {
		return nil, fmt.Errorf("missing required database configuration")
	}

	return cfg, nil
}

func (c *Config) DSN() string {
	return fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=%s TimeZone=%s",
		c.DBHost,
		c.DBPort,
		c.DBUser,
		c.DBPassword,
		c.DBName,
		c.DBSSLMode,
		c.DBTimeZone,
	)
}

func getEnv(key, fallback string) string {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return fallback
	}
	return val
}

func getEnvInt(key string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(raw)
	if err != nil {
		return fallback
	}
	return parsed
}

func clampInt(val, minVal, maxVal int) int {
	if val < minVal {
		return minVal
	}
	if val > maxVal {
		return maxVal
	}
	return val
}

func maxInt(val, minVal int) int {
	if val < minVal {
		return minVal
	}
	return val
}

func splitCSV(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		trimmed := strings.TrimSpace(part)
		if trimmed != "" {
			out = append(out, trimmed)
		}
	}
	if len(out) == 0 {
		return []string{"*"}
	}
	return out
}
