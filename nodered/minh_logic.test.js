const test = require("node:test");
const assert = require("node:assert/strict");

const {
  validateDht,
  formatChart24h,
  analyzeOptimal,
  buildSessionRow,
  validateTimerMinutes,
  validateLcdText,
} = require("./minh_logic");

test("validateDht nhận dữ liệu hợp lệ và gắn timestamp", () => {
  const res = validateDht({ temp: 27.5, hum: 64.0 }, "2026-11-26T15:00:00Z");
  assert.deepEqual(res, { temp: 27.5, hum: 64.0, ts: "2026-11-26T15:00:00Z" });
});

test("validateDht từ chối dữ liệu null, không phải số, NaN hoặc ngoài dải DHT22", () => {
  assert.equal(validateDht(null), null);
  assert.equal(validateDht({ temp: "27.5", hum: 60 }), null);
  assert.equal(validateDht({ temp: NaN, hum: 60 }), null);
  assert.equal(validateDht({ temp: Infinity, hum: 60 }), null);
  assert.equal(validateDht({ temp: 999, hum: 60 }), null);
  assert.equal(validateDht({ temp: -50, hum: 60 }), null);
  assert.equal(validateDht({ temp: 26, hum: -5 }), null);
  assert.equal(validateDht({ temp: 26, hum: 105 }), null);
});

test("formatChart24h sắp xếp tăng dần theo thời gian và tính thống kê đúng", () => {
  const rows = [
    { created_at: "2026-11-26T09:00:00Z", temp: 27.0, hum: 70.0 },
    { created_at: "2026-11-26T08:00:00Z", temp: 25.0, hum: 60.0 },
  ];
  const out = formatChart24h(rows);
  assert.deepEqual(out.summary, {
    avgTemp: 26.0,
    minTemp: 25.0,
    maxTemp: 27.0,
    avgHum: 65.0,
    count: 2,
  });
  assert.deepEqual(
    out.points.map((p) => p.ts),
    ["2026-11-26T08:00:00Z", "2026-11-26T09:00:00Z"]
  );
});

test("formatChart24h trả về null summary và mảng rỗng khi chưa có dữ liệu", () => {
  assert.deepEqual(formatChart24h([]), {
    summary: { avgTemp: null, minTemp: null, maxTemp: null, avgHum: null, count: 0 },
    points: [],
  });
});

test("analyzeOptimal trả về coldStart khi ít hơn 5 phiên hợp lệ", () => {
  const res = analyzeOptimal([
    { started_at: "2026-11-26T08:00:00Z", duration_min: 25, target_min: 25, rating: 5, avg_temp: 26, avg_hum: 60 },
    { started_at: null, duration_min: 25, target_min: 25, rating: 5, avg_temp: 26, avg_hum: 60 },
  ]);
  assert.equal(res.coldStart, true);
  assert.equal(res.sampleCount, 1);
  assert.equal(res.optimal, null);
});

test("analyzeOptimal tìm đúng khoảng nhiệt, ẩm và khung giờ vàng UTC+7 (có zero-pad)", () => {
  // 01:xx UTC = 08:xx giờ Việt Nam (UTC+7)
  const sessions = [
    { started_at: "2026-11-26T01:30:00Z", duration_min: 25, target_min: 25, rating: 5, avg_temp: 25.2, avg_hum: 58 },
    { started_at: "2026-11-25T01:45:00Z", duration_min: 25, target_min: 25, rating: 5, avg_temp: 24.8, avg_hum: 55 },
    { started_at: "2026-11-24T01:15:00Z", duration_min: 25, target_min: 25, rating: 4, avg_temp: 25.5, avg_hum: 62 },
    { started_at: "2026-11-23T07:00:00Z", duration_min: 15, target_min: 25, rating: 2, avg_temp: 32.0, avg_hum: 82 },
    { started_at: "2026-11-22T07:30:00Z", duration_min: 10, target_min: 25, rating: 2, avg_temp: 33.0, avg_hum: 85 },
  ];
  const res = analyzeOptimal(sessions, 7);
  assert.equal(res.coldStart, false);
  assert.equal(res.sampleCount, 5);
  assert.deepEqual(res.optimal.tempRange, [24, 26]);
  assert.deepEqual(res.optimal.humRange, [50, 60]);
  assert.equal(res.optimal.bestHour, "08:00-10:00");
  assert.ok(res.optimal.avgQuality > 0.8 && res.optimal.avgQuality < 0.95);
});

