package service

import (
	"context"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/internal/repository"
	"go-detector/backend-system/pkg/apperror"
	"go-detector/backend-system/pkg/logx"
	"go-detector/backend-system/pkg/utils"
)

type CrossingEventService interface {
	Record(ctx context.Context, req dto.CreateCrossingEventRequest) (dto.CrossingEventResponse, error)
	List(ctx context.Context, query dto.ListCrossingEventsQuery) ([]dto.CrossingEventResponse, utils.PaginationMeta, error)
	ExportReport(ctx context.Context, query dto.ExportCrossingEventsQuery) ([]byte, string, string, error)
	GetDashboardSummary(ctx context.Context, query dto.DashboardFilterQuery) (dto.DashboardSummaryResponse, error)
	GetHourlyTraffic(ctx context.Context, query dto.DashboardFilterQuery) ([]dto.HourlyTrafficBucket, error)
}

type crossingEventService struct {
	eventRepo  repository.CrossingEventRepository
	cameraRepo repository.CameraRepository
	siteRepo   repository.SiteRepository
	logger     *slog.Logger
}

func NewCrossingEventService(
	eventRepo repository.CrossingEventRepository,
	cameraRepo repository.CameraRepository,
	siteRepo repository.SiteRepository,
	logger *slog.Logger,
) CrossingEventService {
	return &crossingEventService{
		eventRepo:  eventRepo,
		cameraRepo: cameraRepo,
		siteRepo:   siteRepo,
		logger:     logger,
	}
}

func (s *crossingEventService) Record(
	ctx context.Context,
	req dto.CreateCrossingEventRequest,
) (dto.CrossingEventResponse, error) {
	eventID, err := uuid.Parse(req.EventID)
	if err != nil {
		return dto.CrossingEventResponse{}, apperror.NewBadRequest("event_id must be a valid UUID", nil)
	}

	crossedAt, err := time.Parse(time.RFC3339Nano, req.CrossedAt)
	if err != nil {
		return dto.CrossingEventResponse{}, apperror.NewBadRequest("crossed_at must be ISO 8601 UTC timestamp", nil)
	}

	camera, err := s.cameraRepo.FindByIdentifier(ctx, strings.TrimSpace(req.CameraID))
	if err != nil {
		return dto.CrossingEventResponse{}, err
	}

	// Verify site_id matches the camera's registered site (by code or UUID).
	reqSite := strings.TrimSpace(req.SiteID)
	if reqSite != camera.Site.Code && reqSite != camera.SiteID.String() {
		return dto.CrossingEventResponse{}, apperror.NewBadRequest("site_id does not match camera site", nil)
	}

	event := &model.CrossingEvent{
		ID:           eventID,
		SiteID:       camera.SiteID,
		SiteCode:     camera.Site.Code,
		CameraID:     camera.ID,
		CameraCode:   camera.CameraCode,
		GateType:     req.GateType,
		VehicleType:  req.VehicleType,
		Direction:    req.Direction,
		TrackID:      req.TrackID,
		Confidence:   req.Confidence,
		CrossedAt:    crossedAt.UTC(),
		SnapshotPath: req.SnapshotPath,
		LaneCode:     req.LaneCode,
		LaneLabel:    req.LaneLabel,
	}

	if err := s.eventRepo.Create(ctx, event); err != nil {
		return dto.CrossingEventResponse{}, err
	}

	logx.FromContext(ctx, s.logger).Info(
		"crossing event recorded",
		"event_id", event.ID.String(),
		"camera_id", event.CameraCode,
		"vehicle_type", event.VehicleType,
		"direction", event.Direction,
	)
	return toCrossingEventResponse(event), nil
}

func (s *crossingEventService) List(
	ctx context.Context,
	query dto.ListCrossingEventsQuery,
) ([]dto.CrossingEventResponse, utils.PaginationMeta, error) {
	page, perPage, offset := utils.NormalizePagination(query.Page, query.PerPage)

	siteUUID, cameraUUID, fromTime, toTime, err := s.resolveFilters(
		ctx,
		query.SiteID,
		query.CameraID,
		query.From,
		query.To,
	)
	if err != nil {
		return nil, utils.PaginationMeta{}, err
	}

	events, total, err := s.eventRepo.List(ctx, repository.CrossingEventListFilter{
		SiteID:      siteUUID,
		CameraID:    cameraUUID,
		GateType:    query.GateType,
		VehicleType: query.VehicleType,
		Direction:   query.Direction,
		From:        fromTime,
		To:          toTime,
		SortBy:      query.SortBy,
		Order:       query.Order,
		Offset:      offset,
		Limit:       perPage,
	})
	if err != nil {
		return nil, utils.PaginationMeta{}, err
	}

	items := make([]dto.CrossingEventResponse, len(events))
	for i := range events {
		items[i] = toCrossingEventResponse(&events[i])
	}

	return items, utils.BuildPaginationMeta(page, perPage, total), nil
}

