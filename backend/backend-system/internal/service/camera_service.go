package service

import (
	"context"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/internal/relay"
	"go-detector/backend-system/internal/repository"
	"go-detector/backend-system/pkg/apperror"
	"go-detector/backend-system/pkg/logx"
	"go-detector/backend-system/pkg/utils"
)

const (
	defaultTargetFPS           = 12.0
	defaultConfidenceThreshold = 0.35
	defaultMinTrackFrames      = 4
	defaultTrackBufferSeconds  = 6.0
	defaultCountTTLSeconds     = 180.0
)

type CameraService interface {
	Create(ctx context.Context, req dto.CreateCameraRequest) (dto.CameraResponse, error)
	Get(ctx context.Context, identifier string) (dto.CameraResponse, error)
	GetDetectionConfig(ctx context.Context, identifier string) (dto.CameraDetectionConfigResponse, error)
	List(ctx context.Context, query dto.ListCamerasQuery) ([]dto.CameraResponse, utils.PaginationMeta, error)
	UpdateConfig(ctx context.Context, identifier string, req dto.UpdateCameraConfigRequest) (dto.CameraResponse, error)
	Delete(ctx context.Context, identifier string) error
	ApplyHeartbeat(ctx context.Context, req dto.WorkerHeartbeatRequest) (dto.WorkerHeartbeatResponse, error)
	SyncRelayPaths(ctx context.Context)
}

type cameraService struct {
	cameraRepo repository.CameraRepository
	siteRepo   repository.SiteRepository
	relay      relay.MediaRelay
	logger     *slog.Logger
}

func NewCameraService(
	cameraRepo repository.CameraRepository,
	siteRepo repository.SiteRepository,
	logger *slog.Logger,
	mediaRelays ...relay.MediaRelay,
) CameraService {
	var r relay.MediaRelay
	if len(mediaRelays) > 0 {
		r = mediaRelays[0]
	}
	return &cameraService{
		cameraRepo: cameraRepo,
		siteRepo:   siteRepo,
		relay:      r,
		logger:     logger,
	}
}

func (s *cameraService) Create(ctx context.Context, req dto.CreateCameraRequest) (dto.CameraResponse, error) {
	if err := dto.ValidateROIPolygon(req.ROIPolygon); err != nil {
		return dto.CameraResponse{}, apperror.NewBadRequest(err.Error(), nil)
	}
	if err := dto.ValidateCountingZone(req.CountingZone); err != nil {
		return dto.CameraResponse{}, apperror.NewBadRequest(err.Error(), nil)
	}

	site, err := s.siteRepo.FindByIdentifier(ctx, strings.TrimSpace(req.SiteID))
	if err != nil {
		return dto.CameraResponse{}, err
	}

	cameraCode := strings.TrimSpace(req.CameraID)
	sourceRTSP := strings.TrimSpace(req.SourceRTSPURL)
	if s.relay != nil && sourceRTSP != "" {
		if probeErr := s.relay.ProbeSource(ctx, sourceRTSP); probeErr != nil {
			return dto.CameraResponse{}, apperror.NewBadRequest(probeErr.Error(), nil)
		}
	}
	relayRTSP := strings.TrimSpace(req.RTSPURL)
	relayWebRTC := strings.TrimSpace(req.WebRTCURL)

	if s.relay != nil {
		if relayRTSP == "" {
			relayRTSP = s.relay.RelayRTSPURL(cameraCode)
		}
		if relayWebRTC == "" {
			relayWebRTC = s.relay.RelayWebRTCURL(cameraCode)
		}
	}

	camera := &model.Camera{
		ID:                  uuid.New(),
		CameraCode:          cameraCode,
		SiteID:              site.ID,
		Site:                *site,
		Name:                strings.TrimSpace(req.Name),
		GateType:            req.GateType,
		AssignedWorker:      strings.TrimSpace(req.AssignedWorker),
		SourceRTSPURL:       sourceRTSP,
		RTSPURL:             relayRTSP,
		WebRTCURL:           relayWebRTC,
		ConfigVersion:       1,
		TargetFPS:           floatOrDefault(req.TargetFPS, defaultTargetFPS),
		ConfidenceThreshold: floatOrDefault(req.ConfidenceThreshold, defaultConfidenceThreshold),
		MinTrackFrames:      intOrDefault(req.MinTrackFrames, defaultMinTrackFrames),
		TrackBufferSeconds:  floatOrDefault(req.TrackBufferSeconds, defaultTrackBufferSeconds),
		CountTTLSeconds:     floatOrDefault(req.CountTTLSeconds, defaultCountTTLSeconds),
		ROIPolygon:          dto.ToModelPolygon(req.ROIPolygon),
		CountingZone:        dto.ToModelCountingZone(req.CountingZone),
		Status:              "offline",
	}

	if err := s.cameraRepo.Create(ctx, camera); err != nil {
		return dto.CameraResponse{}, err
	}

	if s.relay != nil && camera.SourceRTSPURL != "" {
		if syncErr := s.relay.UpsertPath(ctx, camera.CameraCode, camera.SourceRTSPURL); syncErr != nil {
			logx.FromContext(ctx, s.logger).Warn(
				"mediamtx path sync failed on create",
				"camera_id", camera.CameraCode,
				"error", syncErr,
			)
		}
	}

	logx.FromContext(ctx, s.logger).Info(
		"camera created",
		"camera_id", camera.CameraCode,
		"site_id", site.Code,
	)
	return toCameraResponse(camera), nil
}

