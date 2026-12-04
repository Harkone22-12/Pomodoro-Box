const test = require("node:test");
const assert = require("node:assert/strict");

const {
  DEFAULT_ALERT_SETTINGS,
  validateLight,
  formatWsLight,
  validateFocus,
  formatWsFocus,
  normalizeUid,
  validateRfid,
  processRfidEvent,
  validateSessionRating,
  checkLongSessionAlert,
  buildTelegramPayload,
  mergeAlertSettings,
  buildWeeklyReport,
} = require("./duong_logic");

test("validateLight classifies low / ok / bright against threshold 1200 ADC", () => {
  const low = validateLight({ raw: 850 }, 1200, "2026-11-26T10:00:00Z");
  assert.deepEqual(low, {
    raw: 850,
    level: "low",
    isLow: true,
    threshold: 1200,
    ts: "2026-11-26T10:00:00Z",
  });

  const ok = validateLight({ raw: 2106 }, 1200, "2026-11-26T10:00:00Z");
  assert.equal(ok.level, "ok");
  assert.equal(ok.isLow, false);

  const bright = validateLight({ raw: 3400 }, 1200, "2026-11-26T10:00:00Z");
  assert.equal(bright.level, "bright");
  assert.equal(bright.isLow, false);
});

test("validateLight rejects invalid or out-of-range ADC readings", () => {
  assert.equal(validateLight({ raw: -1 }), null);
  assert.equal(validateLight({ raw: 4096 }), null);
  assert.equal(validateLight({ raw: "1200" }), null);
  assert.equal(validateLight({ raw: NaN }), null);
  assert.equal(validateLight(null), null);
});

test("formatWsLight wraps light reading into WebSocket envelope", () => {
  const env = formatWsLight({
    raw: 1000,
    level: "low",
    isLow: true,
    threshold: 1200,
    ts: "2026-11-26T10:00:00Z",
  });
  assert.deepEqual(env, {
    type: "light",
    data: {
      raw: 1000,
      level: "low",
      isLow: true,
      threshold: 1200,
      ts: "2026-11-26T10:00:00Z",
    },
  });
});

test("validateFocus and formatWsFocus accept busy/idle and reject invalid values", () => {
  const busy = validateFocus({ status: "busy" }, "2026-11-26T10:00:00Z");
  assert.deepEqual(busy, { status: "busy", ts: "2026-11-26T10:00:00Z" });
  assert.deepEqual(formatWsFocus(busy), {
    type: "focus",
    data: { status: "busy", ts: "2026-11-26T10:00:00Z" },
  });
  assert.equal(validateFocus({ status: "running" }), null);
  assert.equal(validateFocus(null), null);
});

test("normalizeUid strips separators and validates hex", () => {
  assert.equal(normalizeUid("a1:b2:c3:d4"), "A1B2C3D4");
  assert.equal(normalizeUid(" 9f-3e 21 b7 "), "9F3E21B7");
  assert.equal(normalizeUid("ZZZZ"), null);
  assert.equal(normalizeUid("12"), null);
});

test("processRfidEvent rejects unregistered card when authorized list is non-empty", () => {
  const res = processRfidEvent(
    { uid: "DEADBEEF", action: "start", ts: "2026-11-26T13:00:00Z" },
    null,
    [{ uid: "A1B2C3D4", label: "Thẻ sinh viên" }],
    {}
  );
  assert.equal(res.authorized, false);
  assert.equal(res.reason, "unauthorized_card");
  assert.equal(res.activeSession, null);
  assert.equal(res.wsMessage.type, "rfid");
  assert.equal(res.wsMessage.data.authorized, false);
});

