#include "lcd_flow.h"
#include "../net/net.h"
#include "../net/wifi_portal.h"
#include "pins.h"
#include "timer_flow.h"
#include "topics.h"
#include <ArduinoJson.h>
#include <LCDI2C_Multilingual.h>
#include <Wire.h>
#include <cstdio>
#include <cstring>
#include <climits>

namespace {
constexpr uint8_t LCD_ADDR = 0x27;
constexpr uint8_t LCD_COLS = 16;
constexpr uint8_t LCD_ROWS = 2;
LCDI2C_Vietnamese lcd(LCD_ADDR, LCD_COLS, LCD_ROWS);
constexpr size_t buffer = 49;
char textBuf[buffer];
bool needRedraw = false;
unsigned int secBefore = UINT_MAX;
bool portalShown = false;

// While the SoftAP portal runs, tell the user where to configure Wi-Fi.
void drawPortal() {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Cấu hình WiFi");
  lcd.setCursor(0, 1);
  lcd.print("192.168.4.1");
}
void drawTime(unsigned int secRemain) {
  char countDown[LCD_COLS + 1];
  unsigned int minutes = secRemain / 60;
  unsigned int seconds = secRemain % 60;
  secBefore = secRemain;
  // "MM:SS" (or "MMM:SS" for 100-120 min), then pad the rest of the row with
  // spaces so characters left over from a longer previous value are erased.
  int len = snprintf(countDown, sizeof(countDown), "%02u:%02u", minutes, seconds);
  if (len < 0) len = 0;
  if (len > LCD_COLS) len = LCD_COLS;
  memset(countDown + len, ' ', LCD_COLS - len);
  countDown[LCD_COLS] = '\0';
  lcd.setCursor(0, 1);
  lcd.print(countDown);
}
} // namespace

// TODO(hao): Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL), init the LCD,
// netSubscribe(TOPIC_LCD, lcdOnMessage).
void lcdSetup() {
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Trạm học tập");
  netSubscribe(TOPIC_LCD, lcdOnMessage);
}

// TODO(hao): scroll or refresh the display if needed.
void lcdLoop() {
  if (wifiPortalIsActive()) {
    if (!portalShown) {
      drawPortal();
      portalShown = true;
    }
    return;  // keep the portal screen; timer/text resume after the restart
  }
  if (portalShown) {  // portal closed without restart: restore normal screen
    portalShown = false;
    needRedraw = true;
  }

  unsigned int sec = timeRemain();
  if (needRedraw) {
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print(textBuf);
    drawTime(sec);
    needRedraw = false;
  }
  if (secBefore != sec) {
    drawTime(sec);
  }
}

// TODO(hao): parse {"text": string} and show it on the 16x2 display.
void lcdOnMessage(const char *payload, size_t length) {
  Serial.printf("[lcd] nhan %u byte: %s\n", (unsigned)length, payload);
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) {
    Serial.printf("[lcd] reject: bad json (%s)\n", err.c_str());
    return;
  }
  if (!doc["text"].is<const char *>()) {
    Serial.printf("[lcd] text phải là chuỗi ký tự\n");
    return;
  }
  const char *t = doc["text"];
  if (strlen(t) >= sizeof(textBuf)) {
    Serial.printf("[lcd] text dài hơn buffer\n");
    return;
  }
  if (t[0] == '\0') {
    Serial.printf("[lcd] text phải là chuỗi không rỗng\n");
    return;
  }
  snprintf(textBuf, sizeof(textBuf), "%s", t);
  needRedraw = true;
  Serial.printf("[lcd] OK text=%s\n", textBuf);
}
