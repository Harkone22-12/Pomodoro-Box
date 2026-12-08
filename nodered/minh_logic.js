// Logic JS thuần dùng chung/đối chiếu 1-1 với các function node trong flows_minh.json.
// Chạy kiểm tra: `node --test nodered/minh_logic.test.js`.

function round1(val) {
  return Math.round(val * 10) / 10;
}

/** Kiểm tra gói tin DHT22 từ ESP32 (dải hợp lệ -40..80°C, 0..100%) và gắn thời gian ISO. */
function validateDht(payload, ts = new Date().toISOString()) {
  if (!payload || typeof payload !== "object") return null;
  const { temp, hum } = payload;
  if (!Number.isFinite(temp) || !Number.isFinite(hum)) return null;
  if (temp < -40 || temp > 80 || hum < 0 || hum > 100) return null;
  return { temp, hum, ts };
}

/** Tính thống kê 24h và danh sách điểm vẽ biểu đồ từ bảng sensor_data (YC5). */
function formatChart24h(rows) {
  const list = Array.isArray(rows)
    ? rows.filter((r) => r && Number.isFinite(Number(r.temp)) && Number.isFinite(Number(r.hum)) && r.created_at)
    : [];

  if (list.length === 0) {
    return {
      summary: { avgTemp: null, minTemp: null, maxTemp: null, avgHum: null, count: 0 },
      points: [],
    };
  }

  const sorted = list.slice().sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

  let sumTemp = 0;
  let sumHum = 0;
  let minTemp = Number(sorted[0].temp);
  let maxTemp = Number(sorted[0].temp);
  const points = [];

  for (const r of sorted) {
    const t = Number(r.temp);
    const h = Number(r.hum);
    sumTemp += t;
    sumHum += h;
    if (t < minTemp) minTemp = t;
    if (t > maxTemp) maxTemp = t;
    points.push({ ts: r.created_at, temp: t, hum: h });
  }

  return {
    summary: {
      avgTemp: round1(sumTemp / sorted.length),
      minTemp: round1(minTemp),
      maxTemp: round1(maxTemp),
      avgHum: round1(sumHum / sorted.length),
      count: sorted.length,
    },
    points,
  };
}

function addScore(groups, key, min, max, label, q) {
  if (!groups[key]) groups[key] = { min, max, label, sum: 0, count: 0 };
  groups[key].sum += q;
  groups[key].count += 1;
}

function pickBest(groups, globalMean, m = 3) {
  let best = null;
  let bestAvg = -1;
  for (const g of Object.values(groups)) {
    const avg = (g.sum + m * globalMean) / (g.count + m);
    if (avg > bestAvg) {
      bestAvg = avg;
      best = { ...g, avg };
    }
  }
  return best;
}

