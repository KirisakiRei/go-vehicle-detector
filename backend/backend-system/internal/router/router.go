package router

import (
	"context"
	"log/slog"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"go-detector/backend-system/internal/config"
	"go-detector/backend-system/internal/handler"
	"go-detector/backend-system/internal/lab"
	"go-detector/backend-system/internal/middleware"
	"go-detector/backend-system/internal/monitoring"
	"go-detector/backend-system/internal/realtime"
	"go-detector/backend-system/internal/relay"
	"go-detector/backend-system/internal/repository"
	"go-detector/backend-system/internal/service"
)

func New(cfg *config.Config, db *gorm.DB, logger *slog.Logger) *gin.Engine {
	if cfg.AppEnv == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	engine := gin.New()
	engine.MaxMultipartMemory = 8 << 20

	// Required middleware order: Recovery -> RequestID -> Logger -> CORS.
	engine.Use(
		middleware.Recovery(logger),
		middleware.RequestID(),
		middleware.Logger(logger),
		middleware.CORS(cfg.CORSAllowOrigins),
	)

	var pinger handler.DBPinger
	if db != nil {
		if sqlDB, err := db.DB(); err == nil {
			pinger = sqlDB
		}
	}

	siteRepo := repository.NewSiteRepository(db)
	cameraRepo := repository.NewCameraRepository(db)
	eventRepo := repository.NewCrossingEventRepository(db)

	mediaRelay := relay.NewMediaMTXClient(cfg.MediaMTXAPIURL, cfg.MediaMTXRTSPBase, cfg.MediaMTXWebRTCBase)
	siteSvc := service.NewSiteService(siteRepo, logger)
	cameraSvc := service.NewCameraService(cameraRepo, siteRepo, logger, mediaRelay)
	eventSvc := service.NewCrossingEventService(eventRepo, cameraRepo, siteRepo, logger)

	if db != nil {
		go func() {
			syncCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			cameraSvc.SyncRelayPaths(syncCtx)
		}()
	}

	broker := realtime.NewBroker()
	labManager := lab.NewManager(
		cfg.LabDataDir,
		cfg.RawFootageDir,
		cfg.DetectorWorkDir,
		cfg.DetectorWorkerBin,
		logger,
	).WithMaxConcurrentRuns(cfg.LabMaxConcurrentRuns)
	metricsCollector := monitoring.NewCollector(cfg.SnapshotsDir)
	healthHandler := handler.NewHealthHandler(pinger)
	authHandler := handler.NewAuthHandler(cfg.DashboardAuthSecret, cfg.AdminUsername, cfg.AdminPassword)
	systemHandler := handler.NewSystemHandler(metricsCollector)
	siteHandler := handler.NewSiteHandler(siteSvc)
	cameraHandler := handler.NewCameraHandler(cameraSvc).
		WithBroadcaster(broker).
		WithMetricsCollector(metricsCollector)
	eventHandler := handler.NewCrossingEventHandler(eventSvc).WithBroadcaster(broker)
	streamHandler := handler.NewStreamHandler(broker)
	labHandler := handler.NewLabHandler(labManager, cfg.SnapshotsDir)

	requireAdmin := middleware.RequireAuth(cfg.DashboardAuthSecret, "", false)
	requireAdminOrWorker := middleware.RequireAuth(cfg.DashboardAuthSecret, cfg.WorkerAPIKey, true)
	requireWorker := middleware.RequireWorkerKey(cfg.WorkerAPIKey)

	engine.GET("/health", healthHandler.Check)

	v1 := engine.Group("/api/v1")
	{
		auth := v1.Group("/auth")
		auth.GET("/status", authHandler.Status)
		auth.POST("/login", authHandler.Login)

		system := v1.Group("/system", requireAdmin)
		system.GET("/metrics", systemHandler.Metrics)

		sites := v1.Group("/sites", requireAdmin)
		sites.POST("", siteHandler.Create)
		sites.GET("", siteHandler.List)
		sites.GET("/:id", siteHandler.Get)
		sites.PATCH("/:id", siteHandler.Update)
		sites.DELETE("/:id", siteHandler.Delete)

		cameras := v1.Group("/cameras")
		cameras.POST("", requireAdmin, cameraHandler.Create)
		cameras.GET("", requireAdminOrWorker, cameraHandler.List)
		cameras.GET("/discover", requireAdmin, cameraHandler.Discover)
		cameras.GET("/:id", requireAdmin, cameraHandler.Get)
		cameras.GET("/:id/config", requireAdminOrWorker, cameraHandler.GetConfig)
		cameras.PUT("/:id/config", requireAdmin, cameraHandler.UpdateConfig)
		cameras.DELETE("/:id", requireAdmin, cameraHandler.Delete)

		events := v1.Group("/crossing-events")
		events.POST("", requireWorker, eventHandler.Create)
		events.GET("", requireAdmin, eventHandler.List)
		events.GET("/export", requireAdmin, eventHandler.Export)

		dashboard := v1.Group("/dashboard", requireAdmin)
		dashboard.GET("/summary", eventHandler.DashboardSummary)
		dashboard.GET("/hourly", eventHandler.DashboardHourly)

		workers := v1.Group("/workers", requireWorker)
		workers.POST("/heartbeat", cameraHandler.Heartbeat)

		v1.GET("/stream/events", requireAdmin, streamHandler.Events)
		v1.GET("/snapshots/*filepath", requireAdmin, labHandler.ServeProductionSnapshot)

		labRoutes := v1.Group("/lab", requireAdmin)
		labRoutes.GET("/videos", labHandler.ListVideos)
		labRoutes.POST("/videos/upload", labHandler.UploadVideo)
		labRoutes.GET("/videos/:source/:name", labHandler.StreamVideo)
		labRoutes.DELETE("/videos/uploaded/:name", labHandler.DeleteUploadedVideo)
		labRoutes.POST("/runs", labHandler.StartRun)
		labRoutes.GET("/runs", labHandler.ListRuns)
		labRoutes.GET("/runs/:id", labHandler.GetRun)
		labRoutes.POST("/runs/:id/cancel", labHandler.CancelRun)
		labRoutes.DELETE("/runs/:id", labHandler.DeleteRun)
		labRoutes.GET("/runs/:id/files/*filepath", labHandler.ServeRunFile)
	}

	return engine
}
