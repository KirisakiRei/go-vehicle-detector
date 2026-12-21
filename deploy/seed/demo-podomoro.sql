-- Demo Seeder: Mall Podomoro (3 sites, 6 cameras: 4 mobil + 2 motor, 7 days events, 4 roles, 8 users)
-- Idempotent: safely replaces previous demo data without breaking the built-in admin account.
-- Usage:
--   docker exec -i go-detector-postgres-1 psql -v ON_ERROR_STOP=1 -U go_detector -d go_detector < deploy/seed/demo-podomoro.sql

BEGIN;

DELETE FROM users WHERE username IN (
  'budi.santoso', 'siti.rahma', 'hendra.wijaya',
  'rizky.pratama', 'dewi.lestari', 'andi.nasution', 'fajar.lubis'
);
DELETE FROM crossing_events WHERE site_code LIKE 'site-podomoro-%';
DELETE FROM cameras WHERE camera_code LIKE 'cam-podomoro-%';
DELETE FROM sites WHERE code LIKE 'site-podomoro-%';

-- 1. Seed 3 Sites (Mall Podomoro)
INSERT INTO sites (id, code, name, location, created_at, updated_at) VALUES
  ('11111111-1111-4111-8111-111111111101', 'site-podomoro-timur', 'Mall Podomoro - Gate Mobil Timur', 'Jl. Putri Hijau No. 1, Pintu Timur, Medan', now() - interval '14 days', now()),
  ('11111111-1111-4111-8111-111111111102', 'site-podomoro-barat', 'Mall Podomoro - Gate Mobil Barat', 'Jl. Guru Patimpus, Pintu Barat, Medan', now() - interval '14 days', now()),
  ('11111111-1111-4111-8111-111111111103', 'site-podomoro-motor', 'Mall Podomoro - Gate Motor Utara', 'Parkir Basement Utara, Mall Podomoro, Medan', now() - interval '14 days', now());

