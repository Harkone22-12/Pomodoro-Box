// Shared app shell: hash router, WebSocket status badge, and module initialization.
import { CONFIG } from "./config.js";
import { createTelemetryClient } from "./ws_client.js";
import { initDhtLive } from "./dht_live.js";
import { initHistoryView } from "./history_view.js";
import { initInsightsView } from "./insights_view.js";
import { initLightLive } from "./light_live.js";
import { initRfidFocusView } from "./rfid_focus_view.js";
import { initLogsAndSessionsView } from "./logs_sessions_view.js";
import { initDuongSettingsView } from "./duong_settings_view.js";

const PAGES = {
  "tong-quan": { title: "Tổng quan", sub: "Bàn học của bạn theo thời gian thực" },
  "phien-hoc": { title: "Phiên học", sub: "Đặt giờ Pomodoro và gửi lời nhắc xuống hộp" },
  "lich-su": { title: "Lịch sử", sub: "Biểu đồ nhiệt ẩm 24h và gợi ý điều kiện học tập" },
  "cai-dat": { title: "Cài đặt", sub: "Kết nối Node-RED, tài khoản, chu kỳ và thiết bị" },
};

const client = createTelemetryClient(CONFIG.WS_URL);
let lastPacketAt = 0;

function updateConnBadges(connected) {
  for (const id of ["side-conn-badge", "mob-conn-badge"]) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.classList.toggle("off", !connected);
    el.lastElementChild.textContent = connected ? "Đang kết nối" : "Mất kết nối";
  }
}

function updateLastMsgTimer() {
  const el = document.getElementById("side-last-msg");
  if (!el) return;
  if (!lastPacketAt) {
    el.textContent = "--";
    return;
  }
  const sec = Math.max(0, Math.floor((Date.now() - lastPacketAt) / 1000));
  el.textContent = `${sec} giây`;
}

function renderRoute() {
  const raw = (location.hash || "#/tong-quan").replace(/^#\/?/, "");
  const page = PAGES[raw] ? raw : "tong-quan";

  for (const sec of document.querySelectorAll("[data-page]")) {
    sec.hidden = sec.dataset.page !== page;
  }
  for (const a of document.querySelectorAll("[data-nav]")) {
    if (a.dataset.nav === page) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }

  document.getElementById("page-title").textContent = PAGES[page].title;
  document.getElementById("mob-title").textContent = PAGES[page].title;
  document.getElementById("page-sub").textContent = PAGES[page].sub;
  document.getElementById("history-tools").hidden = page !== "lich-su";
  document.title = `${PAGES[page].title} · Trạm học tập`;
}

function wireSettingsTabs() {
  const tabs = document.querySelectorAll("[data-settings-tab]");
  const panels = document.querySelectorAll("[data-settings-panel]");
  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      const target = tab.dataset.settingsTab;
      for (const t of tabs) t.setAttribute("aria-selected", String(t === tab));
      for (const p of panels) p.hidden = p.dataset.settingsPanel !== target;
    });
  }
}

document.getElementById("cfg-api-base").textContent = CONFIG.API_BASE;
document.getElementById("cfg-ws-url").textContent = CONFIG.WS_URL;

client.onStatus(updateConnBadges);
client.subscribe("dht", () => { lastPacketAt = Date.now(); updateLastMsgTimer(); });
setInterval(updateLastMsgTimer, 1000);

wireSettingsTabs();
window.addEventListener("hashchange", renderRoute);
renderRoute();

const ctx = { config: CONFIG, client, markPacket: () => { lastPacketAt = Date.now(); updateLastMsgTimer(); } };
initDhtLive(ctx);
initHistoryView(ctx);
initInsightsView(ctx);
initLightLive(ctx);
initRfidFocusView(ctx);
initLogsAndSessionsView(ctx);
initDuongSettingsView(ctx);
