#pragma once

// MQTT topics - must match docs/topics.md.
// Change only through a pull request reviewed by all members.

// ESP32 -> Node-RED
#define TOPIC_DHT   "study/dht"    // minh {"temp": number, "hum": number}

// Node-RED -> ESP32
#define TOPIC_TIMER "study/timer"  // hao {"minutes": number}
#define TOPIC_LCD   "study/lcd"    // hao {"text": string}