-- 2. Seed 6 Cameras (4 Mobil, 2 Motor)
INSERT INTO cameras (
  id, camera_code, site_id, name, gate_type,
  rtsp_url, webrtc_url, source_rtsp_url,
  config_version, target_fps, confidence_threshold, min_track_frames,
  track_buffer_seconds, count_ttl_seconds,
  roi_polygon, counting_zone,
  status, effective_fps, last_frame_at, reconnect_count, last_heartbeat_at,
  assigned_worker, created_at, updated_at
) VALUES
  (
    '22222222-2222-4222-8222-222222222201', 'cam-podomoro-r4-timur-in', '11111111-1111-4111-8111-111111111101',
    'Gate Mobil Timur - Masuk', 'four_wheeler',
    'rtsp://mediamtx:8554/cam-podomoro-r4-timur-in', 'http://localhost:8889/cam-podomoro-r4-timur-in', '',
    2, 12.0, 0.35, 4, 6.0, 180.0,
    '[{"x":0.08,"y":0.22},{"x":0.92,"y":0.22},{"x":0.96,"y":0.95},{"x":0.04,"y":0.95}]'::jsonb,
    '{"entry_line":[{"x":0.14,"y":0.54},{"x":0.86,"y":0.54}],"exit_line":[{"x":0.14,"y":0.68},{"x":0.86,"y":0.68}],"in_direction":"entry_to_exit","direction_mode":"in"}'::jsonb,
    'online', 12.1, now() - interval '3 seconds', 0, now() - interval '3 seconds',
    'worker-staging-gpu-01', now() - interval '14 days', now()
  ),
  (
    '22222222-2222-4222-8222-222222222202', 'cam-podomoro-r4-timur-out', '11111111-1111-4111-8111-111111111101',
    'Gate Mobil Timur - Keluar', 'four_wheeler',
    'rtsp://mediamtx:8554/cam-podomoro-r4-timur-out', 'http://localhost:8889/cam-podomoro-r4-timur-out', '',
    2, 12.0, 0.35, 4, 6.0, 180.0,
    '[{"x":0.08,"y":0.22},{"x":0.92,"y":0.22},{"x":0.96,"y":0.95},{"x":0.04,"y":0.95}]'::jsonb,
    '{"entry_line":[{"x":0.14,"y":0.54},{"x":0.86,"y":0.54}],"exit_line":[{"x":0.14,"y":0.68},{"x":0.86,"y":0.68}],"in_direction":"entry_to_exit","direction_mode":"out"}'::jsonb,
    'online', 11.9, now() - interval '4 seconds', 0, now() - interval '4 seconds',
    'worker-staging-gpu-01', now() - interval '14 days', now()
  ),
  (
    '22222222-2222-4222-8222-222222222203', 'cam-podomoro-r4-barat-in', '11111111-1111-4111-8111-111111111102',
    'Gate Mobil Barat - Masuk', 'four_wheeler',
    'rtsp://mediamtx:8554/cam-podomoro-r4-barat-in', 'http://localhost:8889/cam-podomoro-r4-barat-in', '',
    2, 12.0, 0.35, 4, 6.0, 180.0,
    '[{"x":0.10,"y":0.24},{"x":0.90,"y":0.24},{"x":0.94,"y":0.94},{"x":0.06,"y":0.94}]'::jsonb,
    '{"entry_line":[{"x":0.16,"y":0.55},{"x":0.84,"y":0.55}],"exit_line":[{"x":0.16,"y":0.69},{"x":0.84,"y":0.69}],"in_direction":"entry_to_exit","direction_mode":"in"}'::jsonb,
    'online', 12.0, now() - interval '2 seconds', 0, now() - interval '2 seconds',
    'worker-staging-gpu-01', now() - interval '14 days', now()
  ),
  (
    '22222222-2222-4222-8222-222222222204', 'cam-podomoro-r4-barat-out', '11111111-1111-4111-8111-111111111102',
    'Gate Mobil Barat - Keluar', 'four_wheeler',
    'rtsp://mediamtx:8554/cam-podomoro-r4-barat-out', 'http://localhost:8889/cam-podomoro-r4-barat-out', '',
    2, 12.0, 0.35, 4, 6.0, 180.0,
    '[{"x":0.10,"y":0.24},{"x":0.90,"y":0.24},{"x":0.94,"y":0.94},{"x":0.06,"y":0.94}]'::jsonb,
    '{"entry_line":[{"x":0.16,"y":0.55},{"x":0.84,"y":0.55}],"exit_line":[{"x":0.16,"y":0.69},{"x":0.84,"y":0.69}],"in_direction":"entry_to_exit","direction_mode":"out"}'::jsonb,
    'online', 11.8, now() - interval '5 seconds', 1, now() - interval '5 seconds',
    'worker-staging-gpu-01', now() - interval '14 days', now()
  ),
  (
    '22222222-2222-4222-8222-222222222205', 'cam-podomoro-r2-utara-in', '11111111-1111-4111-8111-111111111103',
    'Gate Motor Utara - Masuk', 'motorcycle',
    'rtsp://mediamtx:8554/cam-podomoro-r2-utara-in', 'http://localhost:8889/cam-podomoro-r2-utara-in', '',
    3, 12.0, 0.32, 4, 6.0, 180.0,
    '[{"x":0.06,"y":0.20},{"x":0.94,"y":0.20},{"x":0.96,"y":0.95},{"x":0.04,"y":0.95}]'::jsonb,
    '{"entry_line":[{"x":0.12,"y":0.52},{"x":0.88,"y":0.52}],"exit_line":[{"x":0.12,"y":0.66},{"x":0.88,"y":0.66}],"in_direction":"entry_to_exit","direction_mode":"in"}'::jsonb,
    'online', 12.2, now() - interval '2 seconds', 0, now() - interval '2 seconds',
    'worker-staging-gpu-01', now() - interval '14 days', now()
  ),
  (
    '22222222-2222-4222-8222-222222222206', 'cam-podomoro-r2-utara-out', '11111111-1111-4111-8111-111111111103',
    'Gate Motor Utara - Keluar', 'motorcycle',
    'rtsp://mediamtx:8554/cam-podomoro-r2-utara-out', 'http://localhost:8889/cam-podomoro-r2-utara-out', '',
    3, 12.0, 0.32, 4, 6.0, 180.0,
    '[{"x":0.06,"y":0.20},{"x":0.94,"y":0.20},{"x":0.96,"y":0.95},{"x":0.04,"y":0.95}]'::jsonb,
    '{"entry_line":[{"x":0.12,"y":0.52},{"x":0.88,"y":0.52}],"exit_line":[{"x":0.12,"y":0.66},{"x":0.88,"y":0.66}],"in_direction":"entry_to_exit","direction_mode":"out"}'::jsonb,
    'online', 12.0, now() - interval '3 seconds', 0, now() - interval '3 seconds',
    'worker-staging-gpu-01', now() - interval '14 days', now()
  );

