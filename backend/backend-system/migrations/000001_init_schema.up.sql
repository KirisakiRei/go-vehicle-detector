CREATE TABLE IF NOT EXISTS sites (
    id UUID PRIMARY KEY,
    code VARCHAR(64) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    location VARCHAR(255) NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_sites_deleted_at ON sites (deleted_at);

CREATE TABLE IF NOT EXISTS cameras (
    id UUID PRIMARY KEY,
    camera_code VARCHAR(64) NOT NULL UNIQUE,
    site_id UUID NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
    name VARCHAR(120) NOT NULL,
    gate_type VARCHAR(32) NOT NULL CHECK (gate_type IN ('four_wheeler', 'motorcycle', 'mixed')),
    rtsp_url TEXT NOT NULL DEFAULT '',
    webrtc_url TEXT NOT NULL DEFAULT '',
    config_version INT NOT NULL DEFAULT 1,
    target_fps DOUBLE PRECISION NOT NULL DEFAULT 12.0,
    confidence_threshold DOUBLE PRECISION NOT NULL DEFAULT 0.35,
    min_track_frames INT NOT NULL DEFAULT 4,
    track_buffer_seconds DOUBLE PRECISION NOT NULL DEFAULT 6.0,
    count_ttl_seconds DOUBLE PRECISION NOT NULL DEFAULT 180.0,
    roi_polygon JSONB NOT NULL DEFAULT '[]'::jsonb,
    counting_zone JSONB NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'reconnecting', 'offline', 'degraded')),
    effective_fps DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    last_frame_at TIMESTAMPTZ NULL,
    reconnect_count INT NOT NULL DEFAULT 0,
    last_heartbeat_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_cameras_site_id ON cameras (site_id);
CREATE INDEX IF NOT EXISTS idx_cameras_status ON cameras (status);
CREATE INDEX IF NOT EXISTS idx_cameras_deleted_at ON cameras (deleted_at);

CREATE TABLE IF NOT EXISTS crossing_events (
    id UUID PRIMARY KEY,
    site_id UUID NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
    site_code VARCHAR(64) NOT NULL,
    camera_id UUID NOT NULL REFERENCES cameras(id) ON DELETE RESTRICT,
    camera_code VARCHAR(64) NOT NULL,
    gate_type VARCHAR(32) NOT NULL CHECK (gate_type IN ('four_wheeler', 'motorcycle', 'mixed')),
    vehicle_type VARCHAR(32) NOT NULL CHECK (vehicle_type IN ('four_wheeler', 'motorcycle')),
    direction VARCHAR(16) NOT NULL CHECK (direction IN ('in', 'out')),
    track_id INT NOT NULL,
    confidence DOUBLE PRECISION NOT NULL,
    crossed_at TIMESTAMPTZ NOT NULL,
    snapshot_path TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crossing_events_crossed_at ON crossing_events (crossed_at DESC);
CREATE INDEX IF NOT EXISTS idx_crossing_events_site_crossed ON crossing_events (site_id, crossed_at DESC);
CREATE INDEX IF NOT EXISTS idx_crossing_events_camera_crossed ON crossing_events (camera_id, crossed_at DESC);
CREATE INDEX IF NOT EXISTS idx_crossing_events_vehicle_dir ON crossing_events (vehicle_type, direction);
