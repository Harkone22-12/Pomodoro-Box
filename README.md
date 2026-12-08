# Study Station (Trạm học tập Pomodoro)

University IoT project. An ESP32 box sits on a study desk. Its sensors and actuators
communicate over MQTT with a unified **Node-RED** server (`nodered/flows.json`, organized
into 2 member tabs) providing flow processing, Supabase Cloud PostgreSQL persistence,
and the **Node-RED Dashboard 2.0** web interface (`/dashboard`).

```text
ESP32 ──MQTT──▶ Mosquitto ──MQTT──▶ Node-RED (2 tabs: Hào + Minh + Dashboard 2.0) ──HTTPS/REST──▶ Supabase PostgreSQL
  ▲                                        │
  └──────────────────MQTT──────────────────┘
```

> Active members implement and maintain their own flows. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Team

| Handle / branch | Member |
|---|---|
| `minh` | Trần Nguyễn Tuấn Minh |
| `hao` | La Anh Hào |

## Repository layout

```text
firmware/     ESP32 DevKit V1, PlatformIO, Arduino framework
nodered/      Unified Node-RED flow (flows.json), pure JS logic/tests (minh_logic.*), Supabase SQL schema & seed
docs/         topics.md (MQTT & Dashboard contracts), design/ & design_fusion360/, TCTA_*.pdf
mosquitto/    Local MQTT broker config for docker-compose
final_report/ Final report LaTeX skeleton (inherits proposal styling)
```

## Flows

Full payload and API details: [docs/topics.md](docs/topics.md).

| Flow | Owner | Devices | Topic | JSON | Firmware | Node-RED Tab & Dashboard 2.0 |
|---|---|---|---|---|---|---|
| DHT22 | `minh` | DHT22 | `study/dht` (ESP32 → Node-RED) | `{"temp": number, "hum": number}` | `src/flows/dht_flow.*` | Tab `Minh - Backend` · Gauge/Chart realtime, 24h chart, Bayesian insights (mirrored in `nodered/minh_logic.js`) |
| Timer | `hao` | Active buzzer | `study/timer` (Node-RED → ESP32) | `{"minutes": number}` | `src/flows/timer_flow.*` | Tab `LaHao - Backend` · `POST /api/timer` |
| LCD | `hao` | LCD1602 I2C | `study/lcd` (Node-RED → ESP32) | `{"text": string}` | `src/flows/lcd_flow.*` | Tab `LaHao - Backend` · `POST /api/lcd` |
| Auth | `hao` | — | — | — | — | Tab `LaHao - Backend` · Register/Login/Logout + Auth Guard (`users`, `sessions`) |

Advanced goals:

- **minh**: Supabase time-series storage (`sensor_data`, `study_sessions` — YC4), 24h chart & stats (YC5), optimal study condition analysis model using Bayesian Average `m=3` (YC11).
- **hao**: LCD1602 I2C Vietnamese text (YC3), account authentication with Supabase + `bcryptjs` (YC9), optional ESP32 SoftAP Wi-Fi provisioning server (YC12).

### Shared foundation

| Part | Owners | Files |
|---|---|---|
| WiFi + MQTT connect, auto-reconnect | `minh`, `hao` | `firmware/src/net/net.*` |
| Supabase schema & demo seed | `minh`, `hao` | `nodered/supabase_schema.sql`, `nodered/seed_demo.sql` |
| Unified Node-RED backend + Dashboard 2.0 | `minh`, `hao` | `nodered/flows.json` |
| Pin map, topics, `main.cpp` | everyone, via PR | `firmware/include/pins.h`, `firmware/include/topics.h`, `firmware/src/main.cpp`, `docs/topics.md` |

## Pin map (ESP32 DevKit V1)

Source of truth: `firmware/include/pins.h`.

| Device | Pin(s) | Notes |
|---|---|---|
| DHT22 | GPIO4 | Single-bus, 5s interval |
| Active buzzer | GPIO25 | Module is **active-LOW** (LOW = sound) |
| LCD1602 I2C | SDA = GPIO21, SCL = GPIO22 | Address `0x27`, line 0 = reminder (1–16 chars), line 1 = countdown |

## Node-RED Organization (2 Tabs & 4 Dashboard Pages)

- **Node-RED Editor Tabs (`nodered/flows.json`):**
  1. `LaHao - Backend` (`hao`) — `POST /api/timer`, `POST /api/lcd`, and Dashboard 2.0 Auth (`Đăng ký`, `Đăng nhập`, `Tài khoản`, `$pageview` Auth Guard)
  2. `Minh - Backend` (`minh`) — `study/dht` validation (`global.latestDht`), 60s DB rate-limit, 24h chart, session form + Bayesian insights, and shared Supabase `link in/out`
- **Dashboard 2.0 Pages (`/dashboard`):**
  - Public: `Đăng ký` (`/sign-in`), `Đăng nhập` (`/login`)
  - Auth-guarded: `Tổng quan` (`/overview` — Minh's DHT22 Realtime, 24h Chart, Session Form & Optimal Insights), `Tài khoản` (`/account` — Hào's Logout)

## Running locally

Requirements: Docker, Node.js ≥ 20.6, Node-RED (with `@flowfuse/node-red-dashboard` and `bcryptjs` installed and `functionExternalModules: true` in `~/.node-red/settings.js`), PlatformIO (VS Code extension or CLI), and a Supabase project.

### 1. Broker

```bash
docker compose up -d          # Mosquitto on port 1883
```

### 2. Supabase

Run [nodered/supabase_schema.sql](nodered/supabase_schema.sql) in your Supabase SQL Editor (creates `users`, `sessions`, `sensor_data`, `study_sessions` with RLS enabled). Optionally run [nodered/seed_demo.sql](nodered/seed_demo.sql) once to populate demo sessions for YC11.

### 3. Node-RED (Backend + Dashboard 2.0)

```bash
npm install -g node-red
cd ~/.node-red && npm install @flowfuse/node-red-dashboard bcryptjs
# Enable functionExternalModules: true in ~/.node-red/settings.js
# Copy nodered/.env.example to nodered/.env and set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
node-red
```

Import [nodered/flows.json](nodered/flows.json) in Node-RED (`http://localhost:1880`) and open the UI at `http://localhost:1880/dashboard`.

Command endpoints exposed by `LaHao - Backend`:
- `POST /api/timer`, `POST /api/lcd`

Run pure JS unit tests (`minh_logic.js`):

```bash
node --test nodered/minh_logic.test.js
```

### 4. Firmware

```bash
cd firmware
cp include/secrets.example.h include/secrets.h   # WiFi + broker IP of your PC
pio run -t upload
pio device monitor
```

The ESP32 must reach the broker by your PC's **LAN IP**, not `localhost`. Allow port 1883 through the Windows firewall if the ESP32 cannot connect.

To watch MQTT traffic while debugging:

```bash
docker exec -it study-station-mosquitto mosquitto_sub -t 'study/#' -v
```
