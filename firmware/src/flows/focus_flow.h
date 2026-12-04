#pragma once
#include <Arduino.h>

// Focus button (GPIO27, external interrupt + 50ms debounce) -> red LED (GPIO26)
// and sync state to MQTT study/focus {"status": "busy"|"idle"}.
// Owner: duong

void focusSetup();
void focusLoop();
