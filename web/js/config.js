// Shared frontend configuration for connecting to Node-RED Backend.
const host = location.hostname || "localhost";

export const CONFIG = {
  API_BASE: `http://${host}:1880`,
  WS_URL: `ws://${host}:1880/ws/telemetry`,
  TZ_OFFSET_HOURS: 7,
  THRESHOLDS: {
    TEMP_COLD: 22,
    TEMP_WARM: 28,
    TEMP_HOT: 30,
    HUM_LOW: 40,
    HUM_HIGH: 75,
    LIGHT_LOW_ADC: 1200,
  },
};
