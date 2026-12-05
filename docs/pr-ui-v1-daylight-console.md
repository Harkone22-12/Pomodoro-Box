# Đề xuất PR: dùng prototype v1 "Daylight Console" làm Web UI chính

> Bản nháp để cả nhóm (minh, duong, hao) duyệt trước khi ai đó mở PR.
> Theo `CLAUDE.md` §3, không ai tự sửa/xóa file của người khác: mỗi người tự nối lại module của mình.

## 1. Tóm tắt

Nhóm thống nhất dùng giao diện `frontend/prototype/v1-daylight-console/` cho thư mục `web/`.
v1 hiện là **mẫu tĩnh, dữ liệu giả** (không gọi Node-RED, không WebSocket). Còn `web/` hiện tại
(giao diện v3 Focus Grid) đã nối dữ liệu thật của Minh và Dương. Vì vậy PR này **không** chép đè
rồi xóa, mà làm theo 3 giai đoạn:

1. **Khung giao diện (PR chung, nhánh `ui-v1`)**: đưa HTML/CSS v1 vào `web/`, giữ lớp kết nối.
2. **Nối lại module (mỗi người một PR trên nhánh riêng)**: mỗi module trỏ sang phần tử mới của v1.
3. **Dọn dẹp (PR cuối)**: xóa các UI cũ không dùng nữa, sau khi bước 2 chạy ổn.

## 2. Giai đoạn 1: khung giao diện

| File | Việc làm |
|---|---|
| `web/index.html` | Thay bằng `index.html` của v1, **đổi `<script src="app.js">` thành `<script type="module" src="js/app.js">`** |
| `web/styles.css` | Thay bằng `styles.css` của v1 |
| `web/js/app.js` | Viết lại router theo hash của v1 (`#/signin`, `#/register`, `#/workspace[/timer\|lcd\|room\|log]`, `#/history`, `#/settings`) và giữ phần khởi tạo `init*View` + badge kết nối WS |
| `web/js/config.js`, `web/js/ws_client.js` | **Giữ nguyên** |
| `app.js` của v1 (712 dòng) | **Không** chép nguyên. Chỉ lấy phần thuần giao diện (kéo/thả cửa sổ, dock, tabbar mobile, toast). **Bỏ** phần sinh dữ liệu giả (cảm biến đổi ngẫu nhiên, toast "would send") vì sẽ đè dữ liệu thật |
| Ngôn ngữ | v1 viết **tiếng Anh**, proposal và `web/` hiện tại là **tiếng Việt** → dịch nhãn sang tiếng Việt trong cùng PR |

Lưu ý: v1 dùng `data-bind="..."` và `data-action="..."` thay cho `id`. Mỗi module ở giai đoạn 2
nên tìm phần tử bằng `document.querySelector('[data-bind="temp"]')` hoặc nhóm tự thêm `id` vào
HTML v1 cho khớp tên cũ (cách này ít phải sửa JS hơn). **Nhóm cần chọn 1 trong 2 cách trước khi bắt đầu.**

## 3. Giai đoạn 2: bảng ánh xạ cho từng người

### minh: `dht_live.js`, `history_view.js`, `insights_view.js`

| Phần tử cũ (`web/`) | Chỗ tương ứng trong v1 |
|---|---|
| `dht-temp`, `dht-hum` | Cửa sổ **Climate · DHT22** (`data-win="climate"`): `data-bind="temp"`, `data-bind="hum"` |
| `dht-temp-state`, `dht-hum-state`, `dht-tip` | `data-bind="comfort"` (chỉ có 1 ô, cần gộp hoặc thêm ô) |
| `dht-spark-temp`, `dht-spark-hum` | `.spark-temp`, `.spark-hum` |
| `side-temp`, `side-hum` | Chân trang trang đăng nhập (`data-bind="temp"`, `"hum"` trong `screen-auth`) |
| `chart-24h-temp`, `chart-24h-hum`, `chart-24h-empty` | Trang **History**: thẻ "Temperature & humidity, 24 h" |
| `hist-avg-*`, `hist-min-max-temp`, `hist-sample-count`, `ov-*` | Chưa có ô riêng; KPI v1 là `hFocus`, `hRounds`, `hEarly`, `hRem` → **cần thêm** |
| `ins-hour`, `ins-temp`, `ins-hum`, `ins-quality`, `ins-note`… | Thẻ **"Model · best conditions"** (cần thêm `data-bind` cho từng ô) |
| `btn-refresh-history`, `btn-refresh-insights`, `history-tools` | Ô chọn `#range` + `data-action="export"` |

### duong: `light_live.js`, `rfid_focus_view.js`, `logs_sessions_view.js`, `duong_settings_view.js`