func (s *crossingEventService) ExportReport(
	ctx context.Context,
	query dto.ExportCrossingEventsQuery,
) ([]byte, string, string, error) {
	siteUUID, cameraUUID, fromTime, toTime, err := s.resolveFilters(
		ctx,
		query.SiteID,
		query.CameraID,
		query.From,
		query.To,
	)
	if err != nil {
		return nil, "", "", err
	}

	events, total, err := s.eventRepo.List(ctx, repository.CrossingEventListFilter{
		SiteID:      siteUUID,
		CameraID:    cameraUUID,
		GateType:    query.GateType,
		VehicleType: query.VehicleType,
		Direction:   query.Direction,
		From:        fromTime,
		To:          toTime,
		SortBy:      "crossed_at",
		Order:       "desc",
		Offset:      0,
		Limit:       maxExportRows,
	})
	if err != nil {
		return nil, "", "", err
	}

	cameras, err := s.cameraRepo.ListAllBySite(ctx, nil, nil)
	if err != nil {
		return nil, "", "", err
	}

	cameraNames := make(map[string]string, len(cameras))
	siteNames := make(map[string]string, len(cameras))
	for _, cam := range cameras {
		cameraNames[cam.CameraCode] = cam.Name
		if cam.Site.Code != "" && cam.Site.Name != "" {
			siteNames[cam.Site.Code] = cam.Site.Name
		}
	}

	loc, tzLabel := resolveExportLocation(query.TZOffsetMin, query.TZName)
	now := time.Now().UTC()
	reportInput := ExcelReportInput{
		Events:      events,
		TotalCount:  total,
		CameraNames: cameraNames,
		SiteNames:   siteNames,
		SiteFilter:  strings.TrimSpace(query.SiteID),
		Vehicle:     query.VehicleType,
		Direction:   query.Direction,
		From:        fromTime,
		To:          toTime,
		ExportedAt:  now,
		Location:    loc,
		TZLabel:     tzLabel,
	}

	stamp := now.In(loc).Format("20060102-1504")
	if query.Format == "pdf" {
		payload, err := BuildCrossingEventsPDF(reportInput)
		if err != nil {
			return nil, "", "", err
		}
		return payload, "crossing-report-" + stamp + ".pdf", "application/pdf", nil
	}

	payload, err := BuildCrossingEventsWorkbook(reportInput)
	if err != nil {
		return nil, "", "", err
	}
	return payload, "crossing-report-" + stamp + ".xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", nil
}

func (s *crossingEventService) GetDashboardSummary(
	ctx context.Context,
	query dto.DashboardFilterQuery,
) (dto.DashboardSummaryResponse, error) {
	siteUUID, cameraUUID, fromTime, toTime, err := s.resolveFilters(
		ctx,
		query.SiteID,
		query.CameraID,
		query.From,
		query.To,
	)
	if err != nil {
		return dto.DashboardSummaryResponse{}, err
	}

	aggFilter := repository.DashboardAggregationFilter{
		SiteID:   siteUUID,
		CameraID: cameraUUID,
		From:     fromTime,
		To:       toTime,
	}

	vehicleRows, err := s.eventRepo.AggregateByVehicleAndDirection(ctx, aggFilter)
	if err != nil {
		return dto.DashboardSummaryResponse{}, err
	}

	cameraRows, err := s.eventRepo.AggregateByCameraAndDirection(ctx, aggFilter)
	if err != nil {
		return dto.DashboardSummaryResponse{}, err
	}

	cameras, err := s.cameraRepo.ListAllBySite(ctx, siteUUID, cameraUUID)
	if err != nil {
		return dto.DashboardSummaryResponse{}, err
	}

	byVehicle := map[string]dto.VehicleDirectionCount{
		"four_wheeler": {},
		"motorcycle":   {},
	}

	var totalIn, totalOut int64
	for _, row := range vehicleRows {
		counts := byVehicle[row.VehicleType]
		if row.Direction == "in" {
			counts.In += row.Total
			totalIn += row.Total
		} else if row.Direction == "out" {
			counts.Out += row.Total
			totalOut += row.Total
		}
		byVehicle[row.VehicleType] = counts
	}

	camCounts := make(map[uuid.UUID]dto.VehicleDirectionCount, len(cameras))
	for _, row := range cameraRows {
		entry := camCounts[row.CameraID]
		if row.Direction == "in" {
			entry.In += row.Total
		} else if row.Direction == "out" {
			entry.Out += row.Total
		}
		camCounts[row.CameraID] = entry
	}

	health := dto.CameraHealthSummary{Total: int64(len(cameras))}
	breakdown := make([]dto.CameraTrafficBreakdown, 0, len(cameras))
	for _, cam := range cameras {
		switch cam.Status {
		case "online":
			health.Online++
		case "reconnecting":
			health.Reconnecting++
		case "degraded":
			health.Degraded++
		default:
			health.Offline++
		}

		counts := camCounts[cam.ID]
		breakdown = append(breakdown, dto.CameraTrafficBreakdown{
			CameraID:      cam.CameraCode,
			CameraName:    cam.Name,
			SiteID:        cam.Site.Code,
			GateType:      cam.GateType,
			DirectionMode: cam.CountingZone.EffectiveDirectionMode(),
			Status:        cam.Status,
			EffectiveFPS:  cam.EffectiveFPS,
			CountIn:       counts.In,
			CountOut:      counts.Out,
		})
	}

	return dto.DashboardSummaryResponse{
		TotalIn:         totalIn,
		TotalOut:        totalOut,
		NetInside:       totalIn - totalOut,
		ByVehicleType:   byVehicle,
		CameraHealth:    health,
		CameraBreakdown: breakdown,
	}, nil
}