func (s *cameraService) Get(ctx context.Context, identifier string) (dto.CameraResponse, error) {
	camera, err := s.cameraRepo.FindByIdentifier(ctx, strings.TrimSpace(identifier))
	if err != nil {
		return dto.CameraResponse{}, err
	}
	return toCameraResponse(camera), nil
}

func (s *cameraService) GetDetectionConfig(
	ctx context.Context,
	identifier string,
) (dto.CameraDetectionConfigResponse, error) {
	camera, err := s.cameraRepo.FindByIdentifier(ctx, strings.TrimSpace(identifier))
	if err != nil {
		return dto.CameraDetectionConfigResponse{}, err
	}

	return dto.CameraDetectionConfigResponse{
		CameraID:            camera.CameraCode,
		SiteID:              camera.Site.Code,
		ConfigVersion:       camera.ConfigVersion,
		GateType:            camera.GateType,
		AssignedWorker:      camera.AssignedWorker,
		RTSPURL:             camera.RTSPURL,
		TargetFPS:           camera.TargetFPS,
		ConfidenceThreshold: camera.ConfidenceThreshold,
		MinTrackFrames:      camera.MinTrackFrames,
		TrackBufferSeconds:  camera.TrackBufferSeconds,
		CountTTLSeconds:     camera.CountTTLSeconds,
		ROIPolygon:          dto.FromModelPolygon(camera.ROIPolygon),
		CountingZone:        dto.FromModelCountingZone(camera.CountingZone),
	}, nil
}

func (s *cameraService) List(
	ctx context.Context,
	query dto.ListCamerasQuery,
) ([]dto.CameraResponse, utils.PaginationMeta, error) {
	page, perPage, offset := utils.NormalizePagination(query.Page, query.PerPage)

	var siteUUID *uuid.UUID
	if trimmedSite := strings.TrimSpace(query.SiteID); trimmedSite != "" {
		site, err := s.siteRepo.FindByIdentifier(ctx, trimmedSite)
		if err != nil {
			return nil, utils.PaginationMeta{}, err
		}
		siteUUID = &site.ID
	}

	cameras, total, err := s.cameraRepo.List(ctx, repository.CameraListFilter{
		SiteID:         siteUUID,
		GateType:       query.GateType,
		Status:         query.Status,
		AssignedWorker: query.AssignedWorker,
		Search:         query.Search,
		SortBy:         query.SortBy,
		Order:          query.Order,
		Offset:         offset,
		Limit:          perPage,
	})
	if err != nil {
		return nil, utils.PaginationMeta{}, err
	}

	items := make([]dto.CameraResponse, len(cameras))
	for i := range cameras {
		items[i] = toCameraResponse(&cameras[i])
	}

	return items, utils.BuildPaginationMeta(page, perPage, total), nil
}

