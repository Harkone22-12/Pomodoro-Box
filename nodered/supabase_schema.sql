-- Supabase PostgreSQL schema for Pomodoro-Box (YC4, YC5, YC11)
-- Owner: Minh

CREATE TABLE IF NOT EXISTS public.sensor_data (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  temp DOUBLE PRECISION NOT NULL,
  hum DOUBLE PRECISION NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sensor_data_created_at
  ON public.sensor_data (created_at DESC);

CREATE TABLE IF NOT EXISTS public.study_sessions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rfid_uid TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  target_min INTEGER NOT NULL DEFAULT 25,
  duration_min INTEGER,
  rating SMALLINT CHECK (rating BETWEEN 1 AND 5),
  avg_temp DOUBLE PRECISION,
  avg_hum DOUBLE PRECISION
);

CREATE INDEX IF NOT EXISTS idx_study_sessions_started_at
  ON public.study_sessions (started_at DESC);

-- Dữ liệu demo cho bảng study_sessions (chạy 1 lần trên Supabase SQL Editor để thử YC11)
INSERT INTO public.study_sessions
  (rfid_uid, started_at, ended_at, target_min, duration_min, rating, avg_temp, avg_hum)
VALUES
  ('A1B2C3D4', '2026-12-01T20:15:00+07:00', '2026-12-01T20:40:00+07:00', 25, 25, 5, 25.2, 58.0),
  ('A1B2C3D4', '2026-12-02T20:30:00+07:00', '2026-12-02T20:55:00+07:00', 25, 25, 5, 24.8, 56.0),
  ('A1B2C3D4', '2026-12-03T21:00:00+07:00', '2026-12-03T21:25:00+07:00', 25, 25, 4, 25.5, 59.0),
  ('A1B2C3D4', '2026-12-04T08:30:00+07:00', '2026-12-04T08:55:00+07:00', 25, 25, 4, 27.0, 64.0),
  ('A1B2C3D4', '2026-12-04T09:15:00+07:00', '2026-12-04T09:35:00+07:00', 25, 20, 3, 27.4, 66.0),
  ('A1B2C3D4', '2026-12-05T14:00:00+07:00', '2026-12-05T14:15:00+07:00', 25, 15, 2, 32.0, 82.0),
  ('A1B2C3D4', '2026-12-05T14:30:00+07:00', '2026-12-05T14:40:00+07:00', 25, 10, 2, 33.0, 84.0);
