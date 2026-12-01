// Settings tabs owned by Duong:
// - "Cảnh báo" (Telegram >60m YC6, Weekly Gmail SMTP YC7, Light/Temp thresholds)
// - "Thiết bị & Thẻ" (Authorized RFID cards CRUD — ID 2 / YCCB)
// Owner: duong

function fmtLastUsed(iso) {
  if (!iso) return "Chưa dùng";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Chưa dùng";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${dd}/${mm} ${hh}:${mi}`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function initDuongSettingsView(ctx) {
  // ---- Alert settings controls ----
  const elTgEnabled = document.getElementById("set-tg-enabled");
  const elTgChatId = document.getElementById("set-tg-chat-id");
  const elSitLimit = document.getElementById("set-sit-limit");
  const elSitLimitVal = document.getElementById("set-sit-limit-val");
  const elEmailEnabled = document.getElementById("set-email-enabled");
  const elEmailTo = document.getElementById("set-email-to");
  const elTempHigh = document.getElementById("set-temp-high");
  const elTempHighVal = document.getElementById("set-temp-high-val");
  const elLightLow = document.getElementById("set-light-low");
  const elLightLowVal = document.getElementById("set-light-low-val");
  const elBtnSaveAlerts = document.getElementById("btn-save-alerts");
  const elAlertSaveMsg = document.getElementById("alerts-save-msg");
  const elBtnTgTest = document.getElementById("btn-tg-test");
  const elTgTestMsg = document.getElementById("tg-test-msg");
  const elBtnEmailPreview = document.getElementById("btn-email-preview");
  const elBtnEmailSend = document.getElementById("btn-email-send");
  const elEmailActionMsg = document.getElementById("email-action-msg");
  const elEmailPreviewBox = document.getElementById("email-preview-box");

  // ---- RFID cards controls ----
  const elCardsBody = document.getElementById("cards-tbody");
  const elCardUid = document.getElementById("card-uid-input");
  const elCardLabel = document.getElementById("card-label-input");
  const elBtnAddCard = document.getElementById("btn-add-card");
  const elBtnUseLastUid = document.getElementById("btn-use-last-uid");
  const elCardsMsg = document.getElementById("cards-msg");

  let lastScannedUid = "";

  function syncSliderLabels() {
    if (elSitLimit && elSitLimitVal) elSitLimitVal.textContent = `${elSitLimit.value} phút`;
    if (elTempHigh && elTempHighVal) elTempHighVal.textContent = `${elTempHigh.value} °C`;
    if (elLightLow && elLightLowVal) elLightLowVal.textContent = `${elLightLow.value} ADC`;
  }

  for (const s of [elSitLimit, elTempHigh, elLightLow]) {
    if (s) s.addEventListener("input", syncSliderLabels);
  }

  async function loadAlertSettings() {
    try {
      const res = await fetch(`${ctx.config.API_BASE}/api/settings/alerts`);
      if (!res.ok) return;
      const cfg = await res.json();
      if (elTgEnabled) elTgEnabled.checked = Boolean(cfg.telegramEnabled);
      if (elTgChatId) elTgChatId.value = cfg.telegramChatId || "";
      if (elSitLimit) elSitLimit.value = String(cfg.sitLimitMin || 60);
      if (elEmailEnabled) elEmailEnabled.checked = Boolean(cfg.weeklyEmailEnabled);
      if (elEmailTo) elEmailTo.value = cfg.weeklyEmailTo || "";
      if (elTempHigh) elTempHigh.value = String(cfg.tempHighC || 30);
      if (elLightLow) elLightLow.value = String(cfg.lightLowAdc || 1200);
      syncSliderLabels();
    } catch {}
  }

  if (elBtnSaveAlerts) {
    elBtnSaveAlerts.addEventListener("click", async () => {
      elBtnSaveAlerts.disabled = true;
      if (elAlertSaveMsg) elAlertSaveMsg.textContent = "Đang lưu...";
      const payload = {
        telegramEnabled: Boolean(elTgEnabled?.checked),
        telegramChatId: elTgChatId?.value.trim() || "",
        sitLimitMin: Number(elSitLimit?.value || 60),
        weeklyEmailEnabled: Boolean(elEmailEnabled?.checked),
        weeklyEmailTo: elEmailTo?.value.trim() || "",
        tempHighC: Number(elTempHigh?.value || 30),
        lightLowAdc: Number(elLightLow?.value || 1200),
      };
      try {
        const res = await fetch(`${ctx.config.API_BASE}/api/settings/alerts`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Lỗi lưu cài đặt");
        if (elAlertSaveMsg) elAlertSaveMsg.textContent = "Đã lưu cài đặt cảnh báo!";
        window.dispatchEvent(new CustomEvent("duong:settings-updated", { detail: data.settings || payload }));
      } catch (err) {
        if (elAlertSaveMsg) elAlertSaveMsg.textContent = `Lỗi: ${err.message}`;
      } finally {
        elBtnSaveAlerts.disabled = false;
      }
    });
  }

  if (elBtnTgTest) {
    elBtnTgTest.addEventListener("click", async () => {
      elBtnTgTest.disabled = true;
      if (elTgTestMsg) elTgTestMsg.textContent = "Đang gửi tin nhắn thử...";
      try {
        const res = await fetch(`${ctx.config.API_BASE}/api/alerts/telegram/test`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chatId: elTgChatId?.value.trim() || "" }),
        });
        const data = await res.json();
        if (elTgTestMsg) {
          elTgTestMsg.textContent = data.ok ? data.message : `Lỗi: ${data.error || "Thất bại"}`;
        }
      } catch {
        if (elTgTestMsg) elTgTestMsg.textContent = "Không kết nối được Node-RED.";
      } finally {
        elBtnTgTest.disabled = false;
      }
    });
  }

  if (elBtnEmailPreview) {
    elBtnEmailPreview.addEventListener("click", async () => {
      if (elEmailActionMsg) elEmailActionMsg.textContent = "Đang tổng hợp báo cáo 7 ngày...";
      try {
        const res = await fetch(`${ctx.config.API_BASE}/api/reports/weekly/preview`);
        const data = await res.json();
        if (elEmailPreviewBox && data.summary) {
          const s = data.summary;
          elEmailPreviewBox.hidden = false;
          elEmailPreviewBox.innerHTML =
            `<b>${escapeHtml(data.subject)}</b><br>` +
            `${s.totalSessions} phiên · ${s.totalRounds} vòng Pomodoro · ${s.totalHours} giờ (${s.totalMinutes} phút) · Đánh giá TB: ${s.avgRating ?? "Chưa có"}`;
        }
        if (elEmailActionMsg) elEmailActionMsg.textContent = "Đã tạo bản xem trước báo cáo tuần.";
      } catch {
        if (elEmailActionMsg) elEmailActionMsg.textContent = "Không thể tải bản xem trước.";
      }
    });
  }

  if (elBtnEmailSend) {
    elBtnEmailSend.addEventListener("click", async () => {
      elBtnEmailSend.disabled = true;
      if (elEmailActionMsg) elEmailActionMsg.textContent = "Đang gửi email qua Gmail SMTP...";
      try {
        const res = await fetch(`${ctx.config.API_BASE}/api/reports/weekly/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ to: elEmailTo?.value.trim() || "" }),
        });
        const data = await res.json();
        if (elEmailActionMsg) {
          elEmailActionMsg.textContent = data.ok
            ? `Đã gửi báo cáo tuần tới ${data.to}!`
            : `Lỗi gửi email: ${data.error || "Kiểm tra GMAIL_USER / GMAIL_APP_PASSWORD"}`;
        }
      } catch {
        if (elEmailActionMsg) elEmailActionMsg.textContent = "Không kết nối được Node-RED.";
      } finally {
        elBtnEmailSend.disabled = false;
      }
    });
  }

  // ---- RFID cards management ----
  function renderCards(cards) {
    if (!elCardsBody) return;
    if (!Array.isArray(cards) || !cards.length) {
      elCardsBody.innerHTML = '<tr><td colspan="4" class="muted">Chưa có thẻ nào được đăng ký.</td></tr>';
      return;
    }
    elCardsBody.innerHTML = cards
      .map(
        (c) => `<tr>
          <td data-l="Mã thẻ" class="mono">${escapeHtml(c.uid)}</td>
          <td data-l="Tên">${escapeHtml(c.label)}</td>
          <td data-l="Lần cuối" class="mono">${escapeHtml(fmtLastUsed(c.last_used_at))}</td>
          <td data-l=""><button type="button" class="btn ghost small" data-del-uid="${escapeHtml(c.uid)}">Xóa</button></td>
        </tr>`
      )
      .join("");

    for (const btn of elCardsBody.querySelectorAll("[data-del-uid]")) {
      btn.addEventListener("click", async () => {
        const uid = btn.dataset.delUid;
        try {
          const res = await fetch(`${ctx.config.API_BASE}/api/cards/${encodeURIComponent(uid)}`, {
            method: "DELETE",
          });
          const data = await res.json();
          if (data.ok) {
            renderCards(data.cards);
            if (elCardsMsg) elCardsMsg.textContent = `Đã xóa thẻ ${uid}.`;
          }
        } catch {
          if (elCardsMsg) elCardsMsg.textContent = "Lỗi khi xóa thẻ.";
        }
      });
    }
  }

  async function loadCards() {
    try {
      const res = await fetch(`${ctx.config.API_BASE}/api/cards`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.lastScannedUid?.uid) lastScannedUid = data.lastScannedUid.uid;
      renderCards(data.cards || []);
    } catch {}
  }

  if (elBtnAddCard) {
    elBtnAddCard.addEventListener("click", async () => {
      const uid = elCardUid?.value.trim() || "";
      const label = elCardLabel?.value.trim() || "Thẻ sinh viên";
      if (!uid) {
        if (elCardsMsg) elCardsMsg.textContent = "Vui lòng nhập hoặc quẹt mã thẻ UID.";
        return;
      }
      elBtnAddCard.disabled = true;
      try {
        const res = await fetch(`${ctx.config.API_BASE}/api/cards`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uid, label }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Mã thẻ không hợp lệ");
        renderCards(data.cards || []);
        if (elCardUid) elCardUid.value = "";
        if (elCardLabel) elCardLabel.value = "";
        if (elCardsMsg) elCardsMsg.textContent = `Đã thêm thẻ ${uid.toUpperCase()}!`;
      } catch (err) {
        if (elCardsMsg) elCardsMsg.textContent = `Lỗi: ${err.message}`;
      } finally {
        elBtnAddCard.disabled = false;
      }
    });
  }

  if (elBtnUseLastUid) {
    elBtnUseLastUid.addEventListener("click", () => {
      if (lastScannedUid && elCardUid) {
        elCardUid.value = lastScannedUid;
        if (elCardsMsg) elCardsMsg.textContent = `Đã điền mã thẻ vừa quẹt: ${lastScannedUid}`;
      } else if (elCardsMsg) {
        elCardsMsg.textContent = "Chưa ghi nhận lượt quẹt thẻ nào gần đây. Hãy quẹt thẻ lên hộp trước.";
      }
    });
  }

  window.addEventListener("duong:rfid-scanned", (ev) => {
    if (ev.detail?.uid) {
      lastScannedUid = ev.detail.uid;
      if (elBtnUseLastUid) {
        elBtnUseLastUid.textContent = `Điền mã vừa quẹt (${lastScannedUid})`;
      }
    }
  });

  syncSliderLabels();
  loadAlertSettings();
  loadCards();
}
