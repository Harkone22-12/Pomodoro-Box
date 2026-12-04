// Pure JS logic for Duong's Node-RED backend function nodes:
// - ID 2 / YCCB: RFID RC522 study sessions + authorized card check + session rating
// - ID 4 / YC2:  LDR LM393 light reading classification & low-light alert (<1200 ADC ~300 lux)
// - ID 6 / YC1:  Focus button -> red LED sync ("busy" | "idle")
// - ID 9 / YC6:  Telegram Bot API sedentary break alert (>60 min continuous study)
// - ID 10 / YC7: Weekly study summary HTML report for Gmail SMTP (Sunday 20:00)
//
// Tested with `node --test nodered/duong_logic.test.js`.
// Owner: duong

const DEFAULT_ALERT_SETTINGS = Object.freeze({
  telegramEnabled: true,
  telegramChatId: "",
  sitLimitMin: 60,
  weeklyEmailEnabled: true,
  weeklyEmailTo: "",
  tempHighC: 30,
  lightLowAdc: 1200,
});

const LIGHT_BRIGHT_THRESHOLD = 2800;

/** Classify raw 12-bit ADC light value (0..4095) using configurable low-light threshold. */
function classifyLight(raw, thresholdAdc = DEFAULT_ALERT_SETTINGS.lightLowAdc) {
  if (raw < thresholdAdc) return "low";
  if (raw < LIGHT_BRIGHT_THRESHOLD) return "ok";
  return "bright";
}

/** Validate study/light MQTT payload and attach level, alert flag, and ISO timestamp. */
function validateLight(
  payload,
  thresholdAdc = DEFAULT_ALERT_SETTINGS.lightLowAdc,
  ts = new Date().toISOString()
) {
  if (!payload || typeof payload !== "object") return null;
  const { raw } = payload;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  if (raw < 0 || raw > 4095) return null;

  const roundedRaw = Math.round(raw);
  const level = classifyLight(roundedRaw, thresholdAdc);
  return {
    raw: roundedRaw,
    level,
    isLow: roundedRaw < thresholdAdc,
    threshold: thresholdAdc,
    ts,
  };
}

/** Wrap a validated light reading into the WebSocket envelope for Web UI. */
function formatWsLight(reading) {
  if (!reading || typeof reading !== "object") return null;
  const { raw, level, isLow, threshold, ts } = reading;
  if (typeof raw !== "number" || !level || !ts) return null;
  return {
    type: "light",
    data: {
      raw,
      level,
      isLow: Boolean(isLow),
      threshold: typeof threshold === "number" ? threshold : DEFAULT_ALERT_SETTINGS.lightLowAdc,
      ts,
    },
  };
}

/** Validate study/focus MQTT payload ("busy" | "idle"). */
function validateFocus(payload, ts = new Date().toISOString()) {
  if (!payload || typeof payload !== "object") return null;
  const { status } = payload;
  if (status !== "busy" && status !== "idle") return null;
  return { status, ts };
}

/** Wrap a validated focus status into the WebSocket envelope for Web UI. */
function formatWsFocus(reading) {
  if (!reading || typeof reading !== "object") return null;
  if (reading.status !== "busy" && reading.status !== "idle") return null;
  if (!reading.ts) return null;
  return {
    type: "focus",
    data: { status: reading.status, ts: reading.ts },
  };
}

/** Normalize an RFID UID into uppercase hex without separators (e.g., "A1B2C3D4"). */
function normalizeUid(rawUid) {
  if (typeof rawUid !== "string") return null;
  const cleaned = rawUid.trim().replace(/[:\-\s]/g, "").toUpperCase();
  if (!/^[0-9A-F]{4,20}$/.test(cleaned)) return null;
  return cleaned;
}

/** Validate study/rfid MQTT payload {"uid": string, "action": "start"|"stop"}. */
function validateRfid(payload, ts = new Date().toISOString()) {
  if (!payload || typeof payload !== "object") return null;
  const uid = normalizeUid(payload.uid);
  const { action } = payload;
  if (!uid) return null;
  if (action !== "start" && action !== "stop") return null;
  return { uid, action, ts };
}

