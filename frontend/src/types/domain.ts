/** Shared domain enums and DTO interfaces aligned with root AGENTS.md & backend-system. */

export type GateType = "four_wheeler" | "motorcycle" | "mixed";
export type VehicleType = "four_wheeler" | "motorcycle";
export type Direction = "in" | "out";
export type DirectionMode = "in" | "out" | "both";
export type CameraStatus = "online" | "reconnecting" | "offline" | "degraded";
export type InDirection = "entry_to_exit" | "exit_to_entry";

export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface CountingBranch {
  id: string;
  label: string;
  color: string;
  line: [NormalizedPoint, NormalizedPoint];
}

export interface CountingLane {
  id: string;
  label: string;
  direction: Direction;
  color: string;
  entry_line: [NormalizedPoint, NormalizedPoint];
  exit_line: [NormalizedPoint, NormalizedPoint];
}

export interface CountingZone {
  entry_line: [NormalizedPoint, NormalizedPoint];
  exit_line: [NormalizedPoint, NormalizedPoint];
  in_direction: InDirection;
  direction_mode?: DirectionMode;
  show_lines_overlay?: boolean;
  branches?: CountingBranch[];
  lanes?: CountingLane[];
}

export interface Site {
  id: string;
  code: string;
  name: string;
  location: string;
  created_at: string;
  updated_at: string;
}

export interface Camera {
  id: string;
  camera_id: string;
  site_id: string;
  site_uuid: string;
  name: string;
  gate_type: GateType;
  assigned_worker?: string;
  source_rtsp_url?: string;
  rtsp_url: string;
  webrtc_url: string;
  config_version: number;
  target_fps: number;
  confidence_threshold: number;
  min_track_frames: number;
  track_buffer_seconds: number;
  count_ttl_seconds: number;
  roi_polygon: NormalizedPoint[];
  counting_zone: CountingZone;
  status: CameraStatus;
  effective_fps: number;
  last_frame_at: string | null;
  reconnect_count: number;
  last_heartbeat_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CrossingEvent {
  event_id: string;
  site_id: string;
  camera_id: string;
  gate_type: GateType;
  vehicle_type: VehicleType;
  direction: Direction;
  track_id: number;
  confidence: number;
  crossed_at: string;
  snapshot_path: string | null;
  lane_code?: string | null;
  lane_label?: string | null;
}

export interface VehicleDirectionCount {
  in: number;
  out: number;
}

export interface CameraTrafficBreakdown {
  camera_id: string;
  camera_name: string;
  site_id: string;
  gate_type: GateType;
  direction_mode?: DirectionMode;
  status: CameraStatus;
  effective_fps: number;
  count_in: number;
  count_out: number;
}

export interface CameraHealthSummary {
  total: number;
  online: number;
  reconnecting: number;
  offline: number;
  degraded: number;
}

export interface DashboardSummary {
  total_in: number;
  total_out: number;
  net_inside: number;
  by_vehicle_type: Record<VehicleType, VehicleDirectionCount>;
  camera_health: CameraHealthSummary;
  camera_breakdown: CameraTrafficBreakdown[];
}

export interface HourlyTrafficBucket {
  hour: string;
  count_in: number;
  count_out: number;
}

export interface DiscoveredCamera {
  ip: string;
  name: string;
  hardware: string;
  xaddr: string;
  suggested_rtsp_path: string;
}
