// Khung ứng dụng dùng chung (giao diện v1 "Daylight Console"):
// router theo hash, trạng thái kết nối WebSocket, đồng hồ, cửa sổ nổi trên desktop,
// và khởi tạo module của từng thành viên. File này không chứa logic chức năng nào.
import { CONFIG } from "./config.js";
import { createTelemetryClient } from "./ws_client.js";
import { initDhtLive } from "./dht_live.js";
import { initHistoryView } from "./history_view.js";
import { initInsightsView } from "./insights_view.js";
import { initLightLive } from "./light_live.js";
import { initRfidFocusView } from "./rfid_focus_view.js";
import { initLogsAndSessionsView } from "./logs_sessions_view.js";
import { initDuongSettingsView } from "./duong_settings_view.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const pad = (n) => String(n).padStart(2, "0");
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const isDesktop = () => matchMedia("(min-width: 1181px)").matches;

// ---------- router ----------
// #/dang-nhap, #/dang-ky, #/tong-quan[/hen-gio|lcd|goc-hoc|phien-hoc], #/lich-su, #/cai-dat
// Tên hash giữ "lich-su" và "phien-hoc" vì module của Minh/Dương tải lại dữ liệu theo hai từ này.
const SCREENS = ["dang-nhap", "dang-ky", "tong-quan", "lich-su", "cai-dat"];
const DEFAULT_SCREEN = "tong-quan"; // TODO(hao): chuyển về "dang-nhap" khi có kiểm tra phiên đăng nhập
const MTAB_BY_ROUTE = { "hen-gio": "timer", lcd: "lcd", "goc-hoc": "room", "phien-hoc": "log" };
const TITLES = {
  timer: "Hẹn giờ", lcd: "LCD", room: "Góc học", log: "Nhật ký",
  "lich-su": "Lịch sử", "cai-dat": "Cài đặt", "dang-nhap": "Đăng nhập", "dang-ky": "Tạo tài khoản",
};

