#include "dht_flow.h"
#include "pins.h"
#include "topics.h"
#include "../net/net.h"
#include <DHT.h>
#include <stdio.h>

// Biến tĩnh nội bộ dùng trong file này
static const unsigned long DHT_INTERVAL_MS = 5000;
static DHT dht(PIN_DHT, DHT22);
static unsigned long lastReadMs = 0;

void dhtSetup() {
  dht.begin();
}

void dhtLoop() {
  // 1. Chờ đủ chu kỳ 5 giây (không dùng delay để không chặn các luồng khác)
  unsigned long now = millis();
  if (now - lastReadMs < DHT_INTERVAL_MS) return;
  lastReadMs = now;

  // 2. Đọc nhiệt độ và độ ẩm từ cảm biến DHT22
  float temp = dht.readTemperature();
  float hum = dht.readHumidity();
  if (isnan(temp) || isnan(hum)) return;

  // 3. Đóng gói JSON và gửi lên MQTT topic study/dht
  char payload[64];
  snprintf(payload, sizeof(payload), "{\"temp\":%.1f,\"hum\":%.1f}", temp, hum);
  netPublish(TOPIC_DHT, payload);
}