func (s *cameraService) UpdateConfig(
	ctx context.Context,
	identifier string,
	req dto.UpdateCameraConfigRequest,
) (dto.CameraResponse, error) {
	if req.ROIPolygon != nil {
		if err := dto.ValidateROIPolygon(req.ROIPolygon); err != nil {
			return dto.CameraResponse{}, apperror.NewBadRequest(err.Error(), nil)
		}
	}
	if req.CountingZone != nil {
		if err := dto.ValidateCountingZone(*req.CountingZone); err != nil {
			return dto.CameraResponse{}, apperror.NewBadRequest(err.Error(), nil)
		}
	}

	camera, err := s.cameraRepo.FindByIdentifier(ctx, strings.TrimSpace(identifier))
	if err != nil {
		return dto.CameraResponse{}, err
	}

	configChanged := false

	if req.Name != nil {
		camera.Name = strings.TrimSpace(*req.Name)
	}
	if req.GateType != nil {
		camera.GateType = *req.GateType
		configChanged = true
	}
	if req.AssignedWorker != nil {
		trimmedWorker := strings.TrimSpace(*req.AssignedWorker)
		if trimmedWorker != camera.AssignedWorker {
			camera.AssignedWorker = trimmedWorker
			configChanged = true
		}
	}
	sourceUpdated := false
	if req.SourceRTSPURL != nil {
		trimmedSource := strings.TrimSpace(*req.SourceRTSPURL)
		if trimmedSource != camera.SourceRTSPURL {
			if s.relay != nil && trimmedSource != "" {
				if probeErr := s.relay.ProbeSource(ctx, trimmedSource); probeErr != nil {
					return dto.CameraResponse{}, apperror.NewBadRequest(probeErr.Error(), nil)
				}
			}
			camera.SourceRTSPURL = trimmedSource
			sourceUpdated = true
			configChanged = true
		}
	}
	if req.RTSPURL != nil {
		camera.RTSPURL = strings.TrimSpace(*req.RTSPURL)
		configChanged = true
	}
	if req.WebRTCURL != nil {
		camera.WebRTCURL = strings.TrimSpace(*req.WebRTCURL)
	}
	if req.TargetFPS != nil {
		camera.TargetFPS = *req.TargetFPS
		configChanged = true
	}
	if req.ConfidenceThreshold != nil {
		camera.ConfidenceThreshold = *req.ConfidenceThreshold
		configChanged = true
	}
	if req.MinTrackFrames != nil {
		camera.MinTrackFrames = *req.MinTrackFrames
		configChanged = true
	}
	if req.TrackBufferSeconds != nil {
		camera.TrackBufferSeconds = *req.TrackBufferSeconds
		configChanged = true
	}
	if req.CountTTLSeconds != nil {
		camera.CountTTLSeconds = *req.CountTTLSeconds
		configChanged = true
	}
	if req.ROIPolygon != nil {
		camera.ROIPolygon = dto.ToModelPolygon(req.ROIPolygon)
		configChanged = true
	}
	if req.CountingZone != nil {
		camera.CountingZone = dto.ToModelCountingZone(*req.CountingZone)
		configChanged = true
	}

	if configChanged {
		camera.ConfigVersion++
	}

	if err := s.cameraRepo.Update(ctx, camera); err != nil {
		return dto.CameraResponse{}, err
	}

	if sourceUpdated && s.relay != nil && camera.SourceRTSPURL != "" {
		if syncErr := s.relay.UpsertPath(ctx, camera.CameraCode, camera.SourceRTSPURL); syncErr != nil {
			logx.FromContext(ctx, s.logger).Warn(
				"mediamtx path sync failed on update",
				"camera_id", camera.CameraCode,
				"error", syncErr,
			)
		}
	}

	logx.FromContext(ctx, s.logger).Info(
		"camera config updated",
		"camera_id", camera.CameraCode,
		"config_version", camera.ConfigVersion,
	)
	return toCameraResponse(camera), nil
}

func (s *cameraService) Delete(ctx context.Context, identifier string) error {
	camera, err := s.cameraRepo.FindByIdentifier(ctx, strings.TrimSpace(identifier))
	if err != nil {
		return err
	}
	if err := s.cameraRepo.Delete(ctx, camera.ID); err != nil {
		return err
	}
	if s.relay != nil {
		if syncErr := s.relay.DeletePath(ctx, camera.CameraCode); syncErr != nil {
			logx.FromContext(ctx, s.logger).Warn(
				"mediamtx path delete failed",
				"camera_id", camera.CameraCode,
				"error", syncErr,
			)
		}
	}
	logx.FromContext(ctx, s.logger).Info("camera deleted", "camera_id", camera.CameraCode)
	return nil
}

func (s *cameraService) SyncRelayPaths(ctx context.Context) {
	if s.relay == nil {
		return
	}
	cameras, err := s.cameraRepo.ListAllBySite(ctx, nil, nil)
	if err != nil {
		s.logger.Warn("startup relay sync failed to list cameras", "error", err)
		return
	}
	for _, cam := range cameras {
		if strings.TrimSpace(cam.SourceRTSPURL) == "" {
			continue
		}
		if syncErr := s.relay.UpsertPath(ctx, cam.CameraCode, cam.SourceRTSPURL); syncErr != nil {
			s.logger.Warn("startup mediamtx path sync failed", "camera_id", cam.CameraCode, "error", syncErr)
		}
	}
}

