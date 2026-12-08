# MQTT & Dashboard Contracts

Single source of truth for MQTT topics, payloads, and Node-RED Dashboard 2.0 routes.
Firmware constants live in `firmware/include/topics.h`, and Node-RED flows live in
`nodered/flows.json` (2 tabs: `LaHao - Backend` and `Minh - Backend`).
If you change a topic or payload, update `docs/topics.md`, `firmware/include/topics.h`,
and `nodered/flows.json` in the same pull request.

All payloads are JSON objects encoded as UTF-8.

## MQTT Topics

| Topic | Direction | Publisher | Subscriber | Payload | Owner |
|---|---|---|---|---|---|
| `study/dht` | ESP32 → Node-RED | ESP32 `dht_flow` | Node-RED (`Minh - Backend`) | `{"temp": number, "hum": number}` | minh |
| `study/timer` | Node-RED → ESP32 | Node-RED (`LaHao - Backend`) | ESP32 `timer_flow` | `{"minutes": number}` | hao |
| `study/lcd` | Node-RED → ESP32 | Node-RED (`LaHao - Backend`) | ESP32 `lcd_flow` | `{"text": string}` | hao |

### Field notes & validation

- `temp`: °C (`-40` to `80`), `hum`: % relative humidity (`0` to `100`).
- `minutes`: integer in `1..120` (active-LOW buzzer sounds for 3s when countdown ends).
- `text`: trimmed non-empty UTF-8 string of `1..16` characters (`< 49` bytes UTF-8), rendered on LCD1602 row 0 while `timer_flow` renders `MM:SS` countdown on row 1.

### Conventions

- Sensor topic (`study/dht`): QoS 0, not retained.
- Command topics (`study/timer`, `study/lcd`): QoS 1, **not retained** (a retained command would re-trigger whenever the ESP32 reconnects).

## Node-RED Dashboard 2.0 (`/dashboard`)

Node-RED serves both the flow backend and the Dashboard 2.0 UI (`@flowfuse/node-red-dashboard` with `includeClientData: true`).

| Page (`ui-page.name`) | Path | Access | Groups |
|---|---|---|---|
| `Đăng ký` | `/sign-in` | Public | `Tạo tài khoản` [hao] |
| `Đăng nhập` | `/login` | Public | `Đăng nhập` [hao] |
| `Tổng quan` | `/overview` | Auth-guarded | `Nhiệt ẩm · DHT22 (Realtime)` [minh], `Lịch sử 24h & Phân tích tối ưu` [minh] |
| `Tài khoản` | `/account` | Auth-guarded | `đăng xuất` [hao] |

## Command REST Endpoints (`LaHao - Backend`, `http://<host>:1880/api/...`)

| Endpoint | Method | Purpose | Owner |
|---|---|---|---|
| `/api/timer` | `POST` | Validate `minutes` (`1..120`), publish `study/timer` | hao |
| `/api/lcd` | `POST` | Validate `text` (`1..16` chars), publish `study/lcd` | hao |

*(Minh's data processing, 24h statistics, and YC11 Bayesian scoring run directly in Node-RED Function nodes + Dashboard 2.0 without HTTP `http in` endpoints, and are unit-tested in pure JS via `nodered/minh_logic.js`.)*