/**
 * Process an RFID start/stop event against authorized cards and active session state.
 * Returns { authorized, reason, activeSession, completedSession, dbAction, wsMessage, logEntry }.
 */
function processRfidEvent(event, activeSession, authorizedCards = [], latestEnv = {}) {
  const valid = validateRfid(event, event && event.ts ? event.ts : new Date().toISOString());
  if (!valid) {
    return {
      authorized: false,
      reason: "invalid_payload",
      activeSession: activeSession || null,
      completedSession: null,
      dbAction: null,
      wsMessage: null,
      logEntry: null,
    };
  }

  const cardList = Array.isArray(authorizedCards)
    ? authorizedCards
        .map((c) => (typeof c === "string" ? normalizeUid(c) : normalizeUid(c && c.uid)))
        .filter(Boolean)
    : [];

  if (cardList.length > 0 && !cardList.includes(valid.uid)) {
    return {
      authorized: false,
      reason: "unauthorized_card",
      activeSession: activeSession || null,
      completedSession: null,
      dbAction: null,
      wsMessage: {
        type: "rfid",
        data: {
          uid: valid.uid,
          action: valid.action,
          authorized: false,
          reason: "Thẻ RFID chưa được đăng ký trong hệ thống",
          ts: valid.ts,
        },
      },
      logEntry: formatEventLog(
        "study/rfid",
        JSON.stringify({ uid: valid.uid, action: valid.action }),
        "Từ chối (thẻ lạ)",
        valid.ts
      ),
    };
  }

  const targetMin =
    latestEnv && typeof latestEnv.targetMin === "number" && latestEnv.targetMin > 0
      ? Math.round(latestEnv.targetMin)
      : 25;

  if (valid.action === "start") {
    const nextSession = {
      sessionId: null,
      uid: valid.uid,
      startedAt: valid.ts,
      targetMin,
      telegramAlertSent: false,
      telegramAlertAt: null,
    };
    return {
      authorized: true,
      reason: null,
      activeSession: nextSession,
      completedSession: null,
      dbAction: {
        op: "insert",
        record: {
          rfid_uid: valid.uid,
          started_at: valid.ts,
          target_min: targetMin,
        },
      },
      wsMessage: {
        type: "rfid",
        data: {
          uid: valid.uid,
          action: "start",
          authorized: true,
          startedAt: valid.ts,
          targetMin,
          ts: valid.ts,
        },
      },
      logEntry: formatEventLog(
        "study/rfid",
        JSON.stringify({ uid: valid.uid, action: "start" }),
        "Bắt đầu phiên học",
        valid.ts
      ),
    };
  }

  // action === "stop"
  const startedAt =
    activeSession && activeSession.startedAt ? activeSession.startedAt : valid.ts;
  const elapsedMs = Math.max(0, new Date(valid.ts).getTime() - new Date(startedAt).getTime());
  const durationMin = Math.max(1, Math.round(elapsedMs / 60000));
  const avgTemp =
    latestEnv && typeof latestEnv.temp === "number" && Number.isFinite(latestEnv.temp)
      ? Math.round(latestEnv.temp * 10) / 10
      : null;
  const avgHum =
    latestEnv && typeof latestEnv.hum === "number" && Number.isFinite(latestEnv.hum)
      ? Math.round(latestEnv.hum * 10) / 10
      : null;
  const avgLightAdc =
    latestEnv && typeof latestEnv.raw === "number" && Number.isFinite(latestEnv.raw)
      ? Math.round(latestEnv.raw)
      : null;

  const completedSession = {
    sessionId: activeSession ? activeSession.sessionId : null,
    uid: valid.uid,
    startedAt,
    endedAt: valid.ts,
    targetMin: activeSession && activeSession.targetMin ? activeSession.targetMin : targetMin,
    durationMin,
    avgTemp,
    avgHum,
    avgLightAdc,
    rating: null,
  };

  return {
    authorized: true,
    reason: null,
    activeSession: null,
    completedSession,
    dbAction: {
      op: completedSession.sessionId ? "update" : "insert_completed",
      sessionId: completedSession.sessionId,
      record: {
        rfid_uid: valid.uid,
        started_at: startedAt,
        ended_at: valid.ts,
        target_min: completedSession.targetMin,
        duration_min: durationMin,
        avg_temp: avgTemp,
        avg_hum: avgHum,
        avg_light_adc: avgLightAdc,
      },
    },
    wsMessage: {
      type: "rfid",
      data: {
        uid: valid.uid,
        action: "stop",
        authorized: true,
        sessionId: completedSession.sessionId,
        startedAt,
        endedAt: valid.ts,
        durationMin,
        avgTemp,
        avgHum,
        avgLightAdc,
        ts: valid.ts,
      },
    },
    logEntry: formatEventLog(
      "study/rfid",
      JSON.stringify({ uid: valid.uid, action: "stop", durationMin }),
      `Kết thúc (${durationMin} phút)`,
      valid.ts
    ),
  };
}

