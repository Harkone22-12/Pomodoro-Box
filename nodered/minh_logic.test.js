const test = require("node:test");
const assert = require("node:assert/strict");

const {
  validateDht,
  formatWsDht,
  formatChart24h,
  analyzeOptimal,
  buildSessionRow,
} = require("./minh_logic");

test("validateDht nhận dữ liệu hợp lệ và gắn timestamp", () => {
  const res = validateDht({ temp: 27.5, hum: 64.0 }, "2026-11-26T15:00:00Z");
  assert.deepEqual(res, { temp: 27.5, hum: 64.0, ts: "2026-11-26T15:00:00Z" });
  assert.equal(validateDht(null), null);
});

test("formatWsDht đóng gói bản tin WebSocket đúng format", () => {
  const wsMsg = formatWsDht({ temp: 27.5, hum: 64.0, ts: "2026-11-26T15:00:00Z" });
  assert.deepEqual(wsMsg, {
    type: "dht",
    data: { temp: 27.5, hum: 64.0, ts: "2026-11-26T15:00:00Z" },
  });
});

test("formatChart24h tính thống kê và danh sách điểm biểu đồ", () => {
  const rows = [
    { created_at: "2026-11-26T08:00:00Z", temp: 25.0, hum: 60.0 },
    { created_at: "2026-11-26T09:00:00Z", temp: 27.0, hum: 70.0 },
  ];
  const out = formatChart24h(rows);
  assert.deepEqual(out.summary, {
    avgTemp: 26.0,
    minTemp: 25.0,
    maxTemp: 27.0,
    avgHum: 65.0,
    count: 2,
  });
  assert.equal(out.points.length, 2);
});

test("formatChart24h trả về rỗng khi chưa có dữ liệu", () => {
  assert.deepEqual(formatChart24h([]), {
    summary: { avgTemp: 0, minTemp: 0, maxTemp: 0, avgHum: 0, count: 0 },
    points: [],
  });
});

test("analyzeOptimal trả về coldStart khi ít hơn 5 phiên", () => {
  const res = analyzeOptimal([
    { started_at: "2026-11-26T08:00:00Z", duration_min: 25, target_min: 25, rating: 5, avg_temp: 26, avg_hum: 60 },
  ]);
  assert.equal(res.coldStart, true);
  assert.equal(res.sampleCount, 1);
  assert.equal(res.optimal, null);
});

test("analyzeOptimal tìm đúng khoảng nhiệt, ẩm và khung giờ vàng UTC+7", () => {
  // 13:xx UTC = 20:xx giờ Việt Nam (UTC+7)
  const sessions = [
    { started_at: "2026-11-26T13:30:00Z", duration_min: 25, target_min: 25, rating: 5, avg_temp: 25.2, avg_hum: 58 },
    { started_at: "2026-11-25T14:00:00Z", duration_min: 25, target_min: 25, rating: 5, avg_temp: 24.8, avg_hum: 55 },
    { started_at: "2026-11-24T13:15:00Z", duration_min: 25, target_min: 25, rating: 4, avg_temp: 25.5, avg_hum: 62 },
    { started_at: "2026-11-23T07:00:00Z", duration_min: 15, target_min: 25, rating: 2, avg_temp: 32.0, avg_hum: 82 },
    { started_at: "2026-11-22T07:30:00Z", duration_min: 10, target_min: 25, rating: 2, avg_temp: 33.0, avg_hum: 85 },
  ];
  const res = analyzeOptimal(sessions);
  assert.equal(res.coldStart, false);
  assert.equal(res.sampleCount, 5);
  assert.deepEqual(res.optimal.tempRange, [24, 26]);
  assert.deepEqual(res.optimal.humRange, [50, 60]);
  assert.equal(res.optimal.bestHour, "20:00-22:00");
  assert.ok(res.optimal.avgQuality > 0.8 && res.optimal.avgQuality < 0.95);
});

test("analyzeOptimal dùng Bayesian Average (m=3) để tránh bin ít mẫu thắng oan", () => {
  const sessions = [
    // 4 phiên tốt ở 24-26°C (q = 0.9)
    { started_at: "2026-11-26T13:00:00Z", duration_min: 25, target_min: 25, rating: 4, avg_temp: 25.0, avg_hum: 55 },
    { started_at: "2026-11-25T13:00:00Z", duration_min: 25, target_min: 25, rating: 4, avg_temp: 25.2, avg_hum: 56 },
    { started_at: "2026-11-24T13:00:00Z", duration_min: 25, target_min: 25, rating: 4, avg_temp: 24.8, avg_hum: 54 },
    { started_at: "2026-11-23T13:00:00Z", duration_min: 25, target_min: 25, rating: 4, avg_temp: 25.5, avg_hum: 58 },
    // 1 phiên ăn may ở 30-32°C (q = 1.0)
    { started_at: "2026-11-22T07:00:00Z", duration_min: 25, target_min: 25, rating: 5, avg_temp: 30.5, avg_hum: 75 },
    // 2 phiên kém ở 32-34°C để kéo globalMean xuống (q = 0.4)
    { started_at: "2026-11-21T07:00:00Z", duration_min: 10, target_min: 25, rating: 2, avg_temp: 32.5, avg_hum: 82 },
    { started_at: "2026-11-20T07:00:00Z", duration_min: 10, target_min: 25, rating: 2, avg_temp: 33.0, avg_hum: 85 },
  ];
  const res = analyzeOptimal(sessions);
  assert.deepEqual(res.optimal.tempRange, [24, 26]);
});

test("buildSessionRow tự điền giá trị mặc định từ latestDht khi nhập tối giản", () => {
  const now = new Date("2026-12-05T15:00:00.000Z");
  const row = buildSessionRow({ duration_min: 25, rating: 5 }, { temp: 25.4, hum: 60 }, now);
  assert.equal(row.rfid_uid, "DEMO_CARD");
  assert.equal(row.target_min, 25);
  assert.equal(row.duration_min, 25);
  assert.equal(row.rating, 5);
  assert.equal(row.avg_temp, 25.4);
  assert.equal(row.avg_hum, 60);
  assert.equal(row.ended_at, "2026-12-05T15:00:00.000Z");
  assert.equal(row.started_at, "2026-12-05T14:35:00.000Z");
});