/** Phân tích điều kiện học tối ưu từ bảng study_sessions (YC11). */
function analyzeOptimal(sessions, tzOffsetHours = 7) {
  const list = Array.isArray(sessions) ? sessions : [];

  // 1. Lọc các phiên đã hoàn thành và có đủ dữ liệu hợp lệ
  const valid = list.filter(
    (s) =>
      s &&
      s.duration_min > 0 &&
      s.rating >= 1 &&
      s.rating <= 5 &&
      s.avg_temp != null &&
      s.avg_hum != null &&
      Number.isFinite(Number(s.avg_temp)) &&
      Number.isFinite(Number(s.avg_hum)) &&
      s.started_at &&
      !Number.isNaN(new Date(s.started_at).getTime())
  );

  // 2. Xử lý khởi đầu lạnh khi ít hơn 5 phiên
  if (valid.length < 5) {
    return {
      coldStart: true,
      sampleCount: valid.length,
      optimal: null,
      recommendation:
        "Chưa đủ dữ liệu phiên học (cần tối thiểu 5 phiên). Khuyến nghị mặc định: 24–27°C, độ ẩm 50–65%.",
    };
  }

  // 3. Gom nhóm theo nhiệt độ (2°C), độ ẩm (10%), khung giờ (2h)
  const tempGroups = {};
  const humGroups = {};
  const hourGroups = {};
  let totalQ = 0;

  for (const s of valid) {
    const target = s.target_min > 0 ? s.target_min : 25;
    const completion = Math.min(1, s.duration_min / target);
    const ratingNorm = s.rating / 5;
    const q = 0.5 * completion + 0.5 * ratingNorm;
    totalQ += q;

    const avgTemp = Number(s.avg_temp);
    const avgHum = Number(s.avg_hum);
    const tLow = Math.floor(avgTemp / 2) * 2;
    const hLow = Math.floor(avgHum / 10) * 10;
    const localHour = (new Date(s.started_at).getUTCHours() + tzOffsetHours + 24) % 24;
    const hrLow = Math.floor(localHour / 2) * 2;
    const hrLabel = `${String(hrLow).padStart(2, "0")}:00-${String(hrLow + 2).padStart(2, "0")}:00`;

    addScore(tempGroups, tLow, tLow, tLow + 2, `${tLow}–${tLow + 2}°C`, q);
    addScore(humGroups, hLow, hLow, hLow + 10, `${hLow}–${hLow + 10}%`, q);
    addScore(hourGroups, hrLow, hrLow, hrLow + 2, hrLabel, q);
  }

  // 4. Chọn nhóm có điểm Bayesian Average cao nhất (m = 3)
  const globalMean = totalQ / valid.length;
  const bestTemp = pickBest(tempGroups, globalMean);
  const bestHum = pickBest(humGroups, globalMean);
  const bestHr = pickBest(hourGroups, globalMean);
  const avgQuality = Math.round(((bestTemp.avg + bestHum.avg + bestHr.avg) / 3) * 100) / 100;

  return {
    coldStart: false,
    sampleCount: valid.length,
    optimal: {
      tempRange: [bestTemp.min, bestTemp.max],
      humRange: [bestHum.min, bestHum.max],
      bestHour: bestHr.label,
      avgQuality,
    },
    recommendation: `Điều kiện tối ưu của bạn: ${bestTemp.label}, độ ẩm ${bestHum.label}, khung giờ vàng ${bestHr.label}.`,
  };
}

/** Tạo object dòng mới để ghi vào bảng study_sessions (YC4). */
function buildSessionRow(body = {}, latestDht = {}, now = new Date()) {
  const rawDuration = body.duration_min == null || body.duration_min === "" ? 25 : Number(body.duration_min);
  if (!Number.isFinite(rawDuration) || rawDuration < 1 || rawDuration > 480) return null;
  const durationMin = Math.round(rawDuration);

  const rawTarget = body.target_min == null || body.target_min === "" ? 25 : Number(body.target_min);
  if (!Number.isFinite(rawTarget) || rawTarget < 1 || rawTarget > 480) return null;
  const targetMin = Math.round(rawTarget);

  const rating = body.rating == null || body.rating === "" ? 5 : Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;

  const endedDate = body.ended_at ? new Date(body.ended_at) : now;
  if (Number.isNaN(endedDate.getTime())) return null;
  const endedAt = endedDate.toISOString();

  const startedDate = body.started_at
    ? new Date(body.started_at)
    : new Date(endedDate.getTime() - durationMin * 60000);
  if (Number.isNaN(startedDate.getTime())) return null;

  return {
    user_id: body.user_id ?? null,
    started_at: startedDate.toISOString(),
    ended_at: endedAt,
    target_min: targetMin,
    duration_min: durationMin,
    rating,
    avg_temp: body.avg_temp ?? latestDht.temp ?? null,
    avg_hum: body.avg_hum ?? latestDht.hum ?? null,
  };
}

/** Kiểm tra lệnh hẹn giờ Pomodoro (1..120 phút nguyên) gửi xuống MQTT study/timer. */
function validateTimerMinutes(payload) {
  const min = Number(payload && payload.minutes);
  if (!Number.isInteger(min) || min < 1 || min > 120) return null;
  return { minutes: min };
}

/** Kiểm tra chuỗi lời nhắc LCD1602 (1..16 ký tự và < 49 byte UTF-8) gửi xuống MQTT study/lcd. */
function validateLcdText(payload) {
  const raw = payload && payload.text;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const len = Array.from(trimmed).length;
  if (len < 1 || len > 16) return null;
  if (Buffer.byteLength(trimmed, "utf8") >= 49) return null;
  return { text: trimmed };
}

module.exports = {
  validateDht,
  formatChart24h,
  analyzeOptimal,
  buildSessionRow,
  validateTimerMinutes,
  validateLcdText,
};
