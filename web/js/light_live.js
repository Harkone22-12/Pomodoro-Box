// Live LDR LM393 light telemetry & low-light warning ("Góc học lúc này" + sidebar).
// Owner: duong (ID 4 / YC2)

const LEVEL_META = {
  low: { label: "Thiếu sáng", cls: "bad" },
  ok: { label: "Đủ sáng", cls: "ok" },
  bright: { label: "Rất sáng", cls: "ok" },
};

export function initLightLive(ctx) {
  const elRaw = document.getElementById("light-raw");
  const elState = document.getElementById("light-state");
  const elMeter = document.getElementById("light-meter");
  const elThresholdText = document.getElementById("light-threshold-text");
  const elAlertBanner = document.getElementById("light-low-alert");
  const elSideLight = document.getElementById("side-light");

  let threshold = ctx.config.THRESHOLDS?.LIGHT_LOW_ADC || 1200;

  function applyLight(reading) {
    if (!reading || typeof reading.raw !== "number") return;
    const raw = Math.max(0, Math.min(4095, Math.round(reading.raw)));
    if (typeof reading.threshold === "number" && reading.threshold >= 400) {
      threshold = reading.threshold;
    }

    const level = reading.level || (raw < threshold ? "low" : raw < 2800 ? "ok" : "bright");
    const isLow = typeof reading.isLow === "boolean" ? reading.isLow : raw < threshold;
    const meta = LEVEL_META[level] || LEVEL_META.ok;

    if (elRaw) elRaw.textContent = String(raw);
    if (elState) {
      elState.textContent = meta.label;
      elState.style.color = isLow ? "var(--accent-dark)" : "";
    }
    if (elSideLight) {
      elSideLight.textContent = meta.label;
      elSideLight.style.color = isLow ? "var(--accent-dark)" : "";
    }
    if (elThresholdText) {
      elThresholdText.textContent = `Ngưỡng thiếu sáng: ${threshold} ADC (~300 lux)`;
    }

    if (elMeter) {
      const bars = elMeter.querySelectorAll("i");
      const litCount = Math.min(bars.length, Math.round((raw / 4095) * bars.length));
      bars.forEach((bar, idx) => {
        bar.classList.toggle("on", idx < litCount);
        bar.style.background = idx < litCount && isLow ? "var(--accent)" : "";
      });
      const pct = Math.max(5, Math.min(95, (threshold / 4095) * 100));
      elMeter.style.setProperty("--light-threshold-pct", `${pct.toFixed(1)}%`);
    }

    if (elAlertBanner) {
      elAlertBanner.hidden = !isLow;
    }

    if (typeof ctx.markPacket === "function") ctx.markPacket();
  }

  // Hydrate cached light reading from Node-RED
  fetch(`${ctx.config.API_BASE}/api/duong/state`)
    .then((res) => (res.ok ? res.json() : null))
    .then((state) => {
      if (state?.alertSettings?.lightLowAdc) {
        threshold = state.alertSettings.lightLowAdc;
      }
      if (state?.light) applyLight(state.light);
    })
    .catch(() => {});

  // Real-time WebSocket subscription
  if (ctx.client && typeof ctx.client.subscribe === "function") {
    ctx.client.subscribe("light", (data) => applyLight(data));
  }

  // Allow settings panel to update threshold live
  window.addEventListener("duong:settings-updated", (ev) => {
    const nextThreshold = ev.detail?.lightLowAdc;
    if (typeof nextThreshold === "number") {
      threshold = nextThreshold;
      if (elThresholdText) {
        elThresholdText.textContent = `Ngưỡng thiếu sáng: ${threshold} ADC (~300 lux)`;
      }
    }
  });
}
