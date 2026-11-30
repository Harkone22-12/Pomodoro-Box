// Shared WebSocket client for Node-RED /ws/telemetry.
// Dispatches incoming messages by `msg.type` ("dht", "light", "rfid", "focus").

export function createTelemetryClient(url) {
  const listeners = new Map();
  const statusListeners = new Set();
  let ws = null;
  let retryMs = 1000;
  let connected = false;

  function setConnected(next) {
    connected = next;
    for (const cb of statusListeners) cb(connected);
  }

  function connect() {
    ws = new WebSocket(url);
    ws.addEventListener("open", () => {
      retryMs = 1000;
      setConnected(true);
    });
    ws.addEventListener("message", (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!msg || !msg.type) return;
      const handlers = listeners.get(msg.type);
      if (!handlers) return;
      for (const fn of handlers) fn(msg.data, msg);
    });
    ws.addEventListener("close", () => {
      setConnected(false);
      setTimeout(connect, retryMs);
      retryMs = Math.min(10000, retryMs * 2);
    });
    ws.addEventListener("error", () => {
      ws.close();
    });
  }

  connect();

  return {
    subscribe(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
      return () => listeners.get(type)?.delete(handler);
    },
    onStatus(handler) {
      statusListeners.add(handler);
      handler(connected);
      return () => statusListeners.delete(handler);
    },
  };
}