test("processRfidEvent starts and stops a session with duration and environment averages", () => {
  const cards = [{ uid: "A1B2C3D4", label: "Thẻ sinh viên" }];
  const startRes = processRfidEvent(
    { uid: "a1:b2:c3:d4", action: "start", ts: "2026-11-26T13:00:00Z" },
    null,
    cards,
    { targetMin: 25 }
  );
  assert.equal(startRes.authorized, true);
  assert.equal(startRes.activeSession.uid, "A1B2C3D4");
  assert.equal(startRes.dbAction.op, "insert");

  startRes.activeSession.sessionId = 42;
  const stopRes = processRfidEvent(
    { uid: "A1B2C3D4", action: "stop", ts: "2026-11-26T14:05:00Z" },
    startRes.activeSession,
    cards,
    { temp: 27.44, hum: 64.2, raw: 1950 }
  );
  assert.equal(stopRes.authorized, true);
  assert.equal(stopRes.activeSession, null);
  assert.equal(stopRes.completedSession.sessionId, 42);
  assert.equal(stopRes.completedSession.durationMin, 65);
  assert.equal(stopRes.completedSession.avgTemp, 27.4);
  assert.equal(stopRes.completedSession.avgHum, 64.2);
  assert.equal(stopRes.completedSession.avgLightAdc, 1950);
  assert.equal(stopRes.dbAction.op, "update");
});

test("validateSessionRating accepts integers 1..5 and Vietnamese button labels", () => {
  assert.deepEqual(validateSessionRating({ sessionId: 12, rating: 5 }), {
    sessionId: 12,
    rating: 5,
  });
  assert.deepEqual(validateSessionRating({ sessionId: 12, rating: "Mất tập trung" }), {
    sessionId: 12,
    rating: 2,
  });
  assert.deepEqual(validateSessionRating({ sessionId: 12, rating: "Tạm ổn" }), {
    sessionId: 12,
    rating: 3,
  });
  assert.deepEqual(validateSessionRating({ sessionId: 12, rating: "Tập trung tốt" }), {
    sessionId: 12,
    rating: 5,
  });
  assert.equal(validateSessionRating({ sessionId: 12, rating: 6 }), null);
  assert.equal(validateSessionRating({ sessionId: -1, rating: 4 }), null);
});

test("checkLongSessionAlert triggers once at >=60 minutes and respects settings", () => {
  const active = {
    uid: "A1B2C3D4",
    startedAt: "2026-11-26T13:00:00Z",
    telegramAlertSent: false,
  };

  // At 59 minutes -> no alert
  const under = checkLongSessionAlert(
    active,
    new Date("2026-11-26T13:59:00Z").getTime(),
    DEFAULT_ALERT_SETTINGS
  );
  assert.equal(under.shouldAlert, false);
  assert.equal(under.elapsedMin, 59);

  // At 61 minutes -> alert fires
  const over = checkLongSessionAlert(
    active,
    new Date("2026-11-26T14:01:00Z").getTime(),
    DEFAULT_ALERT_SETTINGS
  );
  assert.equal(over.shouldAlert, true);
  assert.equal(over.elapsedMin, 61);
  assert.match(over.message, /61 phút/);
  assert.match(over.message, /A1B2C3D4/);

  // Already sent -> no duplicate alert
  const dup = checkLongSessionAlert(
    { ...active, telegramAlertSent: true },
    new Date("2026-11-26T14:30:00Z").getTime(),
    DEFAULT_ALERT_SETTINGS
  );
  assert.equal(dup.shouldAlert, false);
  assert.equal(dup.reason, "already_sent");

  // Payload builder
  assert.deepEqual(buildTelegramPayload("5820194637", over.message), {
    chat_id: "5820194637",
    text: over.message,
    parse_mode: "HTML",
  });
});

test("mergeAlertSettings clamps numeric bounds cleanly", () => {
  const merged = mergeAlertSettings(DEFAULT_ALERT_SETTINGS, {
    sitLimitMin: 999,
    lightLowAdc: 50,
    tempHighC: 45,
    telegramChatId: " 5820194637 ",
  });
  assert.equal(merged.sitLimitMin, 240);
  assert.equal(merged.lightLowAdc, 400);
  assert.equal(merged.tempHighC, 36);
  assert.equal(merged.telegramChatId, "5820194637");
});

