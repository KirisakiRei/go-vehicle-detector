ALTER TABLE cameras DROP CONSTRAINT IF EXISTS cameras_camera_code_key;
DROP INDEX IF EXISTS idx_cameras_camera_code;
CREATE UNIQUE INDEX IF NOT EXISTS uq_cameras_camera_code_active
    ON cameras (camera_code)
    WHERE deleted_at IS NULL;

ALTER TABLE sites DROP CONSTRAINT IF EXISTS sites_code_key;
DROP INDEX IF EXISTS idx_sites_code;
CREATE UNIQUE INDEX IF NOT EXISTS uq_sites_code_active
    ON sites (code)
    WHERE deleted_at IS NULL;