func (s *crossingEventService) GetHourlyTraffic(
	ctx context.Context,
	query dto.DashboardFilterQuery,
) ([]dto.HourlyTrafficBucket, error) {
	siteUUID, cameraUUID, fromTime, toTime, err := s.resolveFilters(
		ctx,
		query.SiteID,
		query.CameraID,
		query.From,
		query.To,
	)
	if err != nil {
		return nil, err
	}

	rows, err := s.eventRepo.AggregateHourly(ctx, repository.DashboardAggregationFilter{
		SiteID:   siteUUID,
		CameraID: cameraUUID,
		From:     fromTime,
		To:       toTime,
	})
	if err != nil {
		return nil, err
	}

	buckets := make([]dto.HourlyTrafficBucket, len(rows))
	for i, row := range rows {
		buckets[i] = dto.HourlyTrafficBucket{
			Hour:     row.Hour.UTC(),
			CountIn:  row.CountIn,
			CountOut: row.CountOut,
		}
	}
	return buckets, nil
}

func (s *crossingEventService) resolveFilters(
	ctx context.Context,
	rawSiteID string,
	rawCameraID string,
	rawFrom string,
	rawTo string,
) (*uuid.UUID, *uuid.UUID, *time.Time, *time.Time, error) {
	var siteUUID *uuid.UUID
	if trimmed := strings.TrimSpace(rawSiteID); trimmed != "" {
		site, err := s.siteRepo.FindByIdentifier(ctx, trimmed)
		if err != nil {
			return nil, nil, nil, nil, err
		}
		siteUUID = &site.ID
	}

	var cameraUUID *uuid.UUID
	if trimmed := strings.TrimSpace(rawCameraID); trimmed != "" {
		cam, err := s.cameraRepo.FindByIdentifier(ctx, trimmed)
		if err != nil {
			return nil, nil, nil, nil, err
		}
		cameraUUID = &cam.ID
	}

	fromTime, err := parseOptionalTime(rawFrom, "from")
	if err != nil {
		return nil, nil, nil, nil, err
	}
	toTime, err := parseOptionalTime(rawTo, "to")
	if err != nil {
		return nil, nil, nil, nil, err
	}

	if fromTime != nil && toTime != nil && fromTime.After(*toTime) {
		return nil, nil, nil, nil, apperror.NewBadRequest("from must not be after to", nil)
	}

	return siteUUID, cameraUUID, fromTime, toTime, nil
}

func parseOptionalTime(raw, field string) (*time.Time, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, nil
	}
	parsed, err := time.Parse(time.RFC3339Nano, trimmed)
	if err != nil {
		return nil, apperror.NewBadRequest(field+" must be an ISO 8601 timestamp", nil)
	}
	utc := parsed.UTC()
	return &utc, nil
}

func toCrossingEventResponse(event *model.CrossingEvent) dto.CrossingEventResponse {
	return dto.CrossingEventResponse{
		EventID:      event.ID.String(),
		SiteID:       event.SiteCode,
		CameraID:     event.CameraCode,
		GateType:     event.GateType,
		VehicleType:  event.VehicleType,
		Direction:    event.Direction,
		TrackID:      event.TrackID,
		Confidence:   event.Confidence,
		CrossedAt:    event.CrossedAt.UTC(),
		SnapshotPath: event.SnapshotPath,
		LaneCode:     event.LaneCode,
		LaneLabel:    event.LaneLabel,
	}
}