/** Validate post-session rating body: accepts numeric 1..5 or Vietnamese label shortcut. */
function validateSessionRating(body) {
  if (!body || typeof body !== "object") return null;
  const sessionId =
    body.sessionId !== undefined && body.sessionId !== null && String(body.sessionId).trim() !== ""
      ? Number(body.sessionId)
      : null;
  if (sessionId !== null && (!Number.isInteger(sessionId) || sessionId <= 0)) return null;

  let rating = body.rating;
  if (typeof rating === "string") {
    const map = {
      low: 2,
      "mất tập trung": 2,
      mid: 3,
      "tạm ổn": 3,
      high: 5,
      "tập trung tốt": 5,
    };
    rating = map[rating.trim().toLowerCase()];
  }

  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return null;
  }

  return { sessionId, rating };
}

/**
 * Evaluate whether an active continuous study session exceeded sitLimitMin (default 60m)
 * and should trigger a single Telegram break reminder (YC6 / ID 9).
 */
function checkLongSessionAlert(activeSession, nowMs = Date.now(), settings = DEFAULT_ALERT_SETTINGS) {
  const cfg = mergeAlertSettings(DEFAULT_ALERT_SETTINGS, settings);
  if (!cfg.telegramEnabled) return { shouldAlert: false, reason: "disabled" };
  if (!activeSession || !activeSession.startedAt) return { shouldAlert: false, reason: "no_session" };
  if (activeSession.telegramAlertSent) return { shouldAlert: false, reason: "already_sent" };

  const startMs = new Date(activeSession.startedAt).getTime();
  if (Number.isNaN(startMs)) return { shouldAlert: false, reason: "invalid_start" };

  const elapsedMin = Math.floor((nowMs - startMs) / 60000);
  if (elapsedMin < cfg.sitLimitMin) {
    return { shouldAlert: false, reason: "under_limit", elapsedMin };
  }

  const uid = activeSession.uid || "N/A";
  const message =
    `⏰ <b>Nhắc nghỉ giải lao — Pomodoro Box</b>\n` +
    `Bạn đã ngồi học liên tục <b>${elapsedMin} phút</b> (vượt ngưỡng ${cfg.sitLimitMin} phút).\n` +
    `• Mã thẻ: <code>${uid}</code>\n` +
    `• Hãy đứng dậy vươn vai, uống nước và nghỉ mắt 5–10 phút nhé!`;

  return {
    shouldAlert: true,
    elapsedMin,
    limitMin: cfg.sitLimitMin,
    message,
  };
}

/** Build Telegram Bot API sendMessage payload. */
function buildTelegramPayload(chatId, text) {
  const cid = String(chatId || "").trim();
  const msg = String(text || "").trim();
  if (!cid || !msg) return null;
  return {
    chat_id: cid,
    text: msg,
    parse_mode: "HTML",
  };
}

