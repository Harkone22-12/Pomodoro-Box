// Live DHT22 telemetry view ("Góc học lúc này" + sidebar quick stats).
// Owner: minh

function evaluateTemp(temp, thresholds) {
  if (temp < thresholds.TEMP_COLD) return "Hơi lạnh";
  if (temp <= thresholds.TEMP_WARM) return "Dễ chịu";
  if (temp <= thresholds.TEMP_HOT) return "Hơi ấm";
  return "Nóng";
}

function evaluateHum(hum, thresholds) {
  if (hum < thresholds.HUM_LOW) return "Khô";
  if (hum <= thresholds.HUM_HIGH) return "Bình thường";
  return "Ẩm";
}

function getTip(temp, hum, thresholds) {
  if (temp > thresholds.TEMP_HOT) return "Nhiệt độ phòng khá cao. Hãy bật quạt hoặc máy lạnh để duy trì tập trung.";
  if (temp < thresholds.TEMP_COLD) return "Phòng hơi lạnh. Bạn nên mặc áo ấm nhẹ để tránh cảm cúm khi ngồi học lâu.";
  if (hum > thresholds.HUM_HIGH) return "Độ ẩm cao có thể gây bí bách. Hãy mở cửa thông thoáng phòng.";
  if (hum < thresholds.HUM_LOW) return "Không khí khá khô. Nhớ uống đủ nước để giữ tỉnh táo.";
  return "Nhiệt độ và độ ẩm phòng lý tưởng cho một phiên Pomodoro hiệu quả.";
}

function buildSparklinePoints(samples, minVal, maxVal) {
  if (!samples || samples.length === 0) return "";
  if (samples.length === 1) return "0,17 100,17";
  const range = (maxVal - minVal) || 1;
  return samples
    .map((val, idx) => {
      const x = Math.round((idx / (samples.length - 1)) * 100);
      const clamped = Math.max(minVal, Math.min(maxVal, val));
      const norm = (clamped - minVal) / range;
      const y = Math.round(30 - norm * 24);
      return `${x},${y}`;
    })
    .join(" ");
}

export function initDhtLive(ctx) {
  const tempHistory = [];
  const humHistory = [];

  const elDhtTemp = document.getElementById("dht-temp");
  const elSideTemp = document.getElementById("side-temp");
  const elDhtHum = document.getElementById("dht-hum");
  const elSideHum = document.getElementById("side-hum");
  const elTempState = document.getElementById("dht-temp-state");
  const elHumState = document.getElementById("dht-hum-state");
  const elTip = document.getElementById("dht-tip");
  const elSparkTemp = document.getElementById("dht-spark-temp");
  const elSparkHum = document.getElementById("dht-spark-hum");

  function applyReading(reading) {
    if (!reading || typeof reading.temp !== "number" || typeof reading.hum !== "number") return;
    const { temp, hum } = reading;

    if (elDhtTemp) elDhtTemp.textContent = temp.toFixed(1);
    if (elSideTemp) elSideTemp.textContent = `${temp.toFixed(1)} °C`;
    if (elDhtHum) elDhtHum.textContent = Math.round(hum);
    if (elSideHum) elSideHum.textContent = `${Math.round(hum)} %`;

    if (elTempState) elTempState.textContent = evaluateTemp(temp, ctx.config.THRESHOLDS);
    if (elHumState) elHumState.textContent = evaluateHum(hum, ctx.config.THRESHOLDS);
    if (elTip) elTip.textContent = getTip(temp, hum, ctx.config.THRESHOLDS);

    tempHistory.push(temp);
    if (tempHistory.length > 30) tempHistory.shift();
    humHistory.push(hum);
    if (humHistory.length > 30) humHistory.shift();

    if (elSparkTemp) {
      elSparkTemp.setAttribute("points", buildSparklinePoints(tempHistory, 15, 38));
    }
    if (elSparkHum) {
      elSparkHum.setAttribute("points", buildSparklinePoints(humHistory, 20, 95));
    }

    if (typeof ctx.markPacket === "function") ctx.markPacket();
  }

  // 1. Initial REST fetch for latest telemetry
  fetch(`${ctx.config.API_BASE}/api/dht/latest`)
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && typeof data.temp === "number") {
        applyReading(data);
      }
    })
    .catch(() => {
      // Offline or backend not yet ready; WebSocket subscription handles it when online
    });

  // 2. Real-time WebSocket subscription
  if (ctx.client && typeof ctx.client.subscribe === "function") {
    ctx.client.subscribe("dht", (data) => {
      applyReading(data);
    });
  }
}
