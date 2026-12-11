package router

import (
	"context"
	"log/slog"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"go-detector/backend-system/internal/config"
	"go-detector/backend-system/internal/handler"
	"go-detector/backend-system/internal/middleware"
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

	healthHandler := handler.NewHealthHandler(pinger)
	siteHandler := handler.NewSiteHandler(siteSvc)
	cameraHandler := handler.NewCameraHandler(cameraSvc).WithBroadcaster(broker)
	eventHandler := handler.NewCrossingEventHandler(eventSvc).WithBroadcaster(broker)
	streamHandler := handler.NewStreamHandler(broker)

	engine.GET("/health", healthHandler.Check)

	v1 := engine.Group("/api/v1")
	{
		sites := v1.Group("/sites")
		sites.POST("", siteHandler.Create)
		sites.GET("", siteHandler.List)
		sites.GET("/:id", siteHandler.Get)
		sites.PATCH("/:id", siteHandler.Update)
		sites.DELETE("/:id", siteHandler.Delete)

		cameras := v1.Group("/cameras")
		cameras.POST("", cameraHandler.Create)
		cameras.GET("", cameraHandler.List)
		cameras.GET("/discover", cameraHandler.Discover)
		cameras.GET("/:id", cameraHandler.Get)
		cameras.GET("/:id/config", cameraHandler.GetConfig)
		cameras.PUT("/:id/config", cameraHandler.UpdateConfig)
		cameras.DELETE("/:id", cameraHandler.Delete)

		events := v1.Group("/crossing-events")
		events.POST("", eventHandler.Create)
		events.GET("", eventHandler.List)
		events.GET("/export", eventHandler.Export)

		dashboard := v1.Group("/dashboard")
		dashboard.GET("/summary", eventHandler.DashboardSummary)
		dashboard.GET("/hourly", eventHandler.DashboardHourly)

		workers := v1.Group("/workers")
		workers.POST("/heartbeat", cameraHandler.Heartbeat)

		v1.GET("/stream/events", streamHandler.Events)
	}

	return engine
}