| Phần tử cũ (`web/`) | Chỗ tương ứng trong v1 |
|---|---|
| `light-raw`, `light-state`, `light-meter` | Cửa sổ **Light · LDR**: `data-bind="raw"`, `"lightLabel"`, `.segbar` |
| `light-low-alert`, `light-threshold-text` | Chưa có → **cần thêm** alert trong cửa sổ Light |
| `rfid-status-badge`, `rfid-session-meta`, `rfid-elapsed-clock` | Cửa sổ **Session · RC522**: `sessionBadge`, `uid`, `sessionStart`, `sessionElapsed` |
| `rfid-rate-panel`, `[data-rate-value]`, `btn-rate-skip`, `rfid-rate-feedback` | `data-bind="rate"`, `.rate-btn`, `.rate-skip` |
| `btn-rfid-sim` | `data-action="tap"` (`tapLabel`) |
| `rfid-telegram-alert*` | `data-bind="breakAlert"`, `breakAt`, `breakMin` |
| `rfid-unauth-alert`, `rfid-led-text`, `side-led`, `side-rfid` | Chưa có → **cần thêm** |
| `logs-tbody`, `logs-empty` | Cửa sổ **Session log**: `data-bind="logList"` (dạng list, không phải bảng) |
| `sessions-tbody`, `sessions-empty` | Trang History, thẻ **Sessions**: `data-bind="sessionRows"` |
| `cards-tbody`, `card-uid-input`, `card-label-input`, `btn-add-card`, `btn-use-last-uid` | Settings → **Device & cards**: `cardList`, `data-action="add-card"` (chưa có ô nhập UID/nhãn → **cần thêm**) |
| `set-tg-enabled`, `set-tg-chat-id` | `st-tg`, `st-chat` |
| `set-email-enabled` | `st-mail` |
| `set-email-to`, `btn-email-preview`, `btn-email-send`, `email-preview-box` | Chưa có → **cần thêm** |
| `set-temp-high`, `set-light-low`, `set-sit-limit` (+ `-val`), `btn-save-alerts` | Chỉ có `st-remind`; ngưỡng nhiệt/ánh sáng **cần thêm** |
| `btn-tg-test`, `tg-test-msg` | Chưa có → **cần thêm** |

### hao: Timer, LCD, Auth (chưa có module JS trong `web/`)

| Chức năng | Chỗ trong v1 |
|---|---|
| Timer (ID 3, `POST /api/timer`) | Cửa sổ **Timer · Buzzer**: preset `pFocus`/`pShort`/`pLong`, `#custom-min`, `data-action="timer-send"`, `"timer-stop"`, `countdown` |
| LCD (ID 5, `POST /api/lcd`) | Cửa sổ **LCD 16×2**: `#form-lcd`, `#lcd-text` (maxlength 32), `lcdCount`, `lcdHint` |
| Đăng nhập (ID 11) | `#form-signin`: `#si-email`, `#si-pass`, lỗi `#si-*-err` |
| Đăng ký (ID 11) | `#form-register`: `#rg-name`, `#rg-email`, `#rg-pass`, `#rg-pass2` |
| Tài khoản (ID 11, `/api/account`) | Settings → **Account**: `#st-name`, `#st-email`, `data-action="change-pass"`, nút logout (icon `i-logout`) |
| Pomodoro preset | Settings → **Pomodoro**: `#st-focus`, `#st-short`, `#st-long`, `#st-every` |

Hào tạo file mới của mình, ví dụ `web/js/timer_lcd_view.js` và `web/js/auth_view.js`.

## 4. Giai đoạn 3: dọn dẹp (chỉ khi giai đoạn 2 đã chạy)

Đề xuất xóa, **từng mục cần cả nhóm đồng ý**:

- `frontend/src/`, `frontend/index.html`, `frontend/package.json`, `frontend/tsconfig.json`, `frontend/vite.config.ts` (React cũ)
- `frontend/prototype/v2-teal-desk/` (và `v1-daylight-console/` sau khi đã chuyển sang `web/`)
- `backend/` (Express cũ, đã thay bằng Node-RED)
- Ảnh chụp prototype trong `docs/prototype/` và `proposal/assets/`: **giữ lại**, vì proposal đang tham chiếu tới

Cập nhật `README.md` phần "Repository layout" và "Web UI" cho đúng.

## 5. Checklist kiểm tra

- [ ] `python -m http.server 5500 -d web` mở được mọi màn: signin, register, workspace (desktop + 4 tab mobile), history, settings
- [ ] Không còn dữ liệu giả: tắt Node-RED thì badge báo "Mất kết nối" và số liệu không tự nhảy
- [ ] DHT, Light, RFID, Log cập nhật qua `ws://…:1880/ws/telemetry`
- [ ] History, Insights, Sessions gọi đúng REST API
- [ ] Settings của Dương lưu được (alerts, cards, Telegram, email)
- [ ] Timer, LCD, Auth của Hào gọi đúng `/api/timer`, `/api/lcd`, `/api/auth/*`
- [ ] Giao diện tiếng Việt, đủ 3 khổ (> 1180 px, tablet, mobile)

---

## Nội dung PR giai đoạn 1 (dán vào GitHub)

**Tiêu đề:** `chore(web): adopt v1 Daylight Console as the Web UI shell`

**Mô tả:**

Thay giao diện v3 Focus Grid trong `web/` bằng prototype v1 Daylight Console mà nhóm đã chọn.

- Thay `web/index.html`, `web/styles.css` bằng bản v1, dịch nhãn sang tiếng Việt.
- Viết lại router trong `web/js/app.js` theo hash của v1; giữ `config.js`, `ws_client.js`.
- Chỉ lấy phần tương tác giao diện từ `app.js` của v1; bỏ toàn bộ dữ liệu giả.
- **Chưa** sửa module của từng người. Sau PR này các module cũ sẽ không tìm thấy phần tử
  → mỗi người mở PR riêng để nối lại theo bảng ánh xạ trong `docs/pr-ui-v1-daylight-console.md`.

Cần review: Minh, Dương (thêm tên GitHub của hai bạn vào ô Reviewers).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