-- 3. Seed 7 days of realistic randomized crossing events (D-6..D0)
--    Cars: ~50/day avg (weekend peak, varied daily, partial up to current time today)
--    Motorcycles: ~200/day avg (weekend peak, varied daily, partial up to current time today)
DO $seed$
DECLARE
  v_now_wib timestamp := (now() AT TIME ZONE 'Asia/Jakarta');
  v_today date := v_now_wib::date;
  v_day_offset int;
  v_day date;
  v_dow int;
  v_car_target int;
  v_moto_target int;
  v_i int;
  v_hour int;
  v_minute int;
  v_second int;
  v_ts_wib timestamp;
  v_ts_tz timestamptz;
  v_dir text;
  v_pick double precision;
  v_cam_id uuid;
  v_cam_code text;
  v_site_id uuid;
  v_site_code text;
  v_lane_code text;
  v_lane_label text;
  v_conf double precision;
  v_track int := 100;
  v_hour_weights int[] := ARRAY[3, 6, 9, 12, 14, 13, 10, 11, 14, 16, 17, 15, 11, 7, 3];
  v_total_weight int := 161;
  v_r int;
  v_acc int;
  v_idx int;
BEGIN
  FOR v_day_offset IN REVERSE 6..0 LOOP
    v_day := v_today - v_day_offset;
    v_dow := EXTRACT(DOW FROM v_day)::int;

    IF v_dow IN (0, 6) THEN
      v_car_target := 56 + floor(random() * 14)::int;
      v_moto_target := 215 + floor(random() * 35)::int;
    ELSIF v_dow = 5 THEN
      v_car_target := 50 + floor(random() * 12)::int;
      v_moto_target := 195 + floor(random() * 30)::int;
    ELSE
      v_car_target := 39 + floor(random() * 16)::int;
      v_moto_target := 168 + floor(random() * 44)::int;
    END IF;

    -- Car events (four_wheeler)
    FOR v_i IN 1..v_car_target LOOP
      v_r := floor(random() * v_total_weight)::int;
      v_acc := 0;
      v_hour := 12;
      FOR v_idx IN 1..array_length(v_hour_weights, 1) LOOP
        v_acc := v_acc + v_hour_weights[v_idx];
        IF v_r < v_acc THEN
          v_hour := 7 + v_idx;
          EXIT;
        END IF;
      END LOOP;

      v_minute := floor(random() * 60)::int;
      v_second := floor(random() * 60)::int;
      v_ts_wib := v_day + make_time(v_hour, v_minute, v_second);

      IF v_ts_wib > (v_now_wib - interval '2 minutes') THEN
        CONTINUE;
      END IF;
      v_ts_tz := v_ts_wib AT TIME ZONE 'Asia/Jakarta';

      IF v_hour <= 13 THEN
        v_dir := CASE WHEN random() < 0.62 THEN 'in' ELSE 'out' END;
      ELSIF v_hour <= 17 THEN
        v_dir := CASE WHEN random() < 0.50 THEN 'in' ELSE 'out' END;
      ELSE
        v_dir := CASE WHEN random() < 0.38 THEN 'in' ELSE 'out' END;
      END IF;

      v_pick := random();
      IF v_pick < 0.58 THEN
        v_site_id := '11111111-1111-4111-8111-111111111101';
        v_site_code := 'site-podomoro-timur';
        IF v_dir = 'in' THEN
          v_cam_id := '22222222-2222-4222-8222-222222222201';
          v_cam_code := 'cam-podomoro-r4-timur-in';
          v_lane_code := 'jalur-timur-in';
          v_lane_label := 'Jalur Masuk Timur';
        ELSE
          v_cam_id := '22222222-2222-4222-8222-222222222202';
          v_cam_code := 'cam-podomoro-r4-timur-out';
          v_lane_code := 'jalur-timur-out';
          v_lane_label := 'Jalur Keluar Timur';
        END IF;
      ELSE
        v_site_id := '11111111-1111-4111-8111-111111111102';
        v_site_code := 'site-podomoro-barat';
        IF v_dir = 'in' THEN
          v_cam_id := '22222222-2222-4222-8222-222222222203';
          v_cam_code := 'cam-podomoro-r4-barat-in';
          v_lane_code := 'jalur-barat-in';
          v_lane_label := 'Jalur Masuk Barat';
        ELSE
          v_cam_id := '22222222-2222-4222-8222-222222222204';
          v_cam_code := 'cam-podomoro-r4-barat-out';
          v_lane_code := 'jalur-barat-out';
          v_lane_label := 'Jalur Keluar Barat';
        END IF;
      END IF;

      v_track := v_track + 1;
      v_conf := round((0.76 + random() * 0.21)::numeric, 2)::double precision;

      INSERT INTO crossing_events (
        id, site_id, site_code, camera_id, camera_code,
        gate_type, vehicle_type, direction, track_id, confidence,
        crossed_at, snapshot_path, created_at, lane_code, lane_label
      ) VALUES (
        gen_random_uuid(), v_site_id, v_site_code, v_cam_id, v_cam_code,
        'four_wheeler', 'four_wheeler', v_dir, v_track, v_conf,
        v_ts_tz, '', v_ts_tz, v_lane_code, v_lane_label
      );
    END LOOP;

    -- Motorcycle events (motorcycle)
    FOR v_i IN 1..v_moto_target LOOP
      v_r := floor(random() * v_total_weight)::int;
      v_acc := 0;
      v_hour := 12;
      FOR v_idx IN 1..array_length(v_hour_weights, 1) LOOP
        v_acc := v_acc + v_hour_weights[v_idx];
        IF v_r < v_acc THEN
          v_hour := 7 + v_idx;
          EXIT;
        END IF;
      END LOOP;

      v_minute := floor(random() * 60)::int;
      v_second := floor(random() * 60)::int;
      v_ts_wib := v_day + make_time(v_hour, v_minute, v_second);

      IF v_ts_wib > (v_now_wib - interval '1 minute') THEN
        CONTINUE;
      END IF;
      v_ts_tz := v_ts_wib AT TIME ZONE 'Asia/Jakarta';

      IF v_hour <= 13 THEN
        v_dir := CASE WHEN random() < 0.64 THEN 'in' ELSE 'out' END;
      ELSIF v_hour <= 17 THEN
        v_dir := CASE WHEN random() < 0.49 THEN 'in' ELSE 'out' END;
      ELSE
        v_dir := CASE WHEN random() < 0.36 THEN 'in' ELSE 'out' END;
      END IF;

      v_site_id := '11111111-1111-4111-8111-111111111103';
      v_site_code := 'site-podomoro-motor';
      IF v_dir = 'in' THEN
        v_cam_id := '22222222-2222-4222-8222-222222222205';
        v_cam_code := 'cam-podomoro-r2-utara-in';
        v_lane_code := 'jalur-motor-in';
        v_lane_label := 'Jalur Masuk Motor';
      ELSE
        v_cam_id := '22222222-2222-4222-8222-222222222206';
        v_cam_code := 'cam-podomoro-r2-utara-out';
        v_lane_code := 'jalur-motor-out';
        v_lane_label := 'Jalur Keluar Motor';
      END IF;

      v_track := v_track + 1;
      v_conf := round((0.72 + random() * 0.24)::numeric, 2)::double precision;

      INSERT INTO crossing_events (
        id, site_id, site_code, camera_id, camera_code,
        gate_type, vehicle_type, direction, track_id, confidence,
        crossed_at, snapshot_path, created_at, lane_code, lane_label
      ) VALUES (
        gen_random_uuid(), v_site_id, v_site_code, v_cam_id, v_cam_code,
        'motorcycle', 'motorcycle', v_dir, v_track, v_conf,
        v_ts_tz, '', v_ts_tz, v_lane_code, v_lane_label
      );
    END LOOP;
  END LOOP;
