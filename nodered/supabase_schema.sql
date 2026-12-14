-- Supabase PostgreSQL schema hợp nhất cho Pomodoro-Box (Minh + Hào)
-- Gồm 4 bảng: users, sessions (Hào - YC9), sensor_data, study_sessions (Minh - YC4, YC5, YC11)

-- 1. Tài khoản người dùng (Hào - YC9)
CREATE TABLE IF NOT EXISTS public.users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE, -- Chuẩn hóa email (chữ thường, bỏ khoảng trắng) tại Node-RED
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Phiên đăng nhập (Hào - YC9)
CREATE TABLE IF NOT EXISTS public.sessions (
  token TEXT PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON public.sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON public.sessions (expires_at);

-- 3. Dữ liệu cảm biến DHT22 theo chuỗi thời gian (Minh - YC4, YC5)
CREATE TABLE IF NOT EXISTS public.sensor_data (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  temp DOUBLE PRECISION NOT NULL,
  hum DOUBLE PRECISION NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Nâng cấp an toàn nếu bảng sensor_data đã tồn tại trước khi thêm user_id
ALTER TABLE public.sensor_data
  ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sensor_data_created_at
  ON public.sensor_data (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sensor_data_user_created_at
  ON public.sensor_data (user_id, created_at DESC);

-- 4. Nhật ký phiên học & đánh giá tập trung (Minh + Hào - YC4, YC11)
CREATE TABLE IF NOT EXISTS public.study_sessions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  target_min INTEGER NOT NULL DEFAULT 25,
  duration_min INTEGER,
  rating SMALLINT CHECK (rating BETWEEN 1 AND 5),
  avg_temp DOUBLE PRECISION,
  avg_hum DOUBLE PRECISION
);

-- Nâng cấp an toàn nếu bảng study_sessions đã tồn tại trước khi hợp nhất
ALTER TABLE public.study_sessions
  ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_study_sessions_started_at
  ON public.study_sessions (started_at DESC);

CREATE INDEX IF NOT EXISTS idx_study_sessions_user_id
  ON public.study_sessions (user_id);

-- Bật RLS đồng bộ cho cả 4 bảng (Node-RED dùng SUPABASE_SERVICE_ROLE_KEY để bỏ qua RLS, chặn anon key)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sensor_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_sessions ENABLE ROW LEVEL SECURITY;
