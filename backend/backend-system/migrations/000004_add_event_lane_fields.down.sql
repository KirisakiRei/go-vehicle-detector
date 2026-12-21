ALTER TABLE crossing_events
    DROP COLUMN IF EXISTS lane_label,
    DROP COLUMN IF EXISTS lane_code;
