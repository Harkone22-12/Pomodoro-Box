// Live RFID session tracking (ID 2), Focus button/LED sync (ID 6),
// Telegram >60min alert banner (ID 9), and post-session one-tap rating.
// Owner: duong

function formatElapsed(sec) {
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function formatHm(iso) {
  if (!iso) return "--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

export function initRfidFocusView(ctx) {
  const elSideRfid = document.getElementById("side-rfid");
  const elSideLed = document.getElementById("side-led");

  const elBadge = document.getElementById("rfid-status-badge");
  const elLedText = document.getElementById("rfid-led-text");
  const elClock = document.getElementById("rfid-elapsed-clock");
  const elMeta = document.getElementById("rfid-session-meta");
  const elAlert = document.getElementById("rfid-telegram-alert");
  const elAlertText = document.getElementById("rfid-telegram-alert-text");
  const elUnauth = document.getElementById("rfid-unauth-alert");
  const elUnauthText = document.getElementById("rfid-unauth-text");
  const elRatePanel = document.getElementById("rfid-rate-panel");
  const elRateFeedback = document.getElementById("rfid-rate-feedback");
  const elBtnSim = document.getElementById("btn-rfid-sim");
  const elBtnSkipRate = document.getElementById("btn-rate-skip");
  const rateButtons = document.querySelectorAll("[data-rate-value]");

  let activeSession = null;
  let lastCompleted = null;
  let focusStatus = "idle";
  let sitLimitMin = 60;
  let telegramAlertInfo = null;

  function renderFocus() {
    const busy = focusStatus === "busy";
    if (elSideLed) {
      elSideLed.textContent = busy ? "Đang bật" : "Đang tắt";
      elSideLed.style.color = busy ? "var(--accent-dark)" : "";
    }
    if (elLedText) {
      elLedText.textContent = busy ? "LED đỏ trên hộp đang bật" : "LED đỏ trên hộp đang tắt";
      elLedText.style.color = busy ? "var(--accent-dark)" : "";
    }
  }

  function renderSession() {
    if (activeSession && activeSession.startedAt) {
      if (elBadge) {
        elBadge.className = "badge";
        elBadge.innerHTML = '<span class="dot"></span>Đang học';
      }
      if (elSideRfid) elSideRfid.textContent = "Đang học";
      if (elRatePanel) elRatePanel.hidden = true;
      if (elBtnSim) elBtnSim.textContent = "Mô phỏng quẹt thẻ để kết thúc";

      const elapsedSec = (Date.now() - new Date(activeSession.startedAt).getTime()) / 1000;
      const elapsedMin = Math.floor(Math.max(0, elapsedSec) / 60);
      if (elClock) elClock.textContent = formatElapsed(elapsedSec);
      if (elMeta) {
        elMeta.innerHTML = `Thẻ <span class="mono">${activeSession.uid}</span> · bắt đầu ${formatHm(activeSession.startedAt)}`;
      }

      const showAlert = Boolean(telegramAlertInfo) || elapsedMin >= sitLimitMin;
      if (elAlert) elAlert.hidden = !showAlert;
      if (showAlert && elAlertText) {
        if (telegramAlertInfo?.sentAt) {
          elAlertText.innerHTML = `<b>Đã ${telegramAlertInfo.elapsedMin || elapsedMin} phút chưa nghỉ.</b> Đã nhắc qua Telegram lúc ${formatHm(telegramAlertInfo.sentAt)}.`;
        } else {
          elAlertText.innerHTML = `<b>Đã ${elapsedMin} phút chưa nghỉ</b> (vượt ngưỡng ${sitLimitMin} phút). Hãy đứng dậy nghỉ mắt 5–10 phút!`;
        }
      }
      return;
    }

    if (elAlert) elAlert.hidden = true;
    if (elBtnSim) elBtnSim.textContent = "Mô phỏng quẹt thẻ để bắt đầu";

    if (lastCompleted && !lastCompleted.dismissed && !lastCompleted.rating) {
      if (elBadge) {
        elBadge.className = "badge off";
        elBadge.innerHTML = '<span class="dot"></span>Đã kết thúc';
      }
      if (elSideRfid) elSideRfid.textContent = "Vừa xong";
      const rounds = Math.max(1, Math.round((lastCompleted.durationMin || 1) / (lastCompleted.targetMin || 25)));
      if (elClock) elClock.textContent = formatElapsed((lastCompleted.durationMin || 1) * 60);
      if (elMeta) {
        elMeta.innerHTML = `Thẻ <span class="mono">${lastCompleted.uid}</span> · ${formatHm(lastCompleted.startedAt)} → ${formatHm(lastCompleted.endedAt)} · ${rounds} vòng`;
      }
      if (elRatePanel) elRatePanel.hidden = false;
      return;
    }

    if (elBadge) {
      elBadge.className = "badge off";
      elBadge.innerHTML = '<span class="dot"></span>Chờ quẹt thẻ';
    }
    if (elSideRfid) elSideRfid.textContent = "Chờ thẻ";
    if (elClock) elClock.textContent = "00:00";
    if (elMeta) {
      elMeta.textContent = lastCompleted?.rating
        ? `Đã lưu đánh giá phiên gần nhất (${lastCompleted.rating}/5). Quẹt thẻ RFID để bắt đầu phiên mới.`
        : "Quẹt thẻ RFID lên hộp hoặc bấm mô phỏng để mở phiên học.";
    }
    if (elRatePanel) elRatePanel.hidden = true;
  }

  function handleRfidEvent(data) {
    if (!data) return;
    if (typeof ctx.markPacket === "function") ctx.markPacket();

    // Notify settings card manager about any scanned UID
    if (data.uid) {
      window.dispatchEvent(new CustomEvent("duong:rfid-scanned", { detail: { uid: data.uid, ts: data.ts } }));
    }

    if (data.authorized === false) {
      if (elUnauth) elUnauth.hidden = false;
      if (elUnauthText) {
        elUnauthText.textContent = `Thẻ ${data.uid} chưa được đăng ký. Thêm thẻ trong Cài đặt → Thiết bị & Thẻ.`;
      }
      return;
    }

    if (elUnauth) elUnauth.hidden = true;

    if (data.action === "start") {
      telegramAlertInfo = null;
      activeSession = {
        sessionId: data.sessionId || null,
        uid: data.uid,
        startedAt: data.startedAt || data.ts || new Date().toISOString(),
        targetMin: data.targetMin || 25,
      };
      lastCompleted = null;
    } else if (data.action === "stop") {
      activeSession = null;
      telegramAlertInfo = null;
      lastCompleted = {
        sessionId: data.sessionId || null,
        uid: data.uid,
        startedAt: data.startedAt,
        endedAt: data.endedAt || data.ts,
        targetMin: data.targetMin || 25,
        durationMin: data.durationMin || 1,
        rating: data.rating || null,
        dismissed: false,
      };
      if (elRateFeedback) elRateFeedback.textContent = "";
      window.dispatchEvent(new CustomEvent("duong:sessions-changed"));
    }

    renderSession();
  }

  if (elBtnSim) {
    elBtnSim.addEventListener("click", async () => {
      elBtnSim.disabled = true;
      try {
        const res = await fetch(`${ctx.config.API_BASE}/api/rfid/simulate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const data = await res.json();
        if (data && data.uid) handleRfidEvent(data);
      } catch {
        if (elUnauth) elUnauth.hidden = false;
        if (elUnauthText) elUnauthText.textContent = "Không kết nối được Node-RED (/api/rfid/simulate).";
      } finally {
        elBtnSim.disabled = false;
      }
    });
  }

  for (const btn of rateButtons) {
    btn.addEventListener("click", async () => {
      const rating = Number(btn.dataset.rateValue);
      if (!rating) return;
      try {
        const res = await fetch(`${ctx.config.API_BASE}/api/sessions/rate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: lastCompleted?.sessionId || null,
            rating,
          }),
        });
        if (!res.ok) throw new Error();
        if (lastCompleted) lastCompleted.rating = rating;
        if (elRateFeedback) elRateFeedback.textContent = "Đã lưu đánh giá phiên học!";
        window.dispatchEvent(new CustomEvent("duong:sessions-changed"));
        renderSession();
      } catch {
        if (elRateFeedback) elRateFeedback.textContent = "Lỗi khi lưu đánh giá.";
      }
    });
  }

  if (elBtnSkipRate) {
    elBtnSkipRate.addEventListener("click", () => {
      if (lastCompleted) lastCompleted.dismissed = true;
      renderSession();
    });
  }

  // Hydrate initial state from Node-RED
  fetch(`${ctx.config.API_BASE}/api/duong/state`)
    .then((res) => (res.ok ? res.json() : null))
    .then((state) => {
      if (!state) return;
      if (state.focus?.status) focusStatus = state.focus.status;
      if (state.alertSettings?.sitLimitMin) sitLimitMin = state.alertSettings.sitLimitMin;
      if (state.activeSession) {
        activeSession = state.activeSession;
        if (activeSession.telegramAlertSent) {
          telegramAlertInfo = {
            sentAt: activeSession.telegramAlertAt,
          };
        }
      }
      if (state.lastCompletedSession && !state.lastCompletedSession.rating) {
        lastCompleted = { ...state.lastCompletedSession, dismissed: false };
      }
      renderFocus();
      renderSession();
    })
    .catch(() => {
      renderFocus();
      renderSession();
    });

  // WebSocket subscriptions
  if (ctx.client && typeof ctx.client.subscribe === "function") {
    ctx.client.subscribe("rfid", handleRfidEvent);
    ctx.client.subscribe("focus", (data) => {
      if (data && (data.status === "busy" || data.status === "idle")) {
        focusStatus = data.status;
        renderFocus();
        if (typeof ctx.markPacket === "function") ctx.markPacket();
      }
    });
    ctx.client.subscribe("alert", (data) => {
      if (data && data.kind === "telegram_break") {
        telegramAlertInfo = data;
        renderSession();
      }
    });
  }

  window.addEventListener("duong:settings-updated", (ev) => {
    if (typeof ev.detail?.sitLimitMin === "number") {
      sitLimitMin = ev.detail.sitLimitMin;
      renderSession();
    }
  });

  // Live elapsed timer tick
  setInterval(() => {
    if (activeSession) renderSession();
  }, 1000);
}