/** Merge & clamp alert/environment settings from API request. */
function mergeAlertSettings(current, patch) {
  const base = { ...DEFAULT_ALERT_SETTINGS, ...(current || {}) };
  if (!patch || typeof patch !== "object") return base;

  const clampInt = (val, min, max, fallback) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  return {
    telegramEnabled:
      typeof patch.telegramEnabled === "boolean" ? patch.telegramEnabled : base.telegramEnabled,
    telegramChatId:
      typeof patch.telegramChatId === "string"
        ? patch.telegramChatId.trim().slice(0, 64)
        : base.telegramChatId,
    sitLimitMin:
      patch.sitLimitMin !== undefined
        ? clampInt(patch.sitLimitMin, 10, 240, base.sitLimitMin)
        : base.sitLimitMin,
    weeklyEmailEnabled:
      typeof patch.weeklyEmailEnabled === "boolean"
        ? patch.weeklyEmailEnabled
        : base.weeklyEmailEnabled,
    weeklyEmailTo:
      typeof patch.weeklyEmailTo === "string"
        ? patch.weeklyEmailTo.trim().slice(0, 120)
        : base.weeklyEmailTo,
    tempHighC:
      patch.tempHighC !== undefined
        ? clampInt(patch.tempHighC, 26, 36, base.tempHighC)
        : base.tempHighC,
    lightLowAdc:
      patch.lightLowAdc !== undefined
        ? clampInt(patch.lightLowAdc, 400, 2400, base.lightLowAdc)
        : base.lightLowAdc,
  };
}

