-- Dữ liệu demo cho bảng study_sessions (tùy chọn chạy trên Supabase SQL Editor để thử YC11).
-- Chỉ chèn khi bảng study_sessions đang rỗng để tránh trùng dữ liệu.

INSERT INTO public.study_sessions
  (started_at, ended_at, target_min, duration_min, rating, avg_temp, avg_hum)
SELECT v.started_at, v.ended_at, v.target_min, v.duration_min, v.rating, v.avg_temp, v.avg_hum
FROM (
  VALUES
    ('2026-12-01T20:15:00+07:00'::timestamptz, '2026-12-01T20:40:00+07:00'::timestamptz, 25, 25, 5, 25.2, 58.0),
    ('2026-12-02T20:30:00+07:00'::timestamptz, '2026-12-02T20:55:00+07:00'::timestamptz, 25, 25, 5, 24.8, 56.0),
    ('2026-12-03T21:00:00+07:00'::timestamptz, '2026-12-03T21:25:00+07:00'::timestamptz, 25, 25, 4, 25.5, 59.0),
    ('2026-12-04T08:30:00+07:00'::timestamptz, '2026-12-04T08:55:00+07:00'::timestamptz, 25, 25, 4, 27.0, 64.0),
    ('2026-12-04T09:15:00+07:00'::timestamptz, '2026-12-04T09:35:00+07:00'::timestamptz, 25, 20, 3, 27.4, 66.0),
    ('2026-12-05T14:00:00+07:00'::timestamptz, '2026-12-05T14:15:00+07:00'::timestamptz, 25, 15, 2, 32.0, 82.0),
    ('2026-12-05T14:30:00+07:00'::timestamptz, '2026-12-05T14:40:00+07:00'::timestamptz, 25, 10, 2, 33.0, 84.0)
) AS v(started_at, ended_at, target_min, duration_min, rating, avg_temp, avg_hum)
WHERE NOT EXISTS (SELECT 1 FROM public.study_sessions);
