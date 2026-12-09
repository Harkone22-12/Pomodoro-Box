#pragma once
#include <Arduino.h>

// SoftAP Wi-Fi provisioning portal (YC12).
// Owner: hao
//
// When the ESP32 cannot join a Wi-Fi network, it broadcasts its own open
// access point (WIFI_PORTAL_AP_SSID). A phone joins it, opens 192.168.4.1
// (captive portal pops up automatically on most phones), picks a network and
// types the password. Credentials are saved to flash (Preferences) and the
// board restarts to join the new network.
//
// Intended use from the network layer:
//   String ssid, pass;
//   if (!wifiPortalLoadCredentials(ssid, pass)) { ssid = WIFI_SSID; pass = WIFI_PASSWORD; }
//   WiFi.begin(ssid.c_str(), pass.c_str());
//   ... if still not connected after a timeout: wifiPortalStart();
//   ... in the loop: wifiPortalLoop();

constexpr const char* WIFI_PORTAL_AP_SSID = "StudyStation-Setup";

// Reads Wi-Fi credentials saved by the portal. Returns false if none saved.
bool wifiPortalLoadCredentials(String& ssid, String& pass);

// Erases saved credentials (falls back to secrets.h on next boot).
void wifiPortalClearCredentials();

// Starts the SoftAP + DNS + web server. Safe to call more than once.
void wifiPortalStart();

// Serves web/DNS requests. Call every loop(); does nothing when inactive.
void wifiPortalLoop();

bool wifiPortalIsActive();
