// Logic JS thuần dùng chung/đối chiếu 1-1 với các function node trong flows_minh.json.
// Chạy kiểm tra: `node --test nodered/minh_logic.test.js`.

/** Kiểm tra nhanh gói tin DHT22 từ ESP32 và gắn thời gian ISO. */
function validateDht(payload, ts = new Date().toISOString()) {
  const { temp, hum } = payload || {};
  if (typeof temp !== "number" || typeof hum !== "number") return null;
  return { temp, hum, ts };
}

/** Đóng gói bản tin gửi qua WebSocket /ws/telemetry. */
function formatWsDht(reading) {
  if (!reading) return null;
  return { type: "dht", data: { temp: reading.temp, hum: reading.hum, ts: reading.ts } };
}

function round1(val) {
  return Math.round(val * 10) / 10;
}

/** Tính thống kê 24h và danh sách điểm vẽ biểu đồ từ bảng sensor_data (YC5). */
function formatChart24h(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length === 0) {
    return {
      summary: { avgTemp: 0, minTemp: 0, maxTemp: 0, avgHum: 0, count: 0 },
      points: [],
    };
  }

  let sumTemp = 0;
  let sumHum = 0;
  let minTemp = list[0].temp;
  let maxTemp = list[0].temp;
  const points = [];

  for (const r of list) {
    sumTemp += r.temp;
    sumHum += r.hum;
    if (r.temp < minTemp) minTemp = r.temp;
    if (r.temp > maxTemp) maxTemp = r.temp;
    points.push({ ts: r.created_at, temp: r.temp, hum: r.hum });
  }

  return {
    summary: {
      avgTemp: round1(sumTemp / list.length),
      minTemp: round1(minTemp),
      maxTemp: round1(maxTemp),
      avgHum: round1(sumHum / list.length),
      count: list.length,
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

  // 1. Lọc các phiên đã hoàn thành và có đủ dữ liệu
  const valid = list.filter(
    (s) => s.duration_min && s.rating && s.avg_temp != null && s.avg_hum != null && s.started_at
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
    const target = s.target_min || 25;
    const completion = Math.min(1, s.duration_min / target);
    const ratingNorm = s.rating / 5;
    const q = 0.5 * completion + 0.5 * ratingNorm;
    totalQ += q;

    const tLow = Math.floor(s.avg_temp / 2) * 2;
    const hLow = Math.floor(s.avg_hum / 10) * 10;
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
  const durationMin = Number(body.duration_min) || 25;
  const endedAt = body.ended_at || now.toISOString();
  const startedAt =
    body.started_at || new Date(new Date(endedAt).getTime() - durationMin * 60000).toISOString();

  return {
    rfid_uid: body.rfid_uid || "DEMO_CARD",
    started_at: startedAt,
    ended_at: endedAt,
    target_min: Number(body.target_min) || 25,
    duration_min: durationMin,
    rating: Number(body.rating) || 5,
    avg_temp: body.avg_temp ?? latestDht.temp ?? null,
    avg_hum: body.avg_hum ?? latestDht.hum ?? null,
  };
}

module.exports = {
  validateDht,
  formatWsDht,
  formatChart24h,
  analyzeOptimal,
  buildSessionRow,
};