function route() {
  const parts = (location.hash || `#/${DEFAULT_SCREEN}`).replace(/^#\/?/, "").split("/");
  const screen = SCREENS.includes(parts[0]) ? parts[0] : DEFAULT_SCREEN;
  const body = document.body;
  body.dataset.screen = screen;
  if (screen === "tong-quan" && MTAB_BY_ROUTE[parts[1]]) body.dataset.mtab = MTAB_BY_ROUTE[parts[1]];

  const isAuth = screen === "dang-nhap" || screen === "dang-ky";
  $(".app").hidden = isAuth;
  for (const el of $$("[data-screen-id]")) el.hidden = el.dataset.screenId !== screen;

  for (const a of $$("[data-nav]")) {
    if (a.dataset.nav === screen) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }

  const tabKey = screen === "tong-quan" ? body.dataset.mtab : screen === "lich-su" ? "log" : screen === "cai-dat" ? "settings" : "";
  for (const a of $$("[data-tabnav]")) {
    if (a.dataset.tabnav === tabKey) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }

  const title = screen === "tong-quan" ? TITLES[body.dataset.mtab] : TITLES[screen];
  $(".mobile-title").textContent = title;
  document.title = `${screen === "tong-quan" ? "Tổng quan" : title} · Trạm học tập`;

  if (screen === "tong-quan") requestAnimationFrame(() => { if (!userMoved) arrange(); });
  window.scrollTo(0, 0);
}

// ---------- kết nối, đồng hồ, tin cuối ----------
const client = createTelemetryClient(CONFIG.WS_URL);
let lastPacketAt = 0;

function updateConnBadges(connected) {
  for (const pill of $$(".conn-pill")) {
    pill.classList.toggle("pill-ok", connected);
    pill.classList.toggle("pill-off", !connected);
    $(".conn-text", pill).textContent = connected ? "Đang kết nối" : "Mất kết nối";
  }
}

function tick() {
  const now = new Date();
  $("#clock").textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const el = $("#side-last-msg");
  if (!lastPacketAt) el.textContent = "--";
  else el.textContent = `${Math.max(0, Math.floor((Date.now() - lastPacketAt) / 1000))} giây`;
}

function markPacket() {
  lastPacketAt = Date.now();
  tick();
}

// ---------- cửa sổ nổi trên desktop (chỉ giao diện) ----------
const win = (id) => $(`.win[data-win="${id}"]`);
const COLS = [["climate", "light"], ["timer", "session"], ["lcd", "log"]];
const SHARE = [0.30, 0.33, 0.37];
const MAXW = [340, 380, 440];
let userMoved = false;
let z = 10;

function arrange() {
  if (!isDesktop() || document.body.dataset.screen !== "tong-quan") return;
  const canvas = $(".canvas");
  const GAP = 28;
  const avail = canvas.clientWidth - GAP * 4;
  let x = GAP;
  COLS.forEach((col, ci) => {
    const w = Math.round(Math.min(MAXW[ci], avail * SHARE[ci]));
    let y = GAP;
    let any = false;
    for (const id of col) {
      const el = win(id);
      if (el.classList.contains("is-closed")) continue;
      any = true;
      el.style.setProperty("--w", `${w}px`);
      el.style.setProperty("--x", `${x}px`);
      el.style.setProperty("--y", `${y}px`);
      y += el.offsetHeight + 20;
    }
    if (any) x += w + GAP;
  });
  userMoved = false;
}

function syncDock() {
  for (const b of $$("[data-toggle]")) {
    b.setAttribute("aria-pressed", String(!win(b.dataset.toggle).classList.contains("is-closed")));
  }
  for (const w of $$(".win")) {
    $('[data-win-action="min"]', w).setAttribute("aria-expanded", String(!w.classList.contains("is-min")));
  }
}

function wireWindows() {
  $('[data-action="arrange"]').addEventListener("click", () => {
    for (const w of $$(".win")) w.classList.remove("is-closed", "is-min");
    syncDock();
    arrange();
  });

  for (const b of $$("[data-toggle]")) {
    b.addEventListener("click", () => {
      const w = win(b.dataset.toggle);
      w.classList.toggle("is-closed");
      if (!w.classList.contains("is-closed")) {
        w.classList.remove("is-min");
        w.style.zIndex = ++z;
      }
      syncDock();
    });
  }

  for (const w of $$(".win")) {
    $('[data-win-action="min"]', w).addEventListener("click", () => {
      w.classList.toggle("is-min");
      syncDock();
    });
    $('[data-win-action="close"]', w).addEventListener("click", () => {
      w.classList.add("is-closed");
      syncDock();
      const b = $(`[data-toggle="${w.dataset.win}"]`);
      if (b && b.offsetParent) b.focus();
    });
    w.addEventListener("pointerdown", () => { if (isDesktop()) w.style.zIndex = ++z; });

    const head = $(".win-head", w);
    head.addEventListener("pointerdown", (e) => {
      if (!isDesktop() || e.button !== 0 || e.target.closest("button")) return;
      const canvas = $(".canvas").getBoundingClientRect();
      const sx = e.clientX;
      const sy = e.clientY;
      const ox = parseFloat(w.style.getPropertyValue("--x")) || 0;
      const oy = parseFloat(w.style.getPropertyValue("--y")) || 0;
      head.setPointerCapture(e.pointerId);
      w.classList.add("is-dragging");
      const move = (ev) => {
        w.style.setProperty("--x", `${clamp(ox + ev.clientX - sx, 0, canvas.width - w.offsetWidth)}px`);
        w.style.setProperty("--y", `${clamp(oy + ev.clientY - sy, 0, canvas.height - 46)}px`);
        userMoved = true;
      };
      const up = () => {
        w.classList.remove("is-dragging");
        head.removeEventListener("pointermove", move);
        head.removeEventListener("pointerup", up);
        head.removeEventListener("pointercancel", up);
      };
      head.addEventListener("pointermove", move);
      head.addEventListener("pointerup", up);
      head.addEventListener("pointercancel", up);
    });
  }

  let resizeT;
  window.addEventListener("resize", () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => { if (!userMoved) arrange(); }, 120);
  });
}

// Chặn form tự gửi kiểu GET (sẽ đưa mật khẩu lên URL) khi chưa có module xử lý.
// TODO(hao): module auth / LCD của Hào tự gắn listener submit cho các form này.
for (const id of ["form-signin", "form-register", "form-lcd"]) {
  document.getElementById(id)?.addEventListener("submit", (e) => e.preventDefault());
}

// ---------- khởi động ----------
$("#cfg-api-base").textContent = CONFIG.API_BASE;
$("#cfg-ws-url").textContent = CONFIG.WS_URL;

client.onStatus(updateConnBadges);
client.subscribe("dht", markPacket);
setInterval(tick, 1000);
tick();

wireWindows();
window.addEventListener("hashchange", route);
route();
if (document.fonts?.ready) document.fonts.ready.then(() => { if (!userMoved) arrange(); });
// Các module tải dữ liệu xong sẽ làm cửa sổ cao lên: xếp lại một lần sau khi ổn định.
setTimeout(() => { if (!userMoved) arrange(); }, 1500);

const ctx = { config: CONFIG, client, markPacket };
initDhtLive(ctx);
initHistoryView(ctx);
initInsightsView(ctx);
initLightLive(ctx);
initRfidFocusView(ctx);
initLogsAndSessionsView(ctx);
initDuongSettingsView(ctx);
