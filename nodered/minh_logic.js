// Pure JS logic for Minh's Node-RED backend function nodes (YCCB, YC5, YC11).
// Tested with `node --test nodered/minh_logic.test.js`.

/** Validate DHT22 MQTT payload and attach an ISO timestamp. */
function validateDht(payload, ts = new Date().toISOString()) {
  if (!payload || typeof payload !== "object") return null;
  const { temp, hum } = payload;
  if (typeof temp !== "number" || typeof hum !== "number") return null;
  if (!Number.isFinite(temp) || !Number.isFinite(hum)) return null;
  if (temp < -40 || temp > 80 || hum < 0 || hum > 100) return null;
  return { temp, hum, ts };
}

/** Wrap a validated DHT22 reading into the WebSocket envelope for the Web UI. */
function formatWsDht(reading) {
  if (!reading || typeof reading !== "object") return null;
  const { temp, hum, ts } = reading;
  if (typeof temp !== "number" || typeof hum !== "number" || !ts) return null;
  return { type: "dht", data: { temp, hum, ts } };
}

function round1(val) {
  return Math.round(val * 10) / 10;
}

/** Format Supabase sensor_data rows into summary stats and REST API time-series points. */
function formatChart24h(rows) {
  const validRows = Array.isArray(rows)
    ? rows.filter(
        (r) =>
          r &&
          typeof r.temp === "number" &&
          Number.isFinite(r.temp) &&
          typeof r.hum === "number" &&
          Number.isFinite(r.hum) &&
          Boolean(r.created_at)
      )
    : [];

  if (validRows.length === 0) {
    return {
      summary: { avgTemp: 0, minTemp: 0, maxTemp: 0, avgHum: 0, count: 0 },
      points: [],
    };
  }

  let sumTemp = 0;
  let sumHum = 0;
  let minTemp = Infinity;
  let maxTemp = -Infinity;
  const points = [];

  for (const r of validRows) {
    sumTemp += r.temp;
    sumHum += r.hum;
    if (r.temp < minTemp) minTemp = r.temp;
    if (r.temp > maxTemp) maxTemp = r.temp;
    points.push({ ts: r.created_at, temp: r.temp, hum: r.hum });
  }

  points.sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime());

  return {
    summary: {
      avgTemp: round1(sumTemp / validRows.length),
      minTemp: round1(minTemp),
      maxTemp: round1(maxTemp),
      avgHum: round1(sumHum / validRows.length),
      count: validRows.length,
    },
    points,
  };
}

function bestBin(map) {
  let bestKey = null;
  let bestAvg = -1;
  for (const [key, entry] of map.entries()) {
    const avg = entry.sum / entry.count;
    if (avg > bestAvg) {
      bestAvg = avg;
      bestKey = key;
    }
  }
  return { key: bestKey, avg: bestAvg };
}

/** Analyze study_sessions to find optimal temp/hum/hour (YC11) in local time (default UTC+7). */
function analyzeOptimal(sessions, tzOffsetHours = 7) {
  const valid = Array.isArray(sessions)
    ? sessions.filter(
        (s) =>
          s &&
          typeof s.duration_min === "number" &&
          Number.isFinite(s.duration_min) &&
          typeof s.rating === "number" &&
          Number.isFinite(s.rating) &&
          typeof s.avg_temp === "number" &&
          Number.isFinite(s.avg_temp) &&
          typeof s.avg_hum === "number" &&
          Number.isFinite(s.avg_hum) &&
          s.started_at &&
          !Number.isNaN(new Date(s.started_at).getTime())
      )
    : [];

  if (valid.length < 5) {
    return {
      coldStart: true,
      sampleCount: valid.length,
      optimal: null,
      recommendation:
        "Chưa đủ dữ liệu phiên học (cần tối thiểu 5 phiên). Khuyến nghị mặc định: 24–27°C, độ ẩm 50–65%.",
    };
  }

  const tempBins = new Map();
  const humBins = new Map();
  const hourBins = new Map();
  const offsetMs = tzOffsetHours * 3600 * 1000;

  for (const s of valid) {
    const target = s.target_min > 0 ? s.target_min : 25;
    const completion = Math.min(1, Math.max(0, s.duration_min / target));
    const ratingNorm = Math.min(1, Math.max(0, s.rating / 5));
    const q = 0.5 * completion + 0.5 * ratingNorm;

    const tLow = Math.floor(s.avg_temp / 2) * 2;
    const hLow = Math.floor(s.avg_hum / 10) * 10;
    const localHour = new Date(new Date(s.started_at).getTime() + offsetMs).getUTCHours();
    const hrLow = Math.floor(localHour / 2) * 2;

    const add = (map, key) => {
      const cur = map.get(key) || { sum: 0, count: 0 };
      cur.sum += q;
      cur.count += 1;
      map.set(key, cur);
    };

    add(tempBins, `${tLow}-${tLow + 2}`);
    add(humBins, `${hLow}-${hLow + 10}`);
    const pad = (n) => String(n).padStart(2, "0");
    add(hourBins, `${pad(hrLow)}:00-${pad(hrLow + 2)}:00`);
  }

  const bestTemp = bestBin(tempBins);
  const bestHum = bestBin(humBins);
  const bestHr = bestBin(hourBins);
  const tempRange = bestTemp.key.split("-").map(Number);
  const humRange = bestHum.key.split("-").map(Number);
  const avgQuality = Math.round(((bestTemp.avg + bestHum.avg + bestHr.avg) / 3) * 100) / 100;

  return {
    coldStart: false,
    sampleCount: valid.length,
    optimal: {
      tempRange,
      humRange,
      bestHour: bestHr.key,
      avgQuality,
    },
    recommendation: `Điều kiện tối ưu của bạn: ${tempRange[0]}–${tempRange[1]}°C, độ ẩm ${humRange[0]}–${humRange[1]}%, khung giờ vàng ${bestHr.key}.`,
  };
}

module.exports = { validateDht, formatWsDht, formatChart24h, analyzeOptimal };
