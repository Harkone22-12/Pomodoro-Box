#include "rfid_flow.h"
#include "pins.h"
#include "topics.h"
#include "../net/net.h"

#include <MFRC522.h>
#include <SPI.h>
#include <stdio.h>
#include <string.h>

namespace {
constexpr unsigned long RFID_COOLDOWN_MS = 2000;
constexpr size_t UID_HEX_MAX_LEN = 24;

MFRC522 mfrc522(PIN_RC522_SS, PIN_RC522_RST);

bool sessionActive = false;
char activeUid[UID_HEX_MAX_LEN] = "";
char lastScannedUid[UID_HEX_MAX_LEN] = "";
unsigned long lastScanMs = 0;

void formatUidHex(const MFRC522::Uid& uid, char* out, size_t outSize) {
  size_t pos = 0;
  for (byte i = 0; i < uid.size && (pos + 2) < outSize; ++i) {
    int written = snprintf(out + pos, outSize - pos, "%02X", uid.uidByte[i]);
    if (written <= 0) break;
    pos += static_cast<size_t>(written);
  }
  out[pos] = '\0';
}

void publishRfidAction(const char* uid, const char* action) {
  char payload[96];
  snprintf(payload, sizeof(payload), "{\"uid\":\"%s\",\"action\":\"%s\"}", uid, action);
  netPublish(TOPIC_RFID, payload);
}
}  // namespace

void rfidSetup() {
  SPI.begin(PIN_RC522_SCK, PIN_RC522_MISO, PIN_RC522_MOSI, PIN_RC522_SS);
  mfrc522.PCD_Init();
  Serial.println("[rfid] RC522 initialized over VSPI");
}

void rfidLoop() {
  if (!mfrc522.PICC_IsNewCardPresent() || !mfrc522.PICC_ReadCardSerial()) {
    return;
  }

  char uidHex[UID_HEX_MAX_LEN] = "";
  formatUidHex(mfrc522.uid, uidHex, sizeof(uidHex));

  mfrc522.PICC_HaltA();
  mfrc522.PCD_StopCrypto1();

  if (uidHex[0] == '\0') return;

  unsigned long now = millis();
  if (strcmp(uidHex, lastScannedUid) == 0 && (now - lastScanMs) < RFID_COOLDOWN_MS) {
    return;
  }
  strncpy(lastScannedUid, uidHex, sizeof(lastScannedUid) - 1);
  lastScannedUid[sizeof(lastScannedUid) - 1] = '\0';
  lastScanMs = now;

  if (!sessionActive) {
    sessionActive = true;
    strncpy(activeUid, uidHex, sizeof(activeUid) - 1);
    activeUid[sizeof(activeUid) - 1] = '\0';
    publishRfidAction(activeUid, "start");
  } else if (strcmp(uidHex, activeUid) == 0) {
    publishRfidAction(activeUid, "stop");
    sessionActive = false;
    activeUid[0] = '\0';
  } else {
    // Another card scanned while a session is open: close previous, open new.
    publishRfidAction(activeUid, "stop");
    strncpy(activeUid, uidHex, sizeof(activeUid) - 1);
    activeUid[sizeof(activeUid) - 1] = '\0';
    sessionActive = true;
    publishRfidAction(activeUid, "start");
  }
}
