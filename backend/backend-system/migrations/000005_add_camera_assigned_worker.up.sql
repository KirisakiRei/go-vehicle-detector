ALTER TABLE cameras
    ADD COLUMN IF NOT EXISTS assigned_worker VARCHAR(64) NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_cameras_assigned_worker
    ON cameras (assigned_worker);
