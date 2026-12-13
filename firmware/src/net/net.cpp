#include "net.h"
#include "WString.h"
#include "net/wifi_portal.h"
#include "secrets.h"

#include <PubSubClient.h>
#include <WiFi.h>
#include <string.h>

namespace {
constexpr unsigned long WIFI_RETRY_MS = 5000;
constexpr unsigned long MQTT_RETRY_MS = 5000;
constexpr size_t MAX_SUBSCRIPTIONS = 10;
constexpr uint16_t MQTT_BUFFER_SIZE = 512;
constexpr unsigned long PORTAL_RETRY_MS = 20000;
String SSID;
String password;
bool anyConnected = false;
unsigned long timeStart;

struct Subscription {
  const char* topic;
  MqttHandler handler;
};

WiFiClient wifiClient;
PubSubClient mqttClient(wifiClient);

Subscription subscriptions[MAX_SUBSCRIPTIONS];
size_t subscriptionCount = 0;

unsigned long lastWifiAttemptMs = 0;
unsigned long lastMqttAttemptMs = 0;
bool wifiWasConnected = false;

void onMqttMessage(char *topic, byte *payload, unsigned int length) {
  if (!topic) return;

  // Copy into a null-terminated buffer so flow handlers can safely parse C
  // strings.
  char msgBuf[MQTT_BUFFER_SIZE];
  size_t copyLen =
      length < (MQTT_BUFFER_SIZE - 1) ? length : (MQTT_BUFFER_SIZE - 1);
  if (payload && copyLen > 0) {
    memcpy(msgBuf, payload, copyLen);
  }
  msgBuf[copyLen] = '\0';

  for (size_t i = 0; i < subscriptionCount; ++i) {
    if (subscriptions[i].topic && subscriptions[i].handler &&
        strcmp(subscriptions[i].topic, topic) == 0) {
      subscriptions[i].handler(msgBuf, copyLen);
    }
  }
}

void resubscribeAll() {
  for (size_t i = 0; i < subscriptionCount; ++i) {
    if (subscriptions[i].topic) {
      mqttClient.subscribe(subscriptions[i].topic, 1);
    }
  }
}

void ensureWifiConnected(unsigned long now) {
  if (wifiPortalIsActive())
    return;
  if (WiFi.status() == WL_CONNECTED) {
    anyConnected = true;
    if (!wifiWasConnected) {
      wifiWasConnected = true;
      Serial.print("[net] WiFi connected, IP: ");
      Serial.println(WiFi.localIP());
    }
    return;
  }

  if (!anyConnected && now - timeStart > PORTAL_RETRY_MS) {
    wifiPortalStart();
    return;
  }
  wifiWasConnected = false;
  if (lastWifiAttemptMs != 0 && (now - lastWifiAttemptMs) < WIFI_RETRY_MS) {
    return;
  }
  lastWifiAttemptMs = now;

  Serial.print("[net] Connecting WiFi SSID: ");
  Serial.println(SSID);
  WiFi.disconnect(false);
  WiFi.begin(SSID, password);
}

void ensureMqttConnected(unsigned long now) {
  if (WiFi.status() != WL_CONNECTED)
    return;
  if (mqttClient.connected())
    return;

  if (lastMqttAttemptMs != 0 && (now - lastMqttAttemptMs) < MQTT_RETRY_MS) {
    return;
  }
  lastMqttAttemptMs = now;

  Serial.print("[net] Connecting MQTT broker ");
  Serial.print(MQTT_HOST);
  Serial.print(":");
  Serial.println(MQTT_PORT);

  bool ok = false;
  if (strlen(MQTT_USERNAME) > 0) {
    ok = mqttClient.connect(MQTT_CLIENT_ID, MQTT_USERNAME, MQTT_PASSWORD);
  } else {
    ok = mqttClient.connect(MQTT_CLIENT_ID);
  }

  if (ok) {
    Serial.println("[net] MQTT connected");
    resubscribeAll();
  } else {
    Serial.print("[net] MQTT connect failed, rc=");
    Serial.println(mqttClient.state());
  }
}
} // namespace

void netSetup() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);

  mqttClient.setServer(MQTT_HOST, MQTT_PORT);
  mqttClient.setBufferSize(MQTT_BUFFER_SIZE);
  mqttClient.setCallback(onMqttMessage);

  timeStart = millis();
  if (!wifiPortalLoadCredentials(SSID, password)) {
    SSID = WIFI_SSID;
    password = WIFI_PASSWORD;
  }
  ensureWifiConnected(millis());
}

void netLoop() {
  unsigned long now = millis();
  ensureWifiConnected(now);
  ensureMqttConnected(now);
  wifiPortalLoop();

  if (mqttClient.connected()) {
    mqttClient.loop();
  }
}

bool netIsConnected() {
  return WiFi.status() == WL_CONNECTED && mqttClient.connected();
}

bool netPublish(const char *topic, const char *payload) {
  if (!topic || !payload || !netIsConnected())
    return false;
  return mqttClient.publish(topic, payload);
}

bool netSubscribe(const char *topic, MqttHandler handler) {
  if (!topic || !handler)
    return false;

  // Avoid duplicate registrations for the same topic/handler pair.
  for (size_t i = 0; i < subscriptionCount; ++i) {
    if (strcmp(subscriptions[i].topic, topic) == 0 &&
        subscriptions[i].handler == handler) {
      if (netIsConnected()) {
        return mqttClient.subscribe(topic, 1);
      }
      return true;
    }
  }

  if (subscriptionCount >= MAX_SUBSCRIPTIONS) {
    Serial.println("[net] Subscription table full");
    return false;
  }

  subscriptions[subscriptionCount++] = {topic, handler};
  if (netIsConnected()) {
    return mqttClient.subscribe(topic, 1);
  }
  return true;
}