test("analyzeOptimal dùng Bayesian Average (m=3) để tránh bin ít mẫu thắng oan", () => {
  const sessions = [
    { started_at: "2026-11-26T13:00:00Z", duration_min: 25, target_min: 25, rating: 4, avg_temp: 25.0, avg_hum: 55 },
    { started_at: "2026-11-25T13:00:00Z", duration_min: 25, target_min: 25, rating: 4, avg_temp: 25.2, avg_hum: 56 },
    { started_at: "2026-11-24T13:00:00Z", duration_min: 25, target_min: 25, rating: 4, avg_temp: 24.8, avg_hum: 54 },
    { started_at: "2026-11-23T13:00:00Z", duration_min: 25, target_min: 25, rating: 4, avg_temp: 25.5, avg_hum: 58 },
    { started_at: "2026-11-22T07:00:00Z", duration_min: 25, target_min: 25, rating: 5, avg_temp: 30.5, avg_hum: 75 },
    { started_at: "2026-11-21T07:00:00Z", duration_min: 10, target_min: 25, rating: 2, avg_temp: 32.5, avg_hum: 82 },
    { started_at: "2026-11-20T07:00:00Z", duration_min: 10, target_min: 25, rating: 2, avg_temp: 33.0, avg_hum: 85 },
  ];
  const res = analyzeOptimal(sessions);
  assert.deepEqual(res.optimal.tempRange, [24, 26]);
});

test("buildSessionRow điền mặc định từ latestDht và chặn input sai", () => {
  const now = new Date("2026-12-05T15:00:00.000Z");
  const row = buildSessionRow({ user_id: 7, duration_min: 25, rating: 5 }, { temp: 25.4, hum: 60 }, now);
  assert.equal(row.user_id, 7);
  assert.equal(row.target_min, 25);
  assert.equal(row.duration_min, 25);
  assert.equal(row.rating, 5);
  assert.equal(row.avg_temp, 25.4);
  assert.equal(row.avg_hum, 60);
  assert.equal(row.ended_at, "2026-12-05T15:00:00.000Z");
  assert.equal(row.started_at, "2026-12-05T14:35:00.000Z");

  assert.equal(buildSessionRow({ duration_min: 10 }, {}).user_id, null);
  assert.equal(buildSessionRow({ duration_min: 0, rating: 5 }), null);
  assert.equal(buildSessionRow({ duration_min: 25, rating: 6 }), null);
  assert.equal(buildSessionRow({ duration_min: 25, rating: 4.5 }), null);
  assert.equal(buildSessionRow({ ended_at: "not-a-date" }), null);
});

test("validateTimerMinutes chỉ nhận số nguyên 1..120", () => {
  assert.deepEqual(validateTimerMinutes({ minutes: 25 }), { minutes: 25 });
  assert.deepEqual(validateTimerMinutes({ minutes: "15" }), { minutes: 15 });
  assert.equal(validateTimerMinutes({ minutes: 0 }), null);
  assert.equal(validateTimerMinutes({ minutes: 121 }), null);
  assert.equal(validateTimerMinutes({ minutes: 12.5 }), null);
  assert.equal(validateTimerMinutes(null), null);
});

test("validateLcdText chỉ nhận chuỗi 1..16 ký tự và < 49 byte UTF-8", () => {
  assert.deepEqual(validateLcdText({ text: "  Đừng làm phiền " }), { text: "Đừng làm phiền" });
  assert.equal(validateLcdText({ text: "   " }), null);
  assert.equal(validateLcdText({ text: "12345678901234567" }), null);
  assert.equal(validateLcdText({ text: 123 }), null);
});
