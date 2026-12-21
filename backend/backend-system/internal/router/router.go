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
	"go-detector/backend-system/internal/model"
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

	// Required middleware order: Recovery -> RequestID -> SecurityHeaders -> Logger -> CORS.
	engine.Use(
		middleware.Recovery(logger),
		middleware.RequestID(),
		middleware.SecurityHeaders(),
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
	var rbacSvc service.RBACService
	if db != nil {
		rbacRepo := repository.NewRBACRepository(db)
		rbacSvc = service.NewRBACService(rbacRepo, logger)
		seedCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		if err := rbacSvc.EnsureDefaults(seedCtx, cfg.AdminUsername, cfg.AdminPassword); err != nil {
			logger.Warn("ensure default rbac roles/admin failed", "error", err)
		}
		cancel()
	}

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

	loginGuard := middleware.NewLoginGuard(5, 15*time.Minute)
	loginLimiter := middleware.NewRateLimiter(10, 5)
	apiLimiter := middleware.NewRateLimiter(300, 60)
	maxJSONBody := middleware.MaxBodyBytes(1 << 20)

	healthHandler := handler.NewHealthHandler(pinger)
	authHandler := handler.NewAuthHandler(cfg.DashboardAuthSecret, cfg.AdminUsername, cfg.AdminPassword, rbacSvc, loginGuard)
	rbacHandler := handler.NewRBACHandler(rbacSvc)
	systemHandler := handler.NewSystemHandler(metricsCollector)
	siteHandler := handler.NewSiteHandler(siteSvc)
	cameraHandler := handler.NewCameraHandler(cameraSvc).
		WithBroadcaster(broker).
		WithMetricsCollector(metricsCollector)
	eventHandler := handler.NewCrossingEventHandler(eventSvc).WithBroadcaster(broker)
	streamHandler := handler.NewStreamHandler(broker)
	labHandler := handler.NewLabHandler(labManager, cfg.SnapshotsDir)

	requireUser := middleware.RequireAuthWithRBAC(cfg.DashboardAuthSecret, "", false, rbacSvc)
	requireUserOrWorker := middleware.RequireAuthWithRBAC(cfg.DashboardAuthSecret, cfg.WorkerAPIKey, true, rbacSvc)
	requireWorker := middleware.RequireWorkerKey(cfg.WorkerAPIKey)

	canReadSites := middleware.RequireAnyPermission(
		model.PermSitesView, model.PermDashboardView, model.PermLiveMonitorView,
		model.PermEventsView, model.PermCamerasView, model.PermUsersView,
		model.PermUsersCreate, model.PermUsersEdit,
	)
	canReadCameras := middleware.RequireAnyPermission(
		model.PermCamerasView, model.PermDashboardView, model.PermLiveMonitorView, model.PermEventsView,
	)
	canReadEvents := middleware.RequireAnyPermission(
		model.PermEventsView, model.PermDashboardView, model.PermLiveMonitorView,
	)
	canReadDashboard := middleware.RequireAnyPermission(
		model.PermDashboardView, model.PermLiveMonitorView,
	)

	engine.GET("/health", healthHandler.Check)

	v1 := engine.Group("/api/v1")
	{
		auth := v1.Group("/auth", maxJSONBody)
		auth.GET("/status", apiLimiter.Middleware(), authHandler.Status)
		auth.POST("/login", loginLimiter.Middleware(), authHandler.Login)
		auth.GET("/me", apiLimiter.Middleware(), requireUser, authHandler.Me)
		auth.POST("/change-password", apiLimiter.Middleware(), requireUser, authHandler.ChangePassword)

		if rbacSvc != nil {
			v1.GET("/permissions/catalog", apiLimiter.Middleware(), requireUser, middleware.RequirePermission(model.PermUsersView), rbacHandler.PermissionCatalog)

			roles := v1.Group("/roles", apiLimiter.Middleware(), maxJSONBody, requireUser)
			roles.GET("", middleware.RequirePermission(model.PermUsersView), rbacHandler.ListRoles)
			roles.POST("", middleware.RequirePermission(model.PermUsersCreate), rbacHandler.CreateRole)
			roles.PATCH("/:id", middleware.RequirePermission(model.PermUsersEdit), rbacHandler.UpdateRole)
			roles.DELETE("/:id", middleware.RequirePermission(model.PermUsersDelete), rbacHandler.DeleteRole)

			users := v1.Group("/users", apiLimiter.Middleware(), maxJSONBody, requireUser)
			users.GET("", middleware.RequirePermission(model.PermUsersView), rbacHandler.ListUsers)
			users.POST("", middleware.RequirePermission(model.PermUsersCreate), rbacHandler.CreateUser)
			users.PATCH("/:id", middleware.RequirePermission(model.PermUsersEdit), rbacHandler.UpdateUser)
			users.POST("/:id/password", middleware.RequirePermission(model.PermUsersEdit), rbacHandler.ResetUserPassword)
			users.DELETE("/:id", middleware.RequirePermission(model.PermUsersDelete), rbacHandler.DeleteUser)
		}

		system := v1.Group("/system", apiLimiter.Middleware(), requireUser, middleware.RequirePermission(model.PermSystemView))
		system.GET("/metrics", systemHandler.Metrics)

		sites := v1.Group("/sites", apiLimiter.Middleware(), maxJSONBody, requireUser)
		sites.POST("", middleware.RequirePermission(model.PermSitesCreate), siteHandler.Create)
		sites.GET("", canReadSites, siteHandler.List)
		sites.GET("/:id", canReadSites, siteHandler.Get)
		sites.PATCH("/:id", middleware.RequirePermission(model.PermSitesEdit), siteHandler.Update)
		sites.DELETE("/:id", middleware.RequirePermission(model.PermSitesDelete), siteHandler.Delete)

		cameras := v1.Group("/cameras", apiLimiter.Middleware(), maxJSONBody)
		cameras.POST("", requireUser, middleware.RequirePermission(model.PermCamerasCreate), cameraHandler.Create)
		cameras.GET("", requireUserOrWorker, canReadCameras, cameraHandler.List)
		cameras.GET("/discover", requireUser, middleware.RequirePermission(model.PermCamerasCreate), cameraHandler.Discover)
		cameras.GET("/:id", requireUser, canReadCameras, cameraHandler.Get)
		cameras.GET("/:id/config", requireUserOrWorker, canReadCameras, cameraHandler.GetConfig)
		cameras.PUT("/:id/config", requireUser, middleware.RequirePermission(model.PermCamerasEdit), cameraHandler.UpdateConfig)
		cameras.DELETE("/:id", requireUser, middleware.RequirePermission(model.PermCamerasDelete), cameraHandler.Delete)

		events := v1.Group("/crossing-events", maxJSONBody)
		events.POST("", requireWorker, eventHandler.Create)
		events.GET("", apiLimiter.Middleware(), requireUser, canReadEvents, eventHandler.List)
		events.GET("/export", apiLimiter.Middleware(), requireUser, middleware.RequirePermission(model.PermEventsExport), eventHandler.Export)

		dashboard := v1.Group("/dashboard", apiLimiter.Middleware(), requireUser, canReadDashboard)
		dashboard.GET("/summary", eventHandler.DashboardSummary)
		dashboard.GET("/hourly", eventHandler.DashboardHourly)

		workers := v1.Group("/workers", maxJSONBody, requireWorker)
		workers.POST("/heartbeat", cameraHandler.Heartbeat)

		// SSE and static snapshot routes intentionally bypass apiLimiter / 1 MiB JSON cap.
		v1.GET("/stream/events", requireUser, canReadEvents, streamHandler.Events)
		v1.GET("/snapshots/*filepath", requireUser, canReadEvents, labHandler.ServeProductionSnapshot)

		// Video Lab: upload is exempt from 1 MiB maxJSONBody cap.
		labRoutes := v1.Group("/lab", requireUser)
		labRoutes.GET("/videos", apiLimiter.Middleware(), middleware.RequirePermission(model.PermVideoLabView), labHandler.ListVideos)
		labRoutes.POST("/videos/upload", middleware.RequirePermission(model.PermVideoLabCreate), labHandler.UploadVideo)
		labRoutes.GET("/videos/:source/:name", middleware.RequirePermission(model.PermVideoLabView), labHandler.StreamVideo)
		labRoutes.DELETE("/videos/uploaded/:name", apiLimiter.Middleware(), middleware.RequirePermission(model.PermVideoLabDelete), labHandler.DeleteUploadedVideo)
		labRoutes.POST("/runs", apiLimiter.Middleware(), maxJSONBody, middleware.RequirePermission(model.PermVideoLabCreate), labHandler.StartRun)
		labRoutes.GET("/runs", apiLimiter.Middleware(), middleware.RequirePermission(model.PermVideoLabView), labHandler.ListRuns)
		labRoutes.GET("/runs/:id", apiLimiter.Middleware(), middleware.RequirePermission(model.PermVideoLabView), labHandler.GetRun)
		labRoutes.POST("/runs/:id/cancel", apiLimiter.Middleware(), middleware.RequirePermission(model.PermVideoLabCreate), labHandler.CancelRun)
		labRoutes.DELETE("/runs/:id", apiLimiter.Middleware(), middleware.RequirePermission(model.PermVideoLabDelete), labHandler.DeleteRun)
		labRoutes.GET("/runs/:id/files/*filepath", middleware.RequirePermission(model.PermVideoLabView), labHandler.ServeRunFile)
	}

	return engine
}
