-- Supabase PostgreSQL companion schema for Pomodoro-Box (ID 2, ID 4, ID 6, ID 9, ID 10)
-- Owner: duong
-- Run after nodered/supabase_schema.sql in Supabase SQL Editor.

-- 1. Optional lighting metadata on study_sessions (safe additive migration)
ALTER TABLE public.study_sessions
  ADD COLUMN IF NOT EXISTS avg_light_adc INTEGER;

-- 2. Authorized RFID cards (ID 2 / YCCB)
CREATE TABLE IF NOT EXISTS public.rfid_cards (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT 'Thẻ sinh viên',
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed two default sample cards matching the proposal wireframe (idempotent)
INSERT INTO public.rfid_cards (uid, label)
VALUES
  ('A1B2C3D4', 'Thẻ sinh viên'),
  ('9F3E21B7', 'Móc khóa dự phòng')
ON CONFLICT (uid) DO NOTHING;

-- 3. Command & event logs (MQTT, Telegram, Weekly Email)
CREATE TABLE IF NOT EXISTS public.event_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  channel TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_event_logs_created_at
  ON public.event_logs (created_at DESC);

-- 4. Singleton alert & environment threshold settings (ID 4, ID 9, ID 10)
CREATE TABLE IF NOT EXISTS public.alert_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  telegram_enabled BOOLEAN NOT NULL DEFAULT true,
  telegram_chat_id TEXT NOT NULL DEFAULT '',
  sit_limit_min INTEGER NOT NULL DEFAULT 60 CHECK (sit_limit_min BETWEEN 10 AND 240),
  weekly_email_enabled BOOLEAN NOT NULL DEFAULT true,
  weekly_email_to TEXT NOT NULL DEFAULT '',
  temp_high_c DOUBLE PRECISION NOT NULL DEFAULT 30 CHECK (temp_high_c BETWEEN 26 AND 36),
  light_low_adc INTEGER NOT NULL DEFAULT 1200 CHECK (light_low_adc BETWEEN 400 AND 2400),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.alert_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;