/** Format an event log row for UI and Supabase event_logs. */
function formatEventLog(channel, content, status, ts = new Date().toISOString()) {
  return {
    channel: String(channel || "system"),
    content: String(content || ""),
    status: String(status || ""),
    created_at: ts,
  };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Aggregate past 7 days of study_sessions into a weekly HTML + plain-text report
 * for Sunday 20:00 Gmail SMTP delivery (YC7 / ID 10 — backup for YC6).
 */
function buildWeeklyReport(sessions, nowDate = new Date(), tzOffsetHours = 7) {
  const nowMs = new Date(nowDate).getTime();
  const weekAgoMs = nowMs - 7 * 24 * 3600 * 1000;
  const offsetMs = tzOffsetHours * 3600 * 1000;

  const valid = Array.isArray(sessions)
    ? sessions.filter((s) => {
        if (!s || !s.started_at) return false;
        const t = new Date(s.started_at).getTime();
        if (Number.isNaN(t) || t < weekAgoMs || t > nowMs) return false;
        return typeof s.duration_min === "number" && Number.isFinite(s.duration_min) && s.duration_min > 0;
      })
    : [];

  const totalSessions = valid.length;
  let totalMinutes = 0;
  let totalRounds = 0;
  let longestMin = 0;
  let ratingSum = 0;
  let ratingCount = 0;
  let tempSum = 0;
  let tempCount = 0;

  const dayNames = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const dailyMap = { T2: 0, T3: 0, T4: 0, T5: 0, T6: 0, T7: 0, CN: 0 };

  for (const s of valid) {
    totalMinutes += s.duration_min;
    const target = typeof s.target_min === "number" && s.target_min > 0 ? s.target_min : 25;
    totalRounds += Math.max(1, Math.round(s.duration_min / target));
    if (s.duration_min > longestMin) longestMin = s.duration_min;
    if (typeof s.rating === "number" && Number.isFinite(s.rating)) {
      ratingSum += s.rating;
      ratingCount += 1;
    }
    if (typeof s.avg_temp === "number" && Number.isFinite(s.avg_temp)) {
      tempSum += s.avg_temp;
      tempCount += 1;
    }

    const localDay = new Date(new Date(s.started_at).getTime() + offsetMs).getUTCDay();
    const label = dayNames[localDay];
    dailyMap[label] += s.duration_min;
  }

  const totalHours = Math.round((totalMinutes / 60) * 10) / 10;
  const avgDurationMin = totalSessions ? Math.round(totalMinutes / totalSessions) : 0;
  const avgRating = ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : null;
  const avgTemp = tempCount ? Math.round((tempSum / tempCount) * 10) / 10 : null;

  const localNow = new Date(nowMs + offsetMs);
  const dateLabel = `${String(localNow.getUTCDate()).padStart(2, "0")}/${String(
    localNow.getUTCMonth() + 1
  ).padStart(2, "0")}/${localNow.getUTCFullYear()}`;

  const subject = `[Pomodoro Box] Báo cáo học tập tuần kết thúc ${dateLabel}`;

  const dayRowsHtml = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]
    .map(
      (d) =>
        `<tr><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;font-weight:600">${d}</td>` +
        `<td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;text-align:right">${dailyMap[d]} phút</td></tr>`
    )
    .join("");

  const html = `<!doctype html>
<html lang="vi">
<body style="font-family:'Segoe UI',Arial,sans-serif;background:#f8fafc;color:#0f172a;padding:24px;margin:0">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;padding:24px">
    <h2 style="margin:0 0 6px;color:#dc2626">Trạm học tập Pomodoro — Tổng kết tuần</h2>
    <p style="margin:0 0 18px;color:#475569;font-size:14px">Báo cáo 7 ngày gần nhất tính đến ${escapeHtml(dateLabel)}</p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:18px;background:#f1f5f9;border-radius:8px">
      <tr>
        <td style="padding:12px;text-align:center"><div style="font-size:22px;font-weight:700">${totalSessions}</div><div style="font-size:12px;color:#475569">Phiên học</div></td>
        <td style="padding:12px;text-align:center"><div style="font-size:22px;font-weight:700">${totalRounds}</div><div style="font-size:12px;color:#475569">Vòng Pomodoro</div></td>
        <td style="padding:12px;text-align:center"><div style="font-size:22px;font-weight:700">${totalHours}h</div><div style="font-size:12px;color:#475569">Tổng thời gian (${totalMinutes}p)</div></td>
      </tr>
    </table>
    <p style="font-size:14px;margin:0 0 12px">
      • Thời lượng TB/phiên: <b>${avgDurationMin} phút</b> (dài nhất: <b>${longestMin} phút</b>)<br>
      • Đánh giá tập trung TB: <b>${avgRating !== null ? `${avgRating} / 5` : "Chưa có"}</b><br>
      • Nhiệt độ phòng TB: <b>${avgTemp !== null ? `${avgTemp} °C` : "Chưa có"}</b>
    </p>
    <h3 style="font-size:15px;margin:16px 0 8px">Phân bổ theo ngày trong tuần</h3>
    <table style="width:100%;border-collapse:collapse;font-size:14px">${dayRowsHtml}</table>
    <p style="margin:18px 0 0;font-size:12px;color:#64748b">Gửi tự động từ hệ thống Pomodoro Box (Node-RED + Supabase).</p>
  </div>
</body>
</html>`;

  const text =
    `Pomodoro Box — Tổng kết tuần (${dateLabel})\n` +
    `- Số phiên học: ${totalSessions}\n` +
    `- Tổng vòng Pomodoro: ${totalRounds}\n` +
    `- Tổng thời gian: ${totalHours} giờ (${totalMinutes} phút)\n` +
    `- Thời lượng TB/phiên: ${avgDurationMin} phút (dài nhất ${longestMin} phút)\n` +
    `- Đánh giá TB: ${avgRating !== null ? `${avgRating}/5` : "Chưa có"}\n`;

  return {
    summary: {
      dateLabel,
      totalSessions,
      totalRounds,
      totalMinutes,
      totalHours,
      avgDurationMin,
      longestMin,
      avgRating,
      avgTemp,
      dailyMinutes: dailyMap,
    },
    subject,
    html,
    text,
  };
}

module.exports = {
  DEFAULT_ALERT_SETTINGS,
  classifyLight,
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
  formatEventLog,
  buildWeeklyReport,
};
