# Study Station (Trạm học tập Pomodoro)

University IoT project. An ESP32 box sits on a study desk. Its sensors send data over
MQTT to a **Node-RED backend** (flow processing, REST API, WebSocket, and **Supabase Cloud PostgreSQL** persistence),
while the **custom Web UI** is built separately using standard web technologies (**HTML/CSS/JS**).

```text
ESP32 ──MQTT──▶ Mosquitto ──MQTT──▶ Node-RED Backend (flows + REST API + WS) ──HTTPS/REST──▶ Supabase PostgreSQL
  ▲                                        │                       ▲
  └──────────────────MQTT──────────────────┘                       │
                                           └───REST + WebSocket────┴──▶ Custom Web UI (HTML/CSS/JS)
```

> Each member implements their own flows on their branch. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Team

Each member works on the git branch named after their handle. The same handle
marks their files (`Owner: <handle>`) and stubs (`TODO(<handle>)`).

| Handle / branch | Member |
|---|---|
| `minh` | Trần Nguyễn Tuấn Minh |
| `duong` | Nguyễn Quốc Dương |
| `hao` | La Anh Hào |

## Repository layout

```text
firmware/   ESP32 DevKit V1, PlatformIO, Arduino framework
nodered/    Node-RED backend flows (flows_*.json), pure JS logic/tests, Supabase SQL schema
web/        Custom Web UI in plain HTML/CSS/JS (v3 Focus Grid, connects to Node-RED WS & REST API)
docs/       topics.md: MQTT, WebSocket & REST API contracts, Wireframe/, prototype/, design/
mosquitto/  local broker config for docker-compose
proposal/   official LaTeX project proposal (main.tex, sections/)
```

*(Note: `backend/` and `frontend/src/` are legacy Express/React scaffolds from an earlier draft. The planned frontend uses standard HTML/CSS/JS matching `docs/prototype/` and `frontend/prototype/`.)*

## Flows

Full payload and API details: [docs/topics.md](docs/topics.md).

| Flow | Owner | Devices | Topic | JSON | Firmware | Node-RED Backend & Web UI |
|---|---|---|---|---|---|---|
| DHT | minh | DHT22 | `study/dht` (ESP32 → Node-RED) | `{"temp": number, "hum": number}` | `src/flows/dht_flow.*` | `nodered/flows_minh.json` (`/ws/telemetry`, `/api/history`, `/api/insights`) |
| Light | duong | LDR (analog) | `study/light` (ESP32 → Node-RED) | `{"raw": number, "level": string}` | `src/flows/light_flow.*` | WebSocket `"light"` + Web UI Light meter/alert |
| RFID sessions | duong | RC522 | `study/rfid` (ESP32 → Node-RED) | `{"uid": string, "action": "start"\|"stop"}` | `src/flows/rfid_flow.*` | WebSocket `"rfid"` + Supabase `study_sessions` + Web UI |
| Focus | duong | button, red LED | `study/focus` (ESP32 → Node-RED) | `{"status": "busy"\|"idle"}` | `src/flows/focus_flow.*` | WebSocket `"focus"` + Web UI Focus indicator |
| Timer | hao | active buzzer | `study/timer` (Node-RED → ESP32) | `{"minutes": number}` | `src/flows/timer_flow.*` | `POST /api/timer` + Web UI Timer controls |
| LCD | hao | LCD1602 I2C | `study/lcd` (Node-RED → ESP32) | `{"text": string}` | `src/flows/lcd_flow.*` | `POST /api/lcd` + Web UI LCD composer |

Advanced goals:

- **minh**: Supabase time-series storage (`sensor_data`, `study_sessions`), 24h chart & stats (YC4, YC5), optimal study condition analysis model (YC11).
- **duong**: RFID study sessions, button → red LED (YC1), LDR light alert (YC2), Telegram alert (YC6), weekly email backup (YC7).
- **hao**: LCD1602 I2C Vietnamese text (YC3), account authentication with Supabase `bcrypt` (YC9), ESP32 SoftAP Wi-Fi provisioning server (YC12).

### Shared foundation

| Part | Owner | Files |
|---|---|---|
| WiFi + MQTT connect, auto-reconnect | duong | `firmware/src/net/net.*` |
| Supabase schema (`sensor_data`, `study_sessions`) | minh | `nodered/supabase_schema.sql` |
| Pin map, topics, `main.cpp` | everyone, via PR | `firmware/include/pins.h`, `firmware/include/topics.h`, `firmware/src/main.cpp`, `docs/topics.md` |

## Pin map (ESP32 DevKit V1)

Source of truth: `firmware/include/pins.h`.

| Device | Pin(s) | Notes |
|---|---|---|
| DHT22 | GPIO4 | |
| LDR | GPIO34 | ADC1, so it works with WiFi on. Input-only |
| Active buzzer | GPIO25 | Module is **active-LOW** (LOW = sound) |
| Button | GPIO27 | `INPUT_PULLUP`, pressed = LOW |
| Red LED | GPIO26 | |
| LCD1602 I2C | SDA = GPIO21, SCL = GPIO22 | |
| RC522 (SPI) | SS = 5, SCK = 18, MOSI = 23, MISO = 19, RST = 17 | 3.3 V only |

## Running locally

Requirements: Docker, Node.js ≥ 20.6, Node-RED (core only — no Dashboard 2.0 plugin needed), PlatformIO (VS Code extension or CLI), and a Supabase project.

### 1. Broker

```bash
docker compose up -d          # Mosquitto on port 1883
```

### 2. Supabase

Run [nodered/supabase_schema.sql](nodered/supabase_schema.sql) in your Supabase SQL Editor.

### 3. Node-RED Backend

```bash
npm install -g node-red
# Copy nodered/.env.example to nodered/.env and set SUPABASE_URL and SUPABASE_KEY, then start Node-RED:
node-red
```

Import `nodered/flows_minh.json` in Node-RED (`http://localhost:1880`). This exposes:
- WebSocket: `ws://localhost:1880/ws/telemetry`
- REST API: `GET /api/dht/latest`, `GET /api/history`, `GET /api/insights`

### 4. Web UI (HTML/CSS/JS)

```bash
python -m http.server 5500 -d web    # or: npx serve web
```

Open `http://localhost:5500` in your browser (connects automatically to Node-RED at `http://localhost:1880`).

### 5. Firmware

```bash
cd firmware
cp include/secrets.example.h include/secrets.h   # WiFi + broker IP of your PC
pio run -t upload
pio device monitor
```

The ESP32 must reach the broker by your PC's **LAN IP**, not `localhost`. Allow
port 1883 through the Windows firewall if the ESP32 cannot connect.

To watch MQTT traffic while debugging:

```bash
docker exec -it study-station-mosquitto mosquitto_sub -t 'study/#' -v
```
