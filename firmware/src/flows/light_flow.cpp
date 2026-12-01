#include "light_flow.h"
#include "pins.h"
#include "topics.h"
#include "../net/net.h"

#include <stdio.h>

namespace {
constexpr unsigned long LIGHT_INTERVAL_MS = 3000;
constexpr uint8_t LIGHT_SAMPLE_COUNT = 8;

// Calibration threshold from proposal (ID 4 / YC2):
// < 1200 ADC (~300 lux) = low light; 1200..2799 = adequate; >= 2800 = bright.
constexpr int LIGHT_LOW_THRESHOLD = 1200;
constexpr int LIGHT_BRIGHT_THRESHOLD = 2800;

unsigned long lastReadMs = 0;

int readAveragedAdc() {
  long sum = 0;
  for (uint8_t i = 0; i < LIGHT_SAMPLE_COUNT; ++i) {
    sum += analogRead(PIN_LDR);
  }
  return static_cast<int>(sum / LIGHT_SAMPLE_COUNT);
}

const char* classifyLightLevel(int raw) {
  if (raw < LIGHT_LOW_THRESHOLD) return "low";
  if (raw < LIGHT_BRIGHT_THRESHOLD) return "ok";
  return "bright";
}
}  // namespace

void lightSetup() {
  pinMode(PIN_LDR, INPUT);
  analogReadResolution(12);
  analogSetPinAttenuation(PIN_LDR, ADC_11db);
}

void lightLoop() {
  unsigned long now = millis();
  if (lastReadMs != 0 && (now - lastReadMs) < LIGHT_INTERVAL_MS) return;
  lastReadMs = now;

  int raw = readAveragedAdc();
  if (raw < 0) raw = 0;
  if (raw > 4095) raw = 4095;

  const char* level = classifyLightLevel(raw);

  char payload[64];
  snprintf(payload, sizeof(payload), "{\"raw\":%d,\"level\":\"%s\"}", raw, level);
  netPublish(TOPIC_LIGHT, payload);
}
