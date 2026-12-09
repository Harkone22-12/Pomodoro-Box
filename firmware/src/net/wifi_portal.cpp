// SoftAP Wi-Fi provisioning portal (YC12).
// Owner: hao
#include "wifi_portal.h"

#include <DNSServer.h>
#include <Preferences.h>
#include <WebServer.h>
#include <WiFi.h>

namespace {
constexpr const char* PREFS_NAMESPACE = "wifi";
constexpr const char* KEY_SSID = "ssid";
constexpr const char* KEY_PASS = "pass";

constexpr uint8_t DNS_PORT = 53;
constexpr unsigned long RESTART_DELAY_MS = 2000;  // let the "saved" page reach the phone
constexpr int MAX_LISTED_NETWORKS = 15;

const IPAddress AP_IP(192, 168, 4, 1);
const IPAddress AP_MASK(255, 255, 255, 0);

WebServer server(80);
DNSServer dnsServer;

bool active = false;
unsigned long restartAtMs = 0;  // 0 = no restart scheduled
String networkOptions;          // <option> list from the scan at portal start

const char PAGE_HEAD[] PROGMEM = R"HTML(<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Study Station - Wi-Fi</title>
<style>
body{font-family:system-ui,sans-serif;max-width:360px;margin:24px auto;padding:0 16px;color:#222}
h1{font-size:1.3em}label{display:block;margin-top:12px;font-weight:600}
input,select{width:100%;box-sizing:border-box;padding:10px;margin-top:4px;font-size:1em}
button{margin-top:18px;width:100%;padding:12px;font-size:1em;background:#c0392b;color:#fff;border:0;border-radius:6px}
.note{color:#666;font-size:.9em}
</style></head><body>
)HTML";

const char PAGE_TAIL[] PROGMEM = "</body></html>";

// SSIDs come from the air, so escape them before putting them in HTML.
String htmlEscape(const String& in) {
  String out;
  out.reserve(in.length());
  for (size_t i = 0; i < in.length(); ++i) {
    char c = in[i];
    switch (c) {
      case '&': out += F("&amp;"); break;
      case '<': out += F("&lt;"); break;
      case '>': out += F("&gt;"); break;
      case '"': out += F("&quot;"); break;
      case '\'': out += F("&#39;"); break;
      default: out += c;
    }
  }
  return out;
}

void scanNetworks() {
  networkOptions = "";
  int n = WiFi.scanNetworks();  // blocking ~2-3 s, done once at portal start
  for (int i = 0; i < n && i < MAX_LISTED_NETWORKS; ++i) {
    String ssid = WiFi.SSID(i);
    if (ssid.isEmpty()) continue;  // hidden network
    String safe = htmlEscape(ssid);
    networkOptions += "<option value=\"" + safe + "\">" + safe + " (" +
                      String(WiFi.RSSI(i)) + " dBm)</option>";
  }
  WiFi.scanDelete();
}

void sendPage(int code, const String& body) {
  String html = FPSTR(PAGE_HEAD);
  html += body;
  html += FPSTR(PAGE_TAIL);
  server.send(code, "text/html; charset=utf-8", html);
}

void handleRoot() {
  String body = F("<h1>Cấu hình Wi-Fi</h1>"
                  "<p class=\"note\">Chọn mạng Wi-Fi cho Study Station.</p>"
                  "<form method=\"POST\" action=\"/save\">");
  if (networkOptions.length() > 0) {
    body += F("<label>Mạng tìm thấy</label><select onchange=\"ssid.value=this.value\">"
              "<option value=\"\">-- chọn --</option>");
    body += networkOptions;
    body += F("</select>");
  }
  body += F("<label for=\"ssid\">Tên Wi-Fi (SSID)</label>"
            "<input id=\"ssid\" name=\"ssid\" maxlength=\"32\" required>"
            "<label for=\"pass\">Mật khẩu</label>"
            "<input id=\"pass\" name=\"pass\" type=\"password\" maxlength=\"63\">"
            "<p class=\"note\">Để trống nếu mạng không có mật khẩu.</p>"
            "<button type=\"submit\">Lưu và khởi động lại</button></form>");
  sendPage(200, body);
}

void handleSave() {
  String ssid = server.arg("ssid");
  String pass = server.arg("pass");
  ssid.trim();

  // 802.11 limits: SSID 1-32 bytes, WPA2 password empty (open) or 8-63 chars.
  if (ssid.isEmpty() || ssid.length() > 32 ||
      (pass.length() > 0 && (pass.length() < 8 || pass.length() > 63))) {
    sendPage(400, F("<h1>Thông tin không hợp lệ</h1>"
                    "<p>SSID 1-32 ký tự, mật khẩu trống hoặc 8-63 ký tự.</p>"
                    "<p><a href=\"/\">Quay lại</a></p>"));
    return;
  }

  Preferences prefs;
  prefs.begin(PREFS_NAMESPACE, false);
  prefs.putString(KEY_SSID, ssid);
  prefs.putString(KEY_PASS, pass);
  prefs.end();

  Serial.print("[portal] Saved SSID: ");
  Serial.println(ssid);

  sendPage(200, "<h1>Đã lưu</h1><p>Study Station sẽ khởi động lại và kết nối tới <b>" +
                    htmlEscape(ssid) + "</b>.</p>");
  restartAtMs = millis() + RESTART_DELAY_MS;
  if (restartAtMs == 0) restartAtMs = 1;  // 0 means "not scheduled"
}

// Any unknown URL (phone connectivity checks, typed domains) goes to the form,
// which is what makes the captive portal pop up.
void handleNotFound() {
  server.sendHeader("Location", String("http://") + AP_IP.toString() + "/", true);
  server.send(302, "text/plain", "");
}
}  // namespace

bool wifiPortalLoadCredentials(String& ssid, String& pass) {
  Preferences prefs;
  if (!prefs.begin(PREFS_NAMESPACE, true)) return false;  // namespace not created yet
  ssid = prefs.getString(KEY_SSID, "");
  pass = prefs.getString(KEY_PASS, "");
  prefs.end();
  return !ssid.isEmpty();
}

void wifiPortalClearCredentials() {
  Preferences prefs;
  prefs.begin(PREFS_NAMESPACE, false);
  prefs.clear();
  prefs.end();
}

void wifiPortalStart() {
  if (active) return;

  Serial.println("[portal] Starting SoftAP Wi-Fi portal");

  // AP+STA: the AP serves the portal while the STA radio can still scan.
  WiFi.disconnect(false);
  WiFi.mode(WIFI_AP_STA);
  scanNetworks();

  WiFi.softAPConfig(AP_IP, AP_IP, AP_MASK);
  WiFi.softAP(WIFI_PORTAL_AP_SSID);  // open network, no password

  dnsServer.start(DNS_PORT, "*", AP_IP);

  server.on("/", HTTP_GET, handleRoot);
  server.on("/save", HTTP_POST, handleSave);
  server.onNotFound(handleNotFound);
  server.begin();

  active = true;
  Serial.print("[portal] Join \"");
  Serial.print(WIFI_PORTAL_AP_SSID);
  Serial.print("\" and open http://");
  Serial.println(AP_IP);
}

void wifiPortalLoop() {
  if (!active) return;

  dnsServer.processNextRequest();
  server.handleClient();

  if (restartAtMs != 0 && (long)(millis() - restartAtMs) >= 0) {
    Serial.println("[portal] Restarting to apply new Wi-Fi");
    ESP.restart();
  }
}

bool wifiPortalIsActive() {
  return active;
}
