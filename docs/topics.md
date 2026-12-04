# MQTT topics

Single source of truth for topics and payloads. Firmware constants live in
`firmware/include/topics.h`, and Node-RED flows subscribe/publish to these exact topics
(e.g., `nodered/flows_minh.json`). If you change a topic, update `docs/topics.md`,
`firmware/include/topics.h`, and the corresponding Node-RED flow in the same pull request.

All payloads are JSON objects encoded as UTF-8.

| Topic | Direction | Publisher | Subscriber | Payload | Owner |
|---|---|---|---|---|---|
| `study/dht` | ESP32 → Node-RED | ESP32 `dht_flow` | Node-RED (`flows_minh.json`) | `{"temp": number, "hum": number}` | minh |
| `study/light` | ESP32 → Node-RED | ESP32 `light_flow` | Node-RED (light flow) | `{"raw": number, "level": string}` | duong |
| `study/rfid` | ESP32 → Node-RED | ESP32 `rfid_flow` | Node-RED (rfid flow) | `{"uid": string, "action": "start" \| "stop"}` | duong |
| `study/focus` | ESP32 → Node-RED | ESP32 `focus_flow` | Node-RED (focus flow) | `{"status": "busy" \| "idle"}` | duong |
| `study/timer` | Node-RED → ESP32 | Node-RED (timer flow) | ESP32 `timer_flow` | `{"minutes": number}` | hao |
| `study/lcd` | Node-RED → ESP32 | Node-RED (lcd flow) | ESP32 `lcd_flow` | `{"text": string}` | hao |

The focus flow (button → red LED) runs on the ESP32 and publishes `study/focus` to sync status with the custom Web UI via Node-RED.

## Field notes

- `temp`: °C, `hum`: % relative humidity.
- `raw`: ADC reading 0–4095 (12-bit). `level`: `"low"` (`raw < 1200`, ~`< 300 lux`), `"ok"` (`1200 <= raw < 2800`), `"bright"` (`raw >= 2800`).
- `uid`: card UID as an uppercase hex string without separators (e.g., `"A1B2C3D4"`).
- `minutes`: a positive number. Valid range to be chosen by hao.
- `text`: the LCD1602 shows 2 × 16 characters. Decide how longer text is handled.

## Suggested conventions (team to confirm)

- Sensor topics: QoS 0, not retained.
- Command topics (`study/timer`, `study/lcd`): QoS 1, **not retained**. A retained
  timer command would fire again every time the ESP32 reconnects.

## Node-RED Backend ↔ Custom Web UI contract

Node-RED serves **only as the backend** (no Node-RED Dashboard 2.0 UI). The custom Web UI
(built with standard HTML/CSS/JS) communicates with Node-RED over WebSocket and REST API.

### WebSocket (`ws://<host>:1880/ws/telemetry`)

| Message `type` | Direction | `data` payload | Owner |
|---|---|---|---|
| `"dht"` | Node-RED → Web UI | `{"temp": number, "hum": number, "ts": string}` | minh |
| `"light"` | Node-RED → Web UI | `{"raw": number, "level": "low" \| "ok" \| "bright", "isLow": boolean, "threshold": number, "ts": string}` | duong |
| `"rfid"` | Node-RED → Web UI | `{"uid": string, "action": "start" \| "stop", "authorized": boolean, "sessionId"?: number, "startedAt"?: string, "endedAt"?: string, "durationMin"?: number, "ts": string}` | duong |
| `"focus"` | Node-RED → Web UI | `{"status": "busy" \| "idle", "ts": string}` | duong |
| `"alert"` | Node-RED → Web UI | `{"kind": "telegram_break", "elapsedMin": number, "limitMin": number, "uid": string, "sentAt": string, "message": string}` | duong |
| `"log"` | Node-RED → Web UI | `{"channel": string, "content": string, "status": string, "created_at": string}` | duong |

### REST API (`http://<host>:1880/api/...`)

| Endpoint | Method | Purpose | Owner |
|---|---|---|---|
| `/api/dht/latest` | `GET` | Latest cached DHT22 reading (`{"temp", "hum", "ts"}`) | minh |
| `/api/history?hours=24` | `GET` | 24h `sensor_data` summary stats & time-series points | minh |
| `/api/insights?tz=7` | `GET` | YC11 optimal study condition analysis from `study_sessions` | minh |
| `/api/timer`, `/api/lcd` | `POST` | Publish Pomodoro timer & LCD text commands to MQTT | hao |
| `/api/auth/login`, `/api/auth/register` | `POST` | Account auth (`users` table, `bcrypt` + session token) | hao |
| `/api/duong/state` | `GET` | Cached light, focus, active/completed RFID session & alert settings (`flows_duong.json`) | duong |
| `/api/rfid/simulate`, `/api/sessions`, `/api/sessions/rate` | `GET`/`POST` | Simulate RFID tap, list recent `study_sessions`, save focus rating (1–5) | duong |
| `/api/logs` | `GET` | Recent MQTT / Telegram / Email event logs (`event_logs`) | duong |
| `/api/settings/alerts` | `GET`/`PUT` | Telegram (>60m), weekly Gmail SMTP, and light/temp alert thresholds | duong |
| `/api/cards`, `/api/cards/:uid` | `GET`/`POST`/`DELETE` | Manage authorized RFID cards (`rfid_cards`) | duong |
| `/api/alerts/telegram/test`, `/api/reports/weekly/preview`, `/api/reports/weekly/send` | `GET`/`POST` | Test Telegram Bot (YC6) and preview/send weekly Gmail SMTP report (YC7) | duong |
| `/api/settings/pomodoro`, `/api/devices` | `GET`/`PUT` | Pomodoro cycle configuration & ESP32 SoftAP status | hao |
