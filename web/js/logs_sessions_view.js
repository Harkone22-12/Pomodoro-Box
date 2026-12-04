// Live Command & Event Log table ("Phiên học") + Recent Study Sessions table ("Lịch sử").
// Owner: duong (ID 2, ID 7, ID 9, ID 10)

function fmtTime(iso) {
  if (!iso) return "--:--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--:--";
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function fmtDate(iso) {
  if (!iso) return "--/--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--/--";
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

function fmtHm(iso) {
  if (!iso) return "đang học";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function ratingLabel(rating) {
  if (!rating) return "Chưa có";
  if (rating <= 2) return `Mất tập trung (${rating}/5)`;
  if (rating === 3) return `Tạm ổn (${rating}/5)`;
  return `Tập trung tốt (${rating}/5)`;
}

function lightLabel(adc) {
  if (typeof adc !== "number") return "--";
  return adc < 1200 ? `Thiếu sáng (${adc})` : `Đủ sáng (${adc})`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function initLogsAndSessionsView(ctx) {
  const elLogsBody = document.getElementById("logs-tbody");
  const elLogsEmpty = document.getElementById("logs-empty");
  const elSessionsBody = document.getElementById("sessions-tbody");
  const elSessionsEmpty = document.getElementById("sessions-empty");

  let logs = [];

  function renderLogs() {
    if (!elLogsBody) return;
    if (!logs.length) {
      elLogsBody.innerHTML = "";
      if (elLogsEmpty) elLogsEmpty.hidden = false;
      return;
    }
    if (elLogsEmpty) elLogsEmpty.hidden = true;
    elLogsBody.innerHTML = logs
      .slice(0, 30)
      .map(
        (r) => `<tr>
          <td data-l="Thời điểm" class="mono">${escapeHtml(fmtTime(r.created_at))}</td>
          <td data-l="Kênh" class="mono">${escapeHtml(r.channel)}</td>
          <td data-l="Nội dung" class="mono" style="overflow-wrap:anywhere">${escapeHtml(r.content)}</td>
          <td data-l="Trạng thái">${escapeHtml(r.status)}</td>
        </tr>`
      )
      .join("");
  }

  async function loadLogs() {
    try {
      const res = await fetch(`${ctx.config.API_BASE}/api/logs`);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.logs)) {
        logs = data.logs;
        renderLogs();
      }
    } catch {}
  }

  async function loadSessions() {
    if (!elSessionsBody) return;
    try {
      const res = await fetch(`${ctx.config.API_BASE}/api/sessions?limit=30`);
      if (!res.ok) return;
      const data = await res.json();
      const rows = Array.isArray(data.sessions) ? data.sessions : [];
      if (!rows.length) {
        elSessionsBody.innerHTML = "";
        if (elSessionsEmpty) elSessionsEmpty.hidden = false;
        return;
      }
      if (elSessionsEmpty) elSessionsEmpty.hidden = true;
      elSessionsBody.innerHTML = rows
        .map((s) => {
          const target = s.target_min > 0 ? s.target_min : 25;
          const rounds = s.duration_min ? Math.max(1, Math.round(s.duration_min / target)) : "--";
          const durationText = s.duration_min ? `${s.duration_min}p (${rounds} vòng)` : "Đang học";
          const tempText = typeof s.avg_temp === "number" ? `${s.avg_temp.toFixed(1)} °C` : "--";
          return `<tr>
            <td data-l="Ngày" class="mono">${escapeHtml(fmtDate(s.started_at))}</td>
            <td data-l="Thời gian" class="mono">${escapeHtml(fmtHm(s.started_at))} → ${escapeHtml(fmtHm(s.ended_at))}</td>
            <td data-l="Thời lượng" class="mono">${escapeHtml(durationText)}</td>
            <td data-l="Mã thẻ" class="mono">${escapeHtml(s.rfid_uid || "--")}</td>
            <td data-l="Nhiệt độ TB" class="mono">${escapeHtml(tempText)}</td>
            <td data-l="Ánh sáng">${escapeHtml(lightLabel(s.avg_light_adc))}</td>
            <td data-l="Đánh giá">${escapeHtml(ratingLabel(s.rating))}</td>
          </tr>`;
        })
        .join("");
    } catch {}
  }

  if (ctx.client && typeof ctx.client.subscribe === "function") {
    ctx.client.subscribe("log", (entry) => {
      if (!entry || !entry.channel) return;
      logs.unshift(entry);
      if (logs.length > 50) logs.length = 50;
      renderLogs();
    });
  }

  window.addEventListener("duong:sessions-changed", () => {
    loadSessions();
    loadLogs();
  });

  window.addEventListener("hashchange", () => {
    if (location.hash.includes("phien-hoc")) loadLogs();
    if (location.hash.includes("lich-su")) loadSessions();
  });

  loadLogs();
  loadSessions();
}