END $seed$;

-- 4. Seed / refine 4 Role Tiers (keep default codes so Go startup seeder stays happy)
UPDATE roles
SET
  name = 'Operator Control Room',
  description = 'Memantau live kamera, ringkasan dashboard, riwayat lalu lintas, serta ekspor laporan.',
  updated_at = now()
WHERE code = 'operator';

UPDATE roles
SET
  name = 'Manajemen Mall',
  description = 'Akses baca untuk dashboard lalu lintas kendaraan dan ekspor laporan harian/mingguan.',
  updated_at = now()
WHERE code = 'viewer';

INSERT INTO roles (id, code, name, description, is_system, permissions, created_at, updated_at)
VALUES (
  '33333333-3333-4333-8333-333333333301',
  'supervisor_parkir',
  'Supervisor Parkir',
  'Mengelola operasional gate, kalibrasi kamera, lokasi parkir, monitoring sistem, dan ekspor laporan.',
  false,
  '["dashboard:view","live_monitor:view","events:view","events:export","cameras:view","cameras:create","cameras:edit","sites:view","sites:edit","system:view","video_lab:view"]'::jsonb,
  now() - interval '14 days',
  now()
)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  permissions = EXCLUDED.permissions,
  updated_at = now();

-- 5. Seed 7 realistic demo users (+ built-in admin = 8 users total; password matches admin: password2026)
DO $users$
DECLARE
  v_hash text;
  v_role_supervisor uuid;
  v_role_operator uuid;
  v_role_viewer uuid;
