# Ôn tập phần của Hào — Study Station (Pomodoro Box)

> Người thực hiện: **La Anh Hào (24127361)**, nhánh `hao` / `hao-new`.
> File này gom **tất cả phần Hào làm** trong đồ án, đi từ phần cứng → firmware → mạng → Node-RED → Supabase,
> và giải thích code từng đoạn để ôn khi bị hỏi vấn đáp.

---

## 0. Mục lục

1. [Hào làm những gì? (tổng quan)](#1-hào-làm-những-gì)
2. [Kiến trúc hệ thống và đường đi của dữ liệu](#2-kiến-trúc-hệ-thống)
3. [Phần cứng: chân cắm (`pins.h`) và topic (`topics.h`)](#3-phần-cứng-chân-cắm-và-topic)
4. [`main.cpp` — vòng đời setup/loop](#4-maincpp--vòng-đời-setuploop)
5. [Timer + còi (`timer_flow.cpp`)](#5-timer--còi-active-buzzer--timer_flowcpp)
6. [LCD1602 I2C tiếng Việt (`lcd_flow.cpp`) — YC3](#6-lcd1602-i2c-tiếng-việt--lcd_flowcpp--yc3)
7. [Lớp mạng WiFi + MQTT (`net.cpp`)](#7-lớp-mạng-wifi--mqtt--netcpp)
8. [Host Mosquitto bằng Docker](#8-host-mosquitto-bằng-docker)
9. [Node-RED: tab `LaHao - Backend` — điều khiển Timer/LCD](#9-node-red-điều-khiển-timer-và-lcd)
10. [Node-RED: Đăng ký / Đăng nhập / Đăng xuất / Auth Guard — YC9](#10-node-red-xác-thực-tài-khoản--yc9)
11. [Supabase: bảng `users` và `sessions`](#11-supabase-bảng-users-và-sessions)
12. [Kịch bản demo đầu-cuối](#12-kịch-bản-demo-đầu-cuối)
13. [Câu hỏi vấn đáp hay gặp + gợi ý trả lời](#13-câu-hỏi-vấn-đáp-hay-gặp)
14. [Những điểm cần biết / hạn chế](#14-những-điểm-cần-biết--hạn-chế)

---

## 1. Hào làm những gì?

Theo bảng chức năng trong báo cáo cuối (`final_report/sections/01_danh_sach_chuc_nang.tex`):

| ID | Chức năng | Loại | File chính |
|---|---|---|---|
| 2 | **Còi báo Active Buzzer 5V** (hẹn giờ Pomodoro) | Căn bản | `firmware/src/flows/timer_flow.*`, Node-RED nhóm `Timer` |
| 6 | **YC3: LCD1602 I2C** hiển thị tiếng Việt có dấu + đếm ngược | Nâng cao | `firmware/src/flows/lcd_flow.*`, Node-RED nhóm `LCD` |
| 7 | **YC9: Supabase Cloud** — đăng ký, đăng nhập, đăng xuất, chặn trang khi chưa đăng nhập | Nâng cao | Node-RED tab `LaHao - Backend`, bảng `users`, `sessions` |

Phần dùng chung với Minh: `firmware/src/net/net.*` (WiFi + MQTT), `nodered/supabase_schema.sql`, `nodered/flows.json`, broker Mosquitto chạy bằng Docker (`docker-compose.yml`, `mosquitto/mosquitto.conf`).

> **YC12 (SoftAP cấu hình Wi-Fi) đã bỏ, không tính điểm.** Code `firmware/src/net/wifi_portal.*` vẫn còn trong repo
> và vẫn được gọi từ `net.cpp` và `lcd_flow.cpp`. Xem [mục 7.4](#74-phần-softap-còn-sót-trong-code-yc12-đã-bỏ) để biết cần
> nói gì nếu thầy hỏi tới đoạn đó.

---

## 2. Kiến trúc hệ thống

```text
 Trình duyệt (Dashboard 2.0)
        │  (WebSocket của Dashboard)
        ▼
   Node-RED  ── HTTPS/REST ──▶ Supabase (users, sessions)
        │
        │ MQTT publish  study/timer {"minutes":25}
        │ MQTT publish  study/lcd   {"text":"Học bài thôi"}
        ▼
   Mosquitto (broker, cổng 1883, chạy trong container Docker trên laptop — xem mục 8)
        │
        ▼ MQTT subscribe
   ESP32 ── GPIO25 ──▶ Còi active-LOW
         ── I2C (SDA 21, SCL 22) ──▶ LCD1602 địa chỉ 0x27
```

**Hướng dữ liệu của phần Hào là Node-RED → ESP32** (lệnh điều khiển). Ngược lại phần của Minh (DHT22) là ESP32 → Node-RED.

Ví dụ một lần bấm nút "25 phút":

1. Người dùng bấm nút `25 phút` trên trang **Tổng quan** → Node-RED nhận `msg.payload = {minutes: 25}`.
2. Function `validate minutes` kiểm tra 1..120 → hợp lệ.
3. Node `mqtt out` gửi `{"minutes":25}` lên topic `study/timer`, QoS 1, không retain.
4. Đồng thời hiện thông báo "Đã hẹn giờ 25 phút".
5. Mosquitto chuyển tin cho ESP32 (đã subscribe `study/timer`).
6. `net.cpp` nhận tin → gọi `timerOnMessage()` → bắt đầu đếm.
7. `lcdLoop()` mỗi vòng hỏi `timeRemain()` và vẽ `MM:SS` lên dòng 2 của LCD.
8. Hết giờ → còi kêu 3 giây rồi tắt.

---

## 3. Phần cứng: chân cắm và topic

### `firmware/include/pins.h` (phần của Hào)

```cpp
constexpr uint8_t PIN_BUZZER = 25;
constexpr uint8_t BUZZER_ON  = LOW;   // module active-LOW: LOW = kêu
constexpr uint8_t BUZZER_OFF = HIGH;

constexpr uint8_t PIN_I2C_SDA = 21;
constexpr uint8_t PIN_I2C_SCL = 22;
```

- **Active buzzer**: còi có sẵn mạch dao động bên trong, chỉ cần cấp mức logic là kêu (khác *passive buzzer* phải tạo xung PWM/`tone()`).
- **Active-LOW**: module dùng transistor PNP / mạch kéo lên, nên đưa chân về **LOW thì kêu**, HIGH thì tắt. Vì vậy code không viết thẳng `LOW/HIGH` mà dùng hằng `BUZZER_ON/BUZZER_OFF` → đọc dễ, đổi module chỉ sửa 1 chỗ.
- **`constexpr`** thay vì `#define`: có kiểu dữ liệu (`uint8_t`), được compiler kiểm tra, không bị lỗi thay thế văn bản như macro.
- **GPIO21/22** là chân I2C mặc định của ESP32 DevKit V1.

### `firmware/include/topics.h`

```cpp
#define TOPIC_TIMER "study/timer"  // hao {"minutes": number}
#define TOPIC_LCD   "study/lcd"    // hao {"text": string}
```

Hợp đồng (contract) nằm ở `docs/topics.md`:

| Topic | Hướng | Payload | Ràng buộc |
|---|---|---|---|
| `study/timer` | Node-RED → ESP32 | `{"minutes": number}` | số nguyên 1..120 |
| `study/lcd` | Node-RED → ESP32 | `{"text": string}` | 1..16 ký tự, < 49 byte UTF-8 |

Quy ước: lệnh dùng **QoS 1, không retain**.
- **QoS 1** = "ít nhất một lần": broker đảm bảo ESP32 nhận được (có thể trùng, nhưng gửi lại cùng lệnh hẹn giờ thì vô hại).
- **Không retain**: nếu retain, mỗi lần ESP32 mất mạng rồi kết nối lại, broker sẽ gửi lại lệnh cũ → hẹn giờ lại từ đầu ngoài ý muốn.

---

## 4. `main.cpp` — vòng đời setup/loop

```cpp
void setup() {
  Serial.begin(115200);
  netSetup();      // WiFi + MQTT (+ đọc Wi-Fi đã lưu từ SoftAP)
  dhtSetup();      // Minh
  timerSetup();    // Hào
  lcdSetup();      // Hào
}

void loop() {
  netLoop();
  dhtLoop();
  timerLoop();
  lcdLoop();
}
```

Ý tưởng chính: **mỗi flow là một module có `xxxSetup()` và `xxxLoop()`**, `main.cpp` chỉ gọi lần lượt. Đây là kiểu **đa nhiệm hợp tác (cooperative multitasking)**: không có hàm nào được dùng `delay()` dài, mỗi `xxxLoop()` chỉ kiểm tra "đã đến lúc chưa?" bằng `millis()` rồi trả về ngay. Nhờ vậy MQTT vẫn được phục vụ, LCD vẫn cập nhật trong khi còi đang kêu.

`netSetup()` phải gọi **trước** `timerSetup()`/`lcdSetup()` vì hai hàm này gọi `netSubscribe()`.

---

## 5. Timer + còi active buzzer — `timer_flow.cpp`

### 5.1. Biến trạng thái (trong `namespace {}` ẩn danh)

```cpp
namespace {
enum class State { idle, timing, buzzing };
State state = State::idle;
unsigned long startTime;     // millis() lúc bắt đầu đếm
unsigned long duration;      // tổng thời gian đếm (ms)
constexpr unsigned long MS_PER_MINUTE = 60000UL;
constexpr int MIN_MINUTES = 1;
constexpr int MAX_MINUTES = 120;
constexpr unsigned long BUZZ_MS = 3000UL;   // còi kêu 3 giây
unsigned long buzzStart;     // millis() lúc bắt đầu kêu
}
```

- **Namespace ẩn danh**: các biến này chỉ thấy được trong file `timer_flow.cpp` (giống `static`), tránh trùng tên với file khác (ví dụ `lcd_flow.cpp` cũng có biến riêng).
- Biến toàn cục/namespace-scope được C++ **tự khởi tạo bằng 0**, nên `startTime`, `duration` ban đầu = 0.
- **`enum class`**: enum có phạm vi, phải viết `State::idle`, không tự đổi sang `int` → an toàn hơn `enum` thường.
- Hậu tố `UL` = `unsigned long` để phép nhân `minutes * 60000UL` không bị tràn kiểu `int`.

### 5.2. Máy trạng thái (state machine)

```text
         nhận {"minutes":N} hợp lệ
  idle ───────────────────────────▶ timing
   ▲                                  │ millis()-startTime >= duration
   │                                  ▼
   └──── millis()-buzzStart >= 3s ── buzzing   (còi BUZZER_ON)
```

Nhận lệnh mới khi đang `timing` hoặc `buzzing` → reset về `timing` với thời gian mới và **tắt còi** (dòng `digitalWrite(PIN_BUZZER, BUZZER_OFF)` trong `timerOnMessage`).

### 5.3. `timerSetup()`

```cpp
void timerSetup() {
  pinMode(PIN_BUZZER, OUTPUT);
  digitalWrite(PIN_BUZZER, BUZZER_OFF);   // tắt còi ngay khi khởi động
  netSubscribe(TOPIC_TIMER, timerOnMessage);
}
```

- Đặt chân là OUTPUT, **ghi OFF ngay** để còi không kêu "bíp" khi vừa cấp điện (vì active-LOW, chân mặc định LOW có thể làm còi kêu).
- `netSubscribe` đăng ký: "khi có tin trên `study/timer` thì gọi hàm `timerOnMessage`" — đây là **callback / con trỏ hàm**.

### 5.4. `timerOnMessage()` — đọc và kiểm tra JSON

```cpp
void timerOnMessage(const char *payload, size_t length) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) { ...; return; }                         // 1. JSON sai cú pháp
  if (!doc["minutes"].is<int>()) { ...; return; }   // 2. không phải số nguyên
  int minutes = doc["minutes"];
  if (minutes < MIN_MINUTES || minutes > MAX_MINUTES) { ...; return; } // 3. ngoài 1..120
  duration  = minutes * MS_PER_MINUTE;
  startTime = millis();
  state     = State::timing;
  digitalWrite(PIN_BUZZER, BUZZER_OFF);
}
```

- Dùng **ArduinoJson v7**: `JsonDocument` tự cấp phát bộ nhớ (v6 cần `StaticJsonDocument<N>`).
- `deserializeJson(doc, payload, length)` truyền cả `length` để không đọc lố buffer.
- `is<int>()` loại các trường hợp `"25"` (chuỗi), `25.5` (số thực), `null`, thiếu key.
- **Kiểm tra 3 lớp** (cú pháp → kiểu → khoảng giá trị). Đây là nguyên tắc **"không tin dữ liệu từ mạng"**: dù Node-RED đã kiểm tra, ESP32 vẫn kiểm tra lại vì ai cũng có thể publish lên broker (ví dụ `mosquitto_pub`).
- Mỗi lỗi in log `[timer] ...` ra Serial để debug.

### 5.5. `timerLoop()` — không dùng `delay()`

```cpp
switch (state) {
  case State::idle: break;
  case State::timing:
    if (millis() - startTime >= duration) {
      digitalWrite(PIN_BUZZER, BUZZER_ON);
      state = State::buzzing;
      buzzStart = millis();
    }
    break;
  case State::buzzing:
    if (millis() - buzzStart >= BUZZ_MS) {
      digitalWrite(PIN_BUZZER, BUZZER_OFF);
      state = State::idle;
    }
    break;
}
```

- **Vì sao không `delay(3000)`?** `delay` chặn toàn bộ `loop()` → trong 3 giây đó MQTT không được xử lý (có thể bị broker ngắt vì không gửi keep-alive), LCD không cập nhật, DHT không đọc.
- **Vì sao viết `millis() - startTime >= duration` mà không viết `millis() >= startTime + duration`?** `millis()` là `unsigned long` 32 bit, **tràn về 0 sau ~49,7 ngày**. Phép trừ số không dấu vẫn cho kết quả đúng khi tràn (số học modulo 2³²), còn phép cộng thì sai.

### 5.6. `timeRemain()` — cho LCD dùng

```cpp
unsigned int timeRemain() {
  unsigned long timePassed = millis() - startTime;
  if (state == State::buzzing || state == State::idle || timePassed > duration)
    return 0;
  return (duration - timePassed) / 1000;   // số giây còn lại
}
```

Hàm này được khai báo trong `timer_flow.h` để `lcd_flow.cpp` gọi. Timer **không tự vẽ LCD** — mỗi module lo phần cứng của mình, LCD chỉ "hỏi" timer còn bao nhiêu giây (tách trách nhiệm).

---

## 6. LCD1602 I2C tiếng Việt — `lcd_flow.cpp` — YC3

### 6.1. Thư viện và biến

```cpp
#include <LCDI2C_Multilingual.h>   // thư viện locple/LCDI2C_Multilingual (ghim theo commit trong platformio.ini)
#include <Wire.h>                  // I2C

constexpr uint8_t LCD_ADDR = 0x27;   // địa chỉ I2C của module PCF8574
constexpr uint8_t LCD_COLS = 16;
constexpr uint8_t LCD_ROWS = 2;
LCDI2C_Vietnamese lcd(LCD_ADDR, LCD_COLS, LCD_ROWS);
constexpr size_t buffer = 49;
char textBuf[buffer];               // nội dung dòng 1
bool needRedraw = false;            // cờ: có text mới cần vẽ lại
unsigned int secBefore = UINT_MAX;  // giây đã vẽ lần trước
bool portalShown = false;           // đang hiện màn hình SoftAP? (phần YC12 đã bỏ)
```

**Tại sao hiển thị được tiếng Việt có dấu?**
- LCD1602 (chip HD44780) chỉ có bảng ký tự ROM (ASCII + ký tự Nhật), **không có chữ có dấu**.
- Chip có **8 ô CGRAM** cho phép tự vẽ 8 ký tự 5×8 pixel.
- Lớp `LCDI2C_Vietnamese` nhận chuỗi **UTF-8**, tách từng ký tự; ký tự ASCII in thẳng, ký tự có dấu (ă, ơ, ạ, ...) thì tự tạo glyph vào CGRAM và in ô đó. Vì chỉ có 8 ô, **một màn hình không nên có quá 8 ký tự có dấu khác nhau**.

**Tại sao buffer = 49 byte?** Một ký tự tiếng Việt trong UTF-8 chiếm tối đa **3 byte**. 16 ký tự × 3 = 48 byte + 1 byte `'\0'` kết thúc chuỗi = 49.

### 6.2. `lcdSetup()`

```cpp
Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);  // khởi tạo I2C trên chân 21/22
lcd.init();
lcd.backlight();                        // bật đèn nền
lcd.setCursor(0, 0);                    // (cột 0, dòng 0)
lcd.print("Trạm học tập");              // màn hình chào
netSubscribe(TOPIC_LCD, lcdOnMessage);
```

**I2C** chỉ cần 2 dây (SDA dữ liệu, SCL xung nhịp) + VCC + GND, thay vì 6–10 dây như LCD song song. Module PCF8574 sau lưng LCD chuyển I2C → song song.

### 6.3. `lcdOnMessage()` — nhận text

```cpp
JsonDocument doc;
if (deserializeJson(...)) return;                 // JSON sai
if (!doc["text"].is<const char *>()) return;      // không phải chuỗi
const char *t = doc["text"];
if (strlen(t) >= sizeof(textBuf)) return;         // dài quá buffer (tính theo byte)
if (t[0] == '\0') return;                         // chuỗi rỗng
snprintf(textBuf, sizeof(textBuf), "%s", t);      // chép an toàn
needRedraw = true;                                // KHÔNG vẽ ở đây
```

Hai ý quan trọng:
1. **`snprintf` thay `strcpy`**: luôn giới hạn theo kích thước buffer và luôn có `'\0'` → chống **tràn bộ đệm (buffer overflow)**.
2. **Không vẽ LCD trong callback**, chỉ bật cờ `needRedraw`. Callback chạy bên trong `mqttClient.loop()`; vẽ I2C chậm, nên để `lcdLoop()` làm sau. Đây là mẫu **"đặt cờ trong callback, xử lý ở loop"**.

Tại sao phải chép sang `textBuf` mà không giữ con trỏ `t`? Vì `t` trỏ vào bên trong `doc` — biến cục bộ, **bị hủy khi hàm kết thúc** → con trỏ treo (dangling pointer).

### 6.4. `lcdLoop()` — vẽ màn hình

```cpp
if (wifiPortalIsActive()) {           // (a) đang ở chế độ SoftAP
  if (!portalShown) { drawPortal(); portalShown = true; }
  return;
}
if (portalShown) { portalShown = false; needRedraw = true; }   // (b) thoát portal

unsigned int sec = timeRemain();
if (needRedraw) {                     // (c) có text mới: xóa và vẽ lại cả 2 dòng
  lcd.clear();
  lcd.setCursor(0, 0); lcd.print(textBuf);
  drawTime(sec);
  needRedraw = false;
}
if (secBefore != sec) drawTime(sec);  // (d) giây thay đổi: chỉ vẽ lại dòng 2
```

- **Chỉ vẽ khi có thay đổi**: không gọi `lcd.clear()` mỗi vòng loop (sẽ nhấp nháy và tốn thời gian I2C). Dòng 2 chỉ vẽ lại **1 lần/giây** nhờ so sánh `secBefore`.
- `secBefore = UINT_MAX` ban đầu → giá trị "không thể có", đảm bảo lần đầu luôn vẽ `00:00`.
- Phần (a) và (b) là của YC12 đã bỏ: `drawPortal()` hiện "Cấu hình WiFi / 192.168.4.1" khi ESP32 phát SoftAP.
  Khi chạy bình thường, `wifiPortalIsActive()` luôn trả `false` nên hai nhánh này bị bỏ qua, chỉ còn (c) và (d).

### 6.5. `drawTime()` — định dạng MM:SS

```cpp
char countDown[LCD_COLS + 1];                 // 17 byte
unsigned int minutes = secRemain / 60;
unsigned int seconds = secRemain % 60;
secBefore = secRemain;
int len = snprintf(countDown, sizeof(countDown), "%02u:%02u", minutes, seconds);
if (len < 0) len = 0;
if (len > LCD_COLS) len = LCD_COLS;
memset(countDown + len, ' ', LCD_COLS - len); // đệm khoảng trắng đến hết dòng
countDown[LCD_COLS] = '\0';
lcd.setCursor(0, 1);
lcd.print(countDown);
```

- `%02u` = số không dấu, tối thiểu 2 chữ số, thêm 0 phía trước (`5` → `05`).
- 120 phút → `120:00` (6 ký tự); 99 phút → `99:00` (5 ký tự). **Đệm khoảng trắng** để ghi đè ký tự thừa của chuỗi dài hơn lần trước, mà không cần `lcd.clear()` (tránh nhấp nháy dòng 1).

---

## 7. Lớp mạng WiFi + MQTT — `net.cpp`

File dùng chung với Minh. Đây là phần **kết nối tới broker Mosquitto** (mục 8) và nhận lệnh cho Timer/LCD.

### 7.1. API cho các flow (`net.h`)

```cpp
using MqttHandler = void (*)(const char* payload, size_t length);  // con trỏ hàm
void netSetup();
void netLoop();
bool netIsConnected();
bool netPublish(const char* topic, const char* payload);
bool netSubscribe(const char* topic, MqttHandler handler);
```

### 7.2. Bảng đăng ký topic và phân phối tin nhắn

```cpp
struct Subscription { const char* topic; MqttHandler handler; };
Subscription subscriptions[MAX_SUBSCRIPTIONS];   // tối đa 10

void onMqttMessage(char *topic, byte *payload, unsigned int length) {
  char msgBuf[MQTT_BUFFER_SIZE];                 // 512
  size_t copyLen = min(length, 511);
  memcpy(msgBuf, payload, copyLen);
  msgBuf[copyLen] = '\0';                        // payload MQTT không có '\0'
  for (...) if (strcmp(subscriptions[i].topic, topic) == 0)
      subscriptions[i].handler(msgBuf, copyLen); // gọi timerOnMessage / lcdOnMessage
}
```

- PubSubClient chỉ cho **một** callback chung → `net.cpp` tự làm bộ "định tuyến" (dispatcher): so tên topic rồi gọi đúng hàm của flow.
- Payload MQTT là mảng byte, **không kết thúc bằng `'\0'`** → phải chép sang buffer và thêm `'\0'` để các flow xử lý như chuỗi C.
- `resubscribeAll()` được gọi **mỗi lần kết nối lại MQTT**, vì broker quên các subscription khi phiên cũ mất (clean session). Nhờ vậy flow chỉ cần gọi `netSubscribe` một lần trong setup.

### 7.3. Kết nối lại không chặn

```cpp
if (lastWifiAttemptMs != 0 && (now - lastWifiAttemptMs) < WIFI_RETRY_MS) return;
```

Thử lại WiFi/MQTT mỗi 5 giây, không có vòng `while (!connected) delay(500);` → mất mạng thì còi và LCD **vẫn chạy**.

### 7.4. Phần SoftAP còn sót trong code (YC12 đã bỏ)

YC12 không tính điểm, nhưng code vẫn còn và **vẫn chạy**, nên cần hiểu nó ở mức tổng quát.
Nếu thầy hỏi, trả lời: *"Đây là phần YC12 em đã thử làm nhưng bỏ, không đăng ký tính điểm. Nó chỉ bật khi
ESP32 không vào được Wi-Fi trong 20 giây; bình thường không ảnh hưởng tới Timer/LCD."*

Thứ tự ESP32 chọn Wi-Fi: **Wi-Fi đã lưu trong flash (Preferences) được ưu tiên trước `secrets.h`**. Muốn dùng lại
`WIFI_SSID` trong `secrets.h` thì xóa flash bằng `pio run -t erase` rồi nạp lại.

```cpp
void netSetup() {
  ...
  timeStart = millis();
  if (!wifiPortalLoadCredentials(SSID, password)) {   // ưu tiên Wi-Fi đã lưu trong flash
    SSID = WIFI_SSID;                                 // không có thì lấy từ secrets.h
    password = WIFI_PASSWORD;
  }
  ensureWifiConnected(millis());
}

void ensureWifiConnected(unsigned long now) {
  if (wifiPortalIsActive()) return;                   // đang ở portal: không tự kết nối nữa
  if (WiFi.status() == WL_CONNECTED) { anyConnected = true; ...; return; }
  if (!anyConnected && now - timeStart > PORTAL_RETRY_MS) {   // 20 s chưa từng kết nối
    wifiPortalStart();
    return;
  }
  ... thử WiFi.begin() mỗi 5 s ...
}
```

Logic: **Sau khi khởi động 20 giây mà chưa từng vào được Wi-Fi** → bật SoftAP. Biến `anyConnected` đảm bảo: nếu đã từng kết nối rồi mà sau đó router tắt tạm thời, ESP32 **không** nhảy sang portal mà chỉ chờ kết nối lại (tránh mở portal oan khi mạng chập chờn).

`netLoop()` gọi `wifiPortalLoop()` mỗi vòng để phục vụ web/DNS.

---

## 8. Host Mosquitto bằng Docker

### 8.1. Mosquitto là gì, vì sao cần

- **MQTT** là giao thức **publish/subscribe**: bên gửi không gửi thẳng cho bên nhận, mà gửi lên một **topic** ở
  **broker**; ai đã **subscribe** topic đó thì broker chuyển tin cho họ.
- **Mosquitto** (Eclipse) là phần mềm **broker** MQTT. Trong đồ án nó là "bưu điện" ở giữa:
  - Node-RED **publish** `study/timer`, `study/lcd` → Mosquitto → ESP32 (đã **subscribe**).
  - ESP32 **publish** `study/dht` → Mosquitto → Node-RED (phần Minh).
- Lợi ích: ESP32 và Node-RED **không cần biết địa chỉ của nhau**, chỉ cần biết địa chỉ broker. Thêm thiết bị mới
  chỉ việc subscribe cùng topic.

### 8.2. Docker là gì, vì sao dùng Docker

- **Image**: bản đóng gói sẵn phần mềm + mọi thứ nó cần (ở đây là `eclipse-mosquitto:2`, tải từ Docker Hub).
- **Container**: một bản đang chạy của image, tách biệt với hệ điều hành của laptop.
- **Docker Compose**: mô tả container bằng file `docker-compose.yml`, chạy bằng một lệnh.

Vì sao không cài Mosquitto thẳng vào Windows:
1. **Không phải cài đặt**: chỉ cần Docker Desktop, máy nào trong nhóm cũng chạy giống nhau.
2. **Cấu hình nằm trong repo** (`mosquitto/mosquitto.conf`) → cả nhóm dùng chung một cấu hình.
3. **Dọn dẹp dễ**: xóa container là sạch, không để lại service trong Windows.
4. Database dùng Supabase Cloud nên compose **chỉ có một service** là broker.

### 8.3. `docker-compose.yml` — giải thích từng dòng

```yaml
services:
  mosquitto:
    image: eclipse-mosquitto:2            # image chính thức, phiên bản 2.x
    container_name: study-station-mosquitto
    ports:
      - "1883:1883"                       # cổng_laptop:cổng_container
    volumes:
      - ./mosquitto/mosquitto.conf:/mosquitto/config/mosquitto.conf:ro
    restart: unless-stopped
```

| Dòng | Ý nghĩa |
|---|---|
| `image: eclipse-mosquitto:2` | Dùng Mosquitto bản 2.x. Docker tự tải về lần đầu. |
| `container_name` | Đặt tên cố định để gọi `docker logs study-station-mosquitto`, `docker exec ...`. |
| `ports: "1883:1883"` | **Port mapping**: kết nối tới cổng 1883 **của laptop** được Docker chuyển vào cổng 1883 **trong container**. Không có dòng này thì broker chỉ nằm trong mạng riêng của Docker, ESP32 không vào được. |
| `volumes: ...:ro` | **Gắn file cấu hình** của repo vào đúng chỗ Mosquitto đọc trong container. `ro` = read-only, container không sửa được file. Sửa file thì chỉ cần restart container. |
| `restart: unless-stopped` | Container tự chạy lại khi Docker khởi động lại hoặc khi bị lỗi, trừ khi mình tự `stop`. |

### 8.4. `mosquitto/mosquitto.conf`

```conf
listener 1883 0.0.0.0
allow_anonymous true
```

- **`listener 1883 0.0.0.0`**: nghe cổng 1883 trên **mọi địa chỉ mạng**. Mosquitto **bản 2.x mặc định chỉ nhận kết nối
  từ chính máy nó** nếu không khai báo listener — khi đó Docker chuyển kết nối vào cũng bị từ chối.
- **`allow_anonymous true`**: cho kết nối **không cần tài khoản**. Bản 2.x mặc định là `false`. Vì vậy trong
  `secrets.h`, `MQTT_USERNAME` để rỗng. Chỉ dùng cho phát triển/demo; triển khai thật phải đặt mật khẩu
  (`password_file`) và TLS (cổng 8883).

### 8.5. Đường đi của kết nối

```text
ESP32 (10.45.250.245) ──TCP──▶ IP laptop:1883 ──port mapping──▶ container Mosquitto:1883
Node-RED (chạy trên laptop) ──▶ localhost:1883 ──port mapping──▶ cùng container
```

- **ESP32 phải dùng IP LAN của laptop** trong `MQTT_HOST`. `localhost` trên ESP32 là **chính ESP32** — trên đó
  không có broker, nên báo `rc=-2`.
- **ESP32 và laptop phải cùng một mạng** (ví dụ cùng hotspot điện thoại). Wi-Fi công cộng của trường thường
  **cô lập các thiết bị** với nhau nên không kết nối được.
- **Windows Firewall** phải cho phép cổng 1883 vào. Nên đặt mạng hotspot là **Private** và chỉ mở cổng cho Private.
- Trong log broker, mọi client đều hiện địa chỉ `172.18.0.1`: đó là **cổng của mạng ảo Docker**, vì Docker chuyển
  tiếp kết nối nên broker không thấy IP thật của ESP32.

### 8.6. Các lệnh hay dùng

```powershell
docker compose up -d                                # chạy broker ở chế độ nền (-d = detached)
docker ps                                           # xem container có đang Up không
docker logs --tail 30 study-station-mosquitto       # xem ai kết nối / ngắt kết nối
docker compose down                                 # dừng và xóa container
```

Xem mọi tin nhắn đi qua broker (dùng `mosquitto_sub` có sẵn trong container):

```powershell
docker exec -it study-station-mosquitto mosquitto_sub -t "study/#" -v
```

Tự gửi lệnh thử xuống ESP32 mà không cần Node-RED:

```powershell
docker exec -it study-station-mosquitto mosquitto_pub -t study/timer -q 1 -m '{"minutes":1}'
```

`#` là **wildcard nhiều cấp**: `study/#` khớp `study/dht`, `study/timer`, `study/lcd`.

### 8.7. Đọc log broker

| Log | Ý nghĩa |
|---|---|
| `New client connected ... as study-station-esp32 (p4, c1, k15)` | ESP32 vào được. `p4` = MQTT 3.1.1, `c1` = clean session, `k15` = keep-alive 15 giây (mặc định của PubSubClient). |
| `... as nodered-study-station (... k60)` | Node-RED vào được, keep-alive 60 giây. |
| `Client study-station-esp32 ... disconnected: exceeded timeout` | Quá 1,5 × 15 giây broker không nghe gì từ ESP32 (mất Wi-Fi, bị reset, hoặc `loop()` bị chặn) → broker tự ngắt. |
| Không thấy dòng nào của ESP32 | ESP32 không tới được broker: sai `MQTT_HOST`, khác mạng, hoặc firewall. |

Đây cũng là lý do code không được dùng `delay()` dài: `mqttClient.loop()` phải được gọi thường xuyên để gửi gói
keep-alive (PINGREQ), nếu không broker sẽ ngắt kết nối.

---

## 9. Node-RED: điều khiển Timer và LCD

Hai nhóm `Timer` và `LCD` nằm trên trang **Tổng quan** (`/overview`) của Dashboard 2.0, logic ở tab `LaHao - Backend`.

### 9.1. Luồng Timer

```text
[ui-number-input "Thời gian"] → [change: {"minutes": payload}] ┐
[ui-button "25 phút" {"minutes":25}] ──────────────────────────┤
[ui-button "5 phút"]  [ui-button "15 phút"] ───────────────────┤
                                                               ▼
                                              [function "validate minutes"]
                                     output 1 │                 │ output 2
                    ┌─────────────────────────┤                 ▼
                    ▼                         ▼        [change payload = payload.error]
       [mqtt out study/timer QoS1]   [change "Đã hẹn giờ N phút"]      ▼
                                              ▼               [ui-notification]
                                     [ui-notification]
```

- Node **change** dùng biểu thức **JSONata** `{"minutes": payload}` để gói số từ ô nhập thành object đúng contract.
- Function `validate minutes`:

```js
const min = msg.payload && msg.payload.minutes;
if (!Number.isInteger(min) || min <= 0 || min > 120) {
  msg.statusCode = 400;
  msg.payload = { error: "minutes phải là số nguyên tu 1 den 120" };
  return [null, msg];          // gửi ra output 2 (lỗi)
}
msg.payload = { minutes: min }; // chỉ giữ đúng field của contract
return [msg, null];             // gửi ra output 1 (hợp lệ)
```

  - Function có **2 output**: trả về mảng `[out1, out2]`, phần tử `null` = không gửi ra cổng đó. Đây là cách **rẽ nhánh** trong Node-RED.
  - Ghi đè `msg.payload = {minutes: min}` để loại bỏ field lạ, không gửi rác xuống ESP32.
  - `msg.payload && ...` để không lỗi khi payload là `undefined`.

### 9.2. Luồng LCD

Giống hệt Timer: `ui-text-input "Văn bản"` + 3 nút mẫu (`Học bài thôi`, `Nghỉ giải lao`, `Trạm học tập`) → function `Validate text`:

```js
const mes = msg.payload && msg.payload.text;
if (typeof mes !== "string" || mes.trim() === "" || mes.trim().length > 16) { ...lỗi... }
msg.payload = { text: mes.trim() };
```

→ `mqtt out study/lcd` + thông báo "Đã gửi văn bản ... tới LCD".

**Kiểm tra hai lớp:** Node-RED kiểm tra theo **số ký tự** (≤ 16, đúng độ rộng LCD), ESP32 kiểm tra theo **số byte** (< 49, đúng kích thước buffer). Lớp ngoài để báo lỗi đẹp cho người dùng, lớp trong để bảo vệ bộ nhớ thiết bị.

> Ghi chú: README/`docs/topics.md` còn nhắc endpoint `POST /api/timer` và `POST /api/lcd`, nhưng trong `flows.json` hiện tại **không có node `http in`** — điều khiển đi qua widget Dashboard. Nếu bị hỏi, trả lời theo code thật: dashboard → function kiểm tra → mqtt out.

---

## 10. Node-RED: xác thực tài khoản — YC9

### 10.1. Tổng quan thiết kế

- **Không dùng Supabase Auth**, mà tự làm: bảng `users` (lưu **hash** mật khẩu) và bảng `sessions` (token đăng nhập).
- Băm mật khẩu bằng **`bcryptjs`** (thư viện đã được nhóm thống nhất), nạp vào function node qua tab *Setup → Modules* (cần `functionExternalModules: true` trong `settings.js`).
- Node-RED gọi **Supabase REST API (PostgREST)** bằng node `http request`, xác thực bằng `SUPABASE_SERVICE_ROLE_KEY` lấy từ **biến môi trường** (`env.get(...)`) — không ghi khóa trong flow.
- Trạng thái đăng nhập phía Node-RED lưu trong **Global Context** `auth_sessions`, khóa theo `clientId` của từng trình duyệt (Dashboard 2.0 với `includeClientData: true` gắn `msg._client` vào mỗi tin).

| Trang | Đường dẫn | Ai vào được |
|---|---|---|
| Đăng ký | `/sign-in` | Công khai |
| Đăng nhập | `/login` | Công khai |
| Tổng quan | `/overview` | Phải đăng nhập |
| Tài khoản | `/account` | Phải đăng nhập (nút Đăng xuất) |

### 10.2. Đăng ký

```text
[ui-form "Tạo tài khoản"] → [Prep sign in] ─out1→ [http request] → [Read respond sign up] ─out1→ [notification]
                                         └out2→ [notification]                            └out2→ [ui-control → trang Đăng nhập]
```

**Function `Prep sign in`:**

1. Chuẩn hóa: `full_name.trim()`, `email.trim().toLowerCase()` → `A@Gmail.com ` và `a@gmail.com` coi là một.
2. Kiểm tra: đủ 4 trường; email đúng regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`; mật khẩu ≥ 8 ký tự; xác nhận khớp.
3. Kiểm tra biến môi trường `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`; thiếu thì `node.warn` (log cho dev) và báo lỗi chung cho người dùng (không lộ chi tiết hệ thống).
4. `const password_hash = await bcrypt.hash(password, 10);`
   - `10` là **cost factor**: bcrypt lặp 2¹⁰ vòng → cố ý chậm, kẻ tấn công dò mật khẩu rất tốn thời gian.
   - bcrypt tự sinh **salt ngẫu nhiên** và nhét vào trong chuỗi hash (`$2a$10$<salt><hash>`) → hai người cùng mật khẩu vẫn có hash khác nhau, chống **rainbow table**.
   - Dùng bản **async** (`await`) để không chặn event loop của Node-RED.
5. Dựng request: `POST {SUPABASE_URL}/rest/v1/users`, header `apikey`, `Authorization: Bearer ...`, `Prefer: return=minimal` (không cần Supabase trả lại dòng vừa thêm).
6. **Ghi đè `msg.payload`** chỉ còn `{full_name, email, password_hash}` → mật khẩu gốc không còn nằm trong msg (không lọt vào debug/log).
7. Hàm `sendError` trả `[null, msg]` và **giữ nguyên `msg`** để không mất `msg._client` — nhờ đó thông báo chỉ hiện ở đúng trình duyệt đã gửi form.

Node `http request` để `method: "use"` và URL trống → lấy `msg.method`, `msg.url`, `msg.headers` do function đặt.

**Function `Read respond sign up`:**

- `2xx` (Supabase trả **201 Created**) → "Tạo tài khoản thành công" + chuyển sang trang **Đăng nhập** (`RED.util.cloneMessage(msg)` để tạo msg thứ hai mà vẫn giữ `_client`).
- `409` + `body.code === "23505"` → "Email đã được dùng". `23505` là mã lỗi PostgreSQL **unique_violation** do cột `email UNIQUE`. → Kiểm tra trùng email **ở database**, không phải SELECT trước rồi INSERT (tránh race condition khi 2 người đăng ký cùng lúc).
- Lỗi khác → log `node.warn`, báo "Có lỗi, thử lại".

### 10.3. Đăng nhập

```text
[ui-form "Đăng nhập"] → [Prep login] → [http GET users] → [Read respond login] → [http POST sessions] → [Login result]
                                                                                   ├→ notification "Xin chào, ..."
                                                                                   └→ ui-control → trang Tổng quan
```

**`Prep login`:**
- Chuẩn hóa email giống lúc đăng ký.
- Cất mật khẩu vào `msg._loginPassword` (thuộc tính riêng, sẽ xóa ngay ở bước sau) và `delete msg.payload` → GET không gửi body, mật khẩu không nằm trong payload.
- `GET /rest/v1/users?email=eq.<email>&select=id,full_name,email,password_hash`
  - `eq.` là cú pháp lọc của PostgREST (`WHERE email = ...`).
  - `encodeURIComponent(email)` để ký tự đặc biệt (`+`, `&`) không phá URL.
  - Chỉ `select` những cột cần.

**`Read respond login`:**
1. Lấy `_loginPassword` ra biến cục bộ rồi `delete` khỏi msg ngay.
2. Kiểm tra `statusCode` 2xx.
3. Lấy `body[0]` (PostgREST luôn trả **mảng**).
4. `await bcrypt.compare(password, user.password_hash)` — bcrypt đọc salt trong hash, băm lại mật khẩu nhập vào rồi so sánh. **Không bao giờ giải mã** được hash (hàm một chiều).
5. **Cùng một thông báo** "Email hoặc mật khẩu không đúng." cho cả 2 trường hợp không có user và sai mật khẩu → kẻ tấn công không dò được email nào đã đăng ký (**chống user enumeration**).
6. Sinh token: `crypto.randomBytes(32).toString("hex")` → 32 byte ngẫu nhiên an toàn mật mã = 64 ký tự hex. (Không dùng `Math.random()` vì đoán được.)
7. Hạn dùng `SESSION_TTL_DAYS = 7` ngày, lưu dạng ISO string.
8. Cất `{id, full_name, token, expires_at}` vào `msg._loginUser`, dựng `POST /rest/v1/sessions` với payload `{token, user_id, expires_at}` → `password_hash` không còn trong msg.

**`Login result`:**
1. Lấy `_loginUser` ra rồi xóa.
2. Lưu session vào DB thất bại → báo lỗi.
3. Bắt buộc có `msg._client.clientId` (phải bật *Include Client Data* trong Dashboard 2.0), nếu không thì không biết trình duyệt nào đăng nhập.
4. Ghi vào Global Context:

```js
const authSessions = global.get("auth_sessions") || {};
authSessions[clientId] = { userId, fullName, token, expiresAt };
global.set("auth_sessions", authSessions);
```

5. Trả 2 msg: thông báo "Xin chào, <tên>" và `{page: "Tổng quan"}` cho `ui-control` để **chuyển trang**.

### 10.4. Auth Guard — chặn trang khi chưa đăng nhập

```text
[ui-event "Xem trang"] → [Auth guard] ─out1→ [ui-control → Đăng nhập]
                                      └out2→ [notification "Vui lòng đăng nhập để tiếp tục."]
```

Node `ui-event` phát tin mỗi khi một trình duyệt mở trang, với `msg.topic = "$pageview"`.

```js
const PUBLIC_PAGES = ["Đăng nhập", "Đăng ký"];
if (msg.topic !== "$pageview") return null;
const pageName = msg.payload?.page?.name;
if (!pageName || PUBLIC_PAGES.includes(pageName)) return null;   // trang công khai: cho qua
const clientId = msg._client && msg._client.clientId;
if (!clientId) return null;
const session = (global.get("auth_sessions") || {})[clientId];
if (session && Date.parse(session.expiresAt) > Date.now()) return null; // còn hạn: cho qua
if (session) { delete authSessions[clientId]; global.set(...); }         // hết hạn: dọn
return [{...msg, payload: {page: "Đăng nhập"}}, {...msg, payload: "Vui lòng đăng nhập..."}];
```

`return null` = không gửi gì → người dùng ở lại trang. Ngược lại đẩy về trang Đăng nhập.

### 10.5. Đăng xuất

```text
[ui-button "Đăng xuất"] → [Prep logout] ─out1→ [http DELETE sessions] → [Logout result] ─→ ui-control (Đăng nhập) + notification "Đã đăng xuất."
                                       └out2→ [ui-control → Đăng nhập]
```

**`Prep logout`:**
- Không có `clientId` → `return null`. Lý do ghi trong comment: nếu gửi tới `ui-control` mà không có `_client`, lệnh chuyển trang sẽ **phát cho mọi trình duyệt** (broadcast) → đăng xuất nhầm người khác.
- Không có session → chỉ chuyển về trang Đăng nhập.
- Có session → lấy token, **xóa khỏi Global Context trước** (kể cả nếu DB lỗi thì phía Node-RED vẫn đã đăng xuất), rồi `DELETE /rest/v1/sessions?token=eq.<token>`.

**`Logout result`:**
- `delete msg.url` ngay vì URL chứa token.
- DB lỗi → chỉ `node.warn`, **vẫn cho đăng xuất** (ưu tiên trải nghiệm + an toàn phía client).

### 10.6. Các node Dashboard dùng

| Node | Công dụng |
|---|---|
| `ui-form` | Form nhiều trường, gửi `msg.payload = {key: value}` khi Submit; `resetOnSubmit` xóa form sau khi gửi |
| `ui-notification` | Hiện toast ở góc phải trên, 3 giây |
| `ui-control` | Điều khiển dashboard; `payload = {page: "Tên trang"}` → chuyển trang |
| `ui-event` | Phát sự kiện `$pageview` khi người dùng mở trang |
| `ui-button`, `ui-number-input`, `ui-text-input` | Widget nhập liệu cho Timer/LCD |

---

## 11. Supabase: bảng `users` và `sessions`

```sql
CREATE TABLE IF NOT EXISTS public.users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sessions (
  token TEXT PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id    ON public.sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON public.sessions (expires_at);

ALTER TABLE public.users    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
```

- `GENERATED ALWAYS AS IDENTITY`: id tự tăng chuẩn SQL (thay cho `SERIAL`).
- `email UNIQUE` → sinh lỗi `23505` khi trùng (dùng ở bước đăng ký).
- Chỉ lưu `password_hash`, **không bao giờ lưu mật khẩu gốc**.
- `token` là khóa chính của `sessions` → tra theo token nhanh, không trùng.
- `ON DELETE CASCADE`: xóa user thì các session của user đó tự bị xóa.
- Index `user_id`, `expires_at` để truy vấn theo người dùng / dọn session hết hạn nhanh.
- **RLS (Row Level Security) bật nhưng không tạo policy** → khóa `anon` (công khai) **không đọc/ghi được gì**. Node-RED dùng `service_role` key nên bỏ qua RLS. Khóa này chỉ nằm phía server (`.env`), không bao giờ gửi xuống trình duyệt hay ESP32.
- `TIMESTAMPTZ`: thời gian có múi giờ, tránh lệch giờ.

---

## 12. Kịch bản demo đầu-cuối

1. Bật hotspot điện thoại (**2.4 GHz**, tắt "tự tắt khi không có thiết bị"). Cho **laptop và ESP32** cùng vào hotspot.
   Chạy `ipconfig`, đặt `MQTT_HOST` = IP laptop, nạp firmware.
2. `docker compose up -d` → `docker ps` thấy `study-station-mosquitto` Up → chạy Node-RED.
   Serial in `[net] MQTT connected`; `docker logs` thấy `study-station-esp32` connected.
3. Mở `http://<IP>:1880/dashboard/overview` khi **chưa đăng nhập** → bị đẩy về trang Đăng nhập + thông báo.
4. **Đăng ký** (thử email sai định dạng, mật khẩu < 8, xác nhận không khớp, email trùng) → thành công → tự sang trang Đăng nhập.
5. **Đăng nhập** sai → "Email hoặc mật khẩu không đúng."; đúng → "Xin chào, ..." và vào Tổng quan. Mở Supabase thấy dòng mới trong `sessions`.
6. Bấm **"Học bài thôi"** → LCD dòng 1 hiện "Học bài thôi" có dấu.
7. Bấm **"5 phút"** (hoặc nhập 1 cho nhanh) → LCD dòng 2 đếm `04:59`, `04:58`, ... → hết giờ còi kêu 3 s.
8. Nhập 0 phút → thông báo lỗi, không có gì gửi xuống ESP32. (Đừng demo 200: widget sẽ gửi 20, xem hạn chế số 8.)
9. Debug MQTT: `docker exec -it study-station-mosquitto mosquitto_sub -t 'study/#' -v`.
10. **Đăng xuất** ở trang Tài khoản → dòng trong `sessions` bị xóa → về trang Đăng nhập.

---

## 13. Câu hỏi vấn đáp hay gặp

**Firmware**

- *Tại sao không dùng `delay()`?* → `delay` chặn toàn bộ `loop`: MQTT không được phục vụ (mất keep-alive, rớt kết nối), LCD đứng, DHT không đọc. Dùng `millis()` + máy trạng thái.
- *`millis()` tràn sau 49 ngày thì sao?* → Dùng `millis() - start >= interval`, phép trừ unsigned tự đúng khi tràn.
- *Active vs passive buzzer?* → Active có mạch dao động sẵn, chỉ cần mức logic; passive cần tạo xung tần số (`tone`/PWM).
- *Active-LOW nghĩa là gì, sao setup phải ghi OFF ngay?* → LOW = kêu. Ghi HIGH ngay để không bíp khi khởi động.
- *Tại sao ESP32 vẫn kiểm tra JSON dù Node-RED đã kiểm tra?* → Broker mở, ai cũng publish được; thiết bị phải tự bảo vệ (defense in depth).
- *Buffer 49 ở đâu ra?* → 16 ký tự × tối đa 3 byte UTF-8 + 1 byte `'\0'`.
- *Tiếng Việt có dấu trên LCD1602 làm thế nào?* → Thư viện `LCDI2C_Multilingual` tạo ký tự tùy biến trong 8 ô CGRAM của HD44780.
- *Tại sao callback chỉ đặt cờ `needRedraw`?* → Callback chạy trong `mqttClient.loop()`; tách xử lý nặng (vẽ I2C) sang `lcdLoop()`, và tránh vẽ trùng.
- *Tại sao phải chép text vào `textBuf`?* → `doc` là biến cục bộ, hết hàm bị hủy → con trỏ treo.
- *Vì sao timer không tự vẽ LCD?* → Tách trách nhiệm: timer lo thời gian + còi, LCD hỏi `timeRemain()`.
- *I2C địa chỉ 0x27 là gì?* → Địa chỉ mặc định của chip PCF8574 trên module; nếu không hiện chữ có thể là 0x3F (dùng I2C scanner để dò).

**Mạng / MQTT**

- *QoS 1 và không retain, vì sao?* → Đảm bảo lệnh tới nơi; không retain để reconnect không chạy lại lệnh cũ.
- *Vì sao `resubscribeAll` sau mỗi lần reconnect?* → Broker quên subscription của phiên cũ.
- *Payload MQTT có `'\0'` không?* → Không, nó là mảng byte; `net.cpp` chép sang buffer và thêm `'\0'` trước khi gọi handler.
- *Mất Wi-Fi thì còi/LCD có đứng không?* → Không, kết nối lại mỗi 5 s bằng `millis()`, không vòng lặp chờ.

**Mosquitto / Docker**

- *Broker là gì, sao không gửi thẳng Node-RED → ESP32?* → Mô hình publish/subscribe: hai bên chỉ cần biết địa chỉ broker và tên topic, không cần biết nhau.
- *Vì sao chạy Mosquitto bằng Docker?* → Không phải cài vào Windows, cả nhóm chạy cùng image và cùng file cấu hình trong repo, xóa container là sạch.
- *`"1883:1883"` nghĩa là gì?* → Port mapping `cổng_laptop:cổng_container`; không có thì thiết bị ngoài không vào được broker.
- *Volume `:ro` để làm gì?* → Gắn `mosquitto.conf` của repo vào container, chỉ đọc.
- *Sao phải có `listener 1883 0.0.0.0` và `allow_anonymous true`?* → Mosquitto 2.x mặc định chỉ nhận kết nối từ chính nó và bắt đăng nhập; hai dòng này mở cho LAN và cho kết nối ẩn danh (chỉ dùng khi phát triển).
- *Sao ESP32 không dùng `localhost`?* → `localhost` trên ESP32 là chính ESP32; phải dùng IP LAN của laptop, cùng mạng, firewall mở 1883.
- *`rc=-2` là gì?* → PubSubClient không mở được kết nối TCP tới broker: sai IP, khác mạng, hoặc firewall chặn.
- *`exceeded timeout` trong log broker?* → Quá 1,5 × keep-alive (15 s) không nhận gói nào từ ESP32 → broker ngắt.
- *Debug thế nào?* → `docker logs`, `mosquitto_sub -t "study/#" -v`, tự gửi lệnh bằng `mosquitto_pub`.

**Node-RED / Supabase / bảo mật**

- *Vì sao băm bằng bcrypt mà không dùng SHA-256?* → bcrypt chậm có chủ đích (cost 10) + salt tự động; SHA-256 quá nhanh, dễ brute-force bằng GPU.
- *Salt là gì?* → Chuỗi ngẫu nhiên trộn vào trước khi băm, nằm trong chuỗi hash; cùng mật khẩu → hash khác nhau.
- *Tại sao báo chung "Email hoặc mật khẩu không đúng"?* → Không lộ email nào đã tồn tại.
- *Token sinh thế nào? Sao không dùng `Math.random`?* → `crypto.randomBytes(32)`; `Math.random` không an toàn mật mã, đoán được.
- *Trùng email được phát hiện ở đâu?* → Ràng buộc `UNIQUE` của Postgres → HTTP 409, mã `23505`.
- *Auth Guard hoạt động ra sao?* → `ui-event` gửi `$pageview`; nếu trang không công khai và `auth_sessions[clientId]` không có / hết hạn → `ui-control` chuyển về Đăng nhập.
- *`msg._client` là gì, vì sao quan trọng?* → Thông tin trình duyệt (clientId) do Dashboard 2.0 gắn vào; dùng để phân biệt người dùng và để `ui-control`/notification chỉ gửi đúng trình duyệt đó.
- *Function có 2 output thì trả về thế nào?* → Mảng `[msgOut1, msgOut2]`, `null` = không gửi cổng đó.
- *Service role key để ở đâu, tại sao bật RLS?* → Trong `.env`, đọc bằng `env.get`; RLS bật không policy để khóa anon key, chỉ server có service role mới truy cập được.
- *Vì sao xóa `msg._loginPassword`, `msg.url` sau khi dùng?* → Không để mật khẩu/token đi tiếp trong flow (lọt vào debug, log).

---

## 14. Những điểm cần biết / hạn chế

Biết trước để tự tin khi bị hỏi "có điểm yếu nào không?":

1. **`auth_sessions` nằm trong Global Context (bộ nhớ)** → khởi động lại Node-RED là mọi người phải đăng nhập lại, dù token vẫn còn trong bảng `sessions`. Bảng `sessions` hiện chủ yếu để ghi nhận/thu hồi; Auth Guard chưa tra DB.
2. **Session hết hạn trong DB không tự xóa** (chỉ xóa khi đăng xuất); có index `expires_at` để sau này viết job dọn.
3. **Auth Guard dựa vào sự kiện `$pageview` phía server** — nội dung trang đã gửi về trình duyệt trước khi bị chuyển hướng; đây là bảo vệ ở mức điều hướng UI.
4. **Mosquitto không có mật khẩu/TLS** (`MQTT_USERNAME` rỗng) → trong mạng LAN ai cũng publish được lệnh; vì vậy ESP32 mới phải kiểm tra lại payload.
5. **Broker chỉ chạy trên laptop**: laptop tắt hoặc đổi IP thì ESP32 mất kết nối; `MQTT_HOST` ghi cứng trong `secrets.h` nên đổi IP phải nạp lại firmware.
6. **LCD chỉ có 8 ô CGRAM** → câu có quá nhiều chữ có dấu khác nhau có thể hiển thị sai.
7. **Node-RED đếm độ dài theo ký tự JS (UTF-16)**, ESP32 đếm theo byte UTF-8 → hai giới hạn khác đơn vị, nhưng 16 ký tự tiếng Việt luôn ≤ 48 byte nên khớp.
8. Ô nhập Thời gian (`ui-number-input`, `min: 0`, `max: 120`) do Vuetify `VNumberInput` vẽ: nó **chỉ ghi nhận giá trị trong min..max**, nên gõ `150` thì phím `0` cuối bị bỏ qua và widget gửi `15` (trông như chia 10). `validate minutes` không bao giờ thấy số > 120. Còn `0` thì lọt qua widget và bị function báo lỗi → giới hạn ở UI và ở logic chưa đồng nhất.
9. README/`docs/topics.md` vẫn ghi `POST /api/timer`, `POST /api/lcd` nhưng flow hiện tại không có node `http in` — tài liệu cũ hơn code.
10. **YC12 (SoftAP) đã bỏ** nhưng code `wifi_portal.*` vẫn được biên dịch và vẫn bật sau 20 s nếu không vào được Wi-Fi.
