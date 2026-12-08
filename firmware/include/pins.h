#pragma once
#include <Arduino.h>

// Proposed pin map for ESP32 DevKit V1.
// It CAN CHANGE - if you move a pin, update this file AND the README pin table
// in the same pull request.

// minh - DHT22 temperature/humidity
constexpr uint8_t PIN_DHT = 4;

// hao - active buzzer module. The module is active-LOW: LOW = sound on.
constexpr uint8_t PIN_BUZZER = 25;
constexpr uint8_t BUZZER_ON = LOW;
constexpr uint8_t BUZZER_OFF = HIGH;

// hao - LCD1602 over I2C
constexpr uint8_t PIN_I2C_SDA = 21;
constexpr uint8_t PIN_I2C_SCL = 22;