test("buildWeeklyReport aggregates past 7 days and renders HTML email", () => {
  const now = new Date("2026-11-29T13:00:00Z"); // Sunday 20:00 UTC+7
  const sessions = [
    { started_at: "2026-11-29T08:00:00Z", duration_min: 50, target_min: 25, rating: 5, avg_temp: 27.0 },
    { started_at: "2026-11-27T13:00:00Z", duration_min: 75, target_min: 25, rating: 4, avg_temp: 26.0 },
    { started_at: "2026-11-10T10:00:00Z", duration_min: 90, target_min: 25, rating: 5, avg_temp: 25.0 }, // older than 7 days
  ];

  const report = buildWeeklyReport(sessions, now, 7);
  assert.equal(report.summary.totalSessions, 2);
  assert.equal(report.summary.totalMinutes, 125);
  assert.equal(report.summary.totalRounds, 5);
  assert.equal(report.summary.totalHours, 2.1);
  assert.equal(report.summary.longestMin, 75);
  assert.equal(report.summary.avgRating, 4.5);
  assert.equal(report.summary.avgTemp, 26.5);
  assert.match(report.subject, /29\/11\/2026/);
  assert.match(report.html, /Tổng kết tuần/);
  assert.match(report.html, /125p/);
});

const fs = require("node:fs");
const path = require("node:path");
const { buildMimeMessage, dotStuff } = require("./gmail_smtp");

test("validateRfid rejects malformed actions or UIDs", () => {
  assert.equal(validateRfid({ uid: "A1B2C3D4", action: "pause" }), null);
  assert.equal(validateRfid({ uid: "???", action: "start" }), null);
  assert.equal(validateRfid(null), null);
});

test("gmail_smtp builds valid UTF-8 multipart MIME and dot-stuffs lines", () => {
  const mime = buildMimeMessage({
    from: "sender@gmail.com",
    to: "student@student.hcmus.edu.vn",
    subject: "[Pomodoro Box] Báo cáo tuần",
    text: "Xin chào",
    html: "<p>Xin chào</p>",
    date: new Date("2026-11-29T13:00:00Z"),
  });
  assert.match(mime, /From: Pomodoro Box <sender@gmail\.com>/);
  assert.match(mime, /To: <student@student\.hcmus\.edu\.vn>/);
  assert.match(mime, /Subject: =\?UTF-8\?B\?/);
  assert.match(mime, /Content-Type: multipart\/alternative/);
  assert.equal(dotStuff(".hidden\r\n.second"), "..hidden\r\n..second");
});

test("flows_duong.json is structurally valid and compatible with flows_minh.json", () => {
  const duong = JSON.parse(fs.readFileSync(path.join(__dirname, "flows_duong.json"), "utf8"));
  const minh = JSON.parse(fs.readFileSync(path.join(__dirname, "flows_minh.json"), "utf8"));
  const ids = new Set();
  for (const node of duong) {
    assert.ok(node.id, "node must have an id");
    assert.equal(ids.has(node.id), false, `duplicate id ${node.id}`);
    ids.add(node.id);
  }
  for (const node of duong) {
    if (Array.isArray(node.wires)) {
      for (const branch of node.wires) {
        for (const target of branch) {
          assert.ok(ids.has(target), `broken wire ${node.id} -> ${target}`);
        }
      }
    }
    if (node.type === "function") {
      assert.doesNotThrow(() => {
        new Function("msg", "flow", "global", "env", "node", "Buffer", node.func);
      }, `function syntax error in ${node.id}`);
    }
  }
  const minhIds = new Set(minh.map((n) => n.id));
  for (const node of duong) {
    if (minhIds.has(node.id)) {
      assert.equal(node.id, "ws_listener_telemetry", `unexpected id collision: ${node.id}`);
    }
  }
});
