#include "focus_flow.h"
#include "pins.h"
#include "topics.h"
#include "../net/net.h"

namespace {
constexpr unsigned long DEBOUNCE_MS = 50;
constexpr unsigned long TOGGLE_LOCKOUT_MS = 200;

volatile bool buttonIrqFlag = false;

bool debouncing = false;
unsigned long debounceStartMs = 0;
unsigned long lastToggleMs = 0;
bool focusBusy = false;
bool initialSynced = false;

void IRAM_ATTR onButtonIsr() {
  buttonIrqFlag = true;
}

void publishFocusStatus(bool busy) {
  const char* payload = busy ? "{\"status\":\"busy\"}" : "{\"status\":\"idle\"}";
  netPublish(TOPIC_FOCUS, payload);
}
}  // namespace

void focusSetup() {
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);
  digitalWrite(PIN_LED, LOW);

  attachInterrupt(digitalPinToInterrupt(PIN_BUTTON), onButtonIsr, FALLING);
}

void focusLoop() {
  if (!initialSynced && netIsConnected()) {
    publishFocusStatus(focusBusy);
    initialSynced = true;
  }

  unsigned long now = millis();

  if (buttonIrqFlag && !debouncing) {
    buttonIrqFlag = false;
    debouncing = true;
    debounceStartMs = now;
  }

  if (!debouncing || (now - debounceStartMs) < DEBOUNCE_MS) {
    return;
  }

  debouncing = false;
  buttonIrqFlag = false;  // Clear any bounce edges captured during debounce window.

  // Confirm button is stably pressed (active LOW with INPUT_PULLUP).
  if (digitalRead(PIN_BUTTON) != LOW) return;
  if (lastToggleMs != 0 && (now - lastToggleMs) < TOGGLE_LOCKOUT_MS) return;

  lastToggleMs = now;
  focusBusy = !focusBusy;

  // Toggle local red LED immediately even when offline (YC1).
  digitalWrite(PIN_LED, focusBusy ? HIGH : LOW);
  publishFocusStatus(focusBusy);
}