func (s *cameraService) ApplyHeartbeat(
	ctx context.Context,
	req dto.WorkerHeartbeatRequest,
) (dto.WorkerHeartbeatResponse, error) {
	reportedAt, err := time.Parse(time.RFC3339Nano, req.ReportedAt)
	if err != nil {
		return dto.WorkerHeartbeatResponse{}, apperror.NewBadRequest("reported_at must be ISO 8601 UTC timestamp", nil)
	}
	reportedAt = reportedAt.UTC()

	updates := make([]repository.CameraHeartbeatUpdate, 0, len(req.Cameras))
	for _, item := range req.Cameras {
		var lastFrameAt *time.Time
		if item.LastFrameAt != nil && strings.TrimSpace(*item.LastFrameAt) != "" {
			parsed, parseErr := time.Parse(time.RFC3339Nano, *item.LastFrameAt)
			if parseErr != nil {
				return dto.WorkerHeartbeatResponse{}, apperror.NewBadRequest("last_frame_at must be ISO 8601 UTC timestamp", nil)
			}
			utc := parsed.UTC()
			lastFrameAt = &utc
		}
		updates = append(updates, repository.CameraHeartbeatUpdate{
			CameraCode:     strings.TrimSpace(item.CameraID),
			Status:         item.Status,
			EffectiveFPS:   item.EffectiveFPS,
			LastFrameAt:    lastFrameAt,
			ReconnectCount: item.ReconnectCount,
			HeartbeatAt:    reportedAt,
		})
	}

	latestVersions, err := s.cameraRepo.ApplyHeartbeats(ctx, updates)
	if err != nil {
		return dto.WorkerHeartbeatResponse{}, err
	}

	hints := make([]dto.CameraConfigSyncHint, 0, len(req.Cameras))
	for _, item := range req.Cameras {
		code := strings.TrimSpace(item.CameraID)
		latestVersion := latestVersions[code]
		hints = append(hints, dto.CameraConfigSyncHint{
			CameraID:      code,
			ConfigVersion: latestVersion,
			NeedsReload:   latestVersion > item.ConfigVersion,
		})
	}

	logx.FromContext(ctx, s.logger).Info(
		"worker heartbeat recorded",
		"worker_id", req.WorkerID,
		"camera_count", len(req.Cameras),
	)

	return dto.WorkerHeartbeatResponse{
		WorkerID:   req.WorkerID,
		AcceptedAt: time.Now().UTC(),
		Cameras:    hints,
	}, nil
}

func toCameraResponse(camera *model.Camera) dto.CameraResponse {
	return dto.CameraResponse{
		ID:                  camera.ID.String(),
		CameraID:            camera.CameraCode,
		SiteID:              camera.Site.Code,
		SiteUUID:            camera.SiteID.String(),
		Name:                camera.Name,
		GateType:            camera.GateType,
		AssignedWorker:      camera.AssignedWorker,
		SourceRTSPURL:       camera.SourceRTSPURL,
		RTSPURL:             camera.RTSPURL,
		WebRTCURL:           camera.WebRTCURL,
		ConfigVersion:       camera.ConfigVersion,
		TargetFPS:           camera.TargetFPS,
		ConfidenceThreshold: camera.ConfidenceThreshold,
		MinTrackFrames:      camera.MinTrackFrames,
		TrackBufferSeconds:  camera.TrackBufferSeconds,
		CountTTLSeconds:     camera.CountTTLSeconds,
		ROIPolygon:          dto.FromModelPolygon(camera.ROIPolygon),
		CountingZone:        dto.FromModelCountingZone(camera.CountingZone),
		Status:              camera.Status,
		EffectiveFPS:        camera.EffectiveFPS,
		LastFrameAt:         camera.LastFrameAt,
		ReconnectCount:      camera.ReconnectCount,
		LastHeartbeatAt:     camera.LastHeartbeatAt,
		CreatedAt:           camera.CreatedAt,
		UpdatedAt:           camera.UpdatedAt,
	}
}

func floatOrDefault(ptr *float64, fallback float64) float64 {
	if ptr == nil {
		return fallback
	}
	return *ptr
}

func intOrDefault(ptr *int, fallback int) int {
	if ptr == nil {
		return fallback
	}
	return *ptr
}
