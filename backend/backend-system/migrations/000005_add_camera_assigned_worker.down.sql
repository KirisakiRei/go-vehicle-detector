DROP INDEX IF EXISTS idx_cameras_assigned_worker;

ALTER TABLE cameras
    DROP COLUMN IF EXISTS assigned_worker;
