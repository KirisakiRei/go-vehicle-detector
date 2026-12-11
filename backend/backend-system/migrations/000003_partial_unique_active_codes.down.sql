DROP INDEX IF EXISTS uq_cameras_camera_code_active;
ALTER TABLE cameras ADD CONSTRAINT cameras_camera_code_key UNIQUE (camera_code);

DROP INDEX IF EXISTS uq_sites_code_active;
ALTER TABLE sites ADD CONSTRAINT sites_code_key UNIQUE (code);
