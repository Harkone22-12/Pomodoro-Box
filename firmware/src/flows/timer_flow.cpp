#include "timer_flow.h"
#include "../net/net.h"
#include "esp32-hal.h"
#include "pins.h"
#include "topics.h"
#include <ArduinoJson.h>
#include <sys/_types.h>

namespace {
enum class State { idle, timing, buzzing };
State state = State::idle;
unsigned long startTime;
unsigned long duration;
constexpr unsigned long MS_PER_MINUTE = 60000UL;
constexpr int MIN_MINUTES = 1;
constexpr int MAX_MINUTES = 120;
constexpr unsigned long BUZZ_MS = 3000UL;
unsigned long buzzStart;
} // namespace

// TODO(hao): PIN_BUZZER as OUTPUT, set BUZZER_OFF, netSubscribe(TOPIC_TIMER,
// timerOnMessage).
void timerSetup() {
  pinMode(PIN_BUZZER, OUTPUT);
  digitalWrite(PIN_BUZZER, BUZZER_OFF);

  netSubscribe(TOPIC_TIMER, timerOnMessage);
}

// TODO(hao): when the countdown ends, sound the buzzer (BUZZER_ON) for a short
// time without delay().
void timerLoop() {
  switch (state) {
  case State::idle:
    break;
  case State::buzzing:
    if (millis() - buzzStart >= BUZZ_MS) {
      digitalWrite(PIN_BUZZER, BUZZER_OFF);
      state = State::idle;
      Serial.printf("[timer] Hết kêu vì đủ %lu giây\n", BUZZ_MS / 1000);
    }
    break;
  case State::timing:
    if (millis() - startTime >= duration) {
      digitalWrite(PIN_BUZZER, BUZZER_ON);
      state = State::buzzing;
      Serial.printf("[timer] Bắt đầu kêu vì đủ %lu phút\n",
                    duration / MS_PER_MINUTE);
      buzzStart = millis();
    }
    break;
  }
}

// TODO(hao): parse {"minutes": number}, validate it, start the countdown.
void timerOnMessage(const char *payload, size_t length) {
  Serial.printf("[timer] nhan %u byte: %s\n", (unsigned)length, payload);
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) {
    Serial.printf("[timer] reject: bad json (%s)\n", err.c_str());
    return;
  }
  if (!doc["minutes"].is<int>()) {
    Serial.printf("[timer] minutes phải là số nguyên\n");
    return;
  }
  int minutes = doc["minutes"];
  if (minutes < MIN_MINUTES || minutes > MAX_MINUTES) {
    Serial.printf("[timer] minutes phải là thuộc khoảng 1 - 120: %d\n",
                  minutes);
    return;
  }
  Serial.printf("[timer] OK minutes=%d\n", minutes);
  duration = minutes * MS_PER_MINUTE;
  startTime = millis();
  state = State::timing;
  digitalWrite(PIN_BUZZER, BUZZER_OFF);
}

unsigned int timeRemain() {
  unsigned long timePassed = millis() - startTime;
  if (state == State::buzzing || state == State::idle || timePassed > duration)
    return 0;
  return (duration - (timePassed)) / 1000;
}