BEGIN
  SELECT password_hash INTO v_hash FROM users WHERE username = 'admin' LIMIT 1;
  SELECT id INTO v_role_supervisor FROM roles WHERE code = 'supervisor_parkir' LIMIT 1;
  SELECT id INTO v_role_operator FROM roles WHERE code = 'operator' LIMIT 1;
  SELECT id INTO v_role_viewer FROM roles WHERE code = 'viewer' LIMIT 1;

  INSERT INTO users (
    id, username, full_name, password_hash, role_id,
    allowed_site_ids, allowed_gate_types, is_active, last_login_at, created_at, updated_at
  ) VALUES
    (
      '44444444-4444-4444-8444-444444444401', 'budi.santoso', 'Budi Santoso', v_hash, v_role_supervisor,
      '[]'::jsonb, '[]'::jsonb, true, now() - interval '25 minutes', now() - interval '14 days', now()
    ),
    (
      '44444444-4444-4444-8444-444444444402', 'siti.rahma', 'Siti Rahmawati', v_hash, v_role_viewer,
      '[]'::jsonb, '[]'::jsonb, true, now() - interval '2 hours', now() - interval '14 days', now()
    ),
    (
      '44444444-4444-4444-8444-444444444403', 'hendra.wijaya', 'Hendra Wijaya', v_hash, v_role_viewer,
      '["site-podomoro-timur","site-podomoro-barat"]'::jsonb,
      '["four_wheeler"]'::jsonb, true, now() - interval '1 day', now() - interval '12 days', now()
    ),
    (
      '44444444-4444-4444-8444-444444444404', 'rizky.pratama', 'Rizky Pratama', v_hash, v_role_operator,
      '["site-podomoro-timur"]'::jsonb,
      '["four_wheeler"]'::jsonb, true, now() - interval '10 minutes', now() - interval '10 days', now()
    ),
    (
      '44444444-4444-4444-8444-444444444405', 'dewi.lestari', 'Dewi Lestari', v_hash, v_role_operator,
      '["site-podomoro-barat"]'::jsonb,
      '["four_wheeler"]'::jsonb, true, now() - interval '45 minutes', now() - interval '10 days', now()
    ),
    (
      '44444444-4444-4444-8444-444444444406', 'andi.nasution', 'Andi Nasution', v_hash, v_role_operator,
      '["site-podomoro-motor"]'::jsonb,
      '["motorcycle"]'::jsonb, true, now() - interval '15 minutes', now() - interval '9 days', now()
    ),
    (
      '44444444-4444-4444-8444-444444444407', 'fajar.lubis', 'Fajar Lubis', v_hash, v_role_operator,
      '["site-podomoro-timur","site-podomoro-barat"]'::jsonb,
      '[]'::jsonb, false, now() - interval '5 days', now() - interval '14 days', now()
    );
END $users$;

COMMIT;
