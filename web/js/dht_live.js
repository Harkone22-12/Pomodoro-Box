// Hiển thị nhiệt độ, độ ẩm thời gian thực từ DHT22 (YCCB / ID 1).
// Owner: minh

function evaluateTemp(temp, t) {
  if (temp < t.TEMP_COLD) return "Hơi lạnh";
  if (temp <= t.TEMP_WARM) return "Dễ chịu";
  if (temp <= t.TEMP_HOT) return "Hơi ấm";
  return "Nóng";
}

function evaluateHum(hum, t) {
  if (hum < t.HUM_LOW) return "Khô";
  if (hum <= t.HUM_HIGH) return "Bình thường";
  return "Ẩm";
}

function getTip(temp, hum, t) {
  if (temp > t.TEMP_HOT) return "Nhiệt độ phòng khá cao. Hãy bật quạt hoặc máy lạnh để duy trì tập trung.";
  if (temp < t.TEMP_COLD) return "Phòng hơi lạnh. Bạn nên mặc áo ấm nhẹ để tránh cảm cúm khi ngồi học lâu.";
  if (hum > t.HUM_HIGH) return "Độ ẩm cao có thể gây bí bách. Hãy mở cửa thông thoáng phòng.";
  if (hum < t.HUM_LOW) return "Không khí khá khô. Nhớ uống đủ nước để giữ tỉnh táo.";
  return "Nhiệt độ và độ ẩm phòng lý tưởng cho một phiên Pomodoro hiệu quả.";
}

// Chuyển mảng số thành chuỗi tọa độ "x,y ..." để vẽ đường SVG nhỏ (viewBox 0..100 x 0..34)
function buildSparkline(samples, minVal, maxVal) {
  if (samples.length === 1) return "0,17 100,17";
  const range = maxVal - minVal || 1;
  return samples
    .map((val, i) => {
      const x = Math.round((i / (samples.length - 1)) * 100);
      const ratio = Math.max(0, Math.min(1, (val - minVal) / range));
      const y = Math.round(30 - ratio * 24);
      return `${x},${y}`;
    })
    .join(" ");
}

export function initDhtLive(ctx) {
  const $ = (id) => document.getElementById(id);
  const tempHistory = [];
  const humHistory = [];

  function applyReading({ temp, hum }) {
    const t = ctx.config.THRESHOLDS;
    $("dht-temp").textContent = temp.toFixed(1);
    $("side-temp").textContent = `${temp.toFixed(1)} °C`;
    $("dht-hum").textContent = Math.round(hum);
    $("side-hum").textContent = `${Math.round(hum)} %`;

    $("dht-temp-state").textContent = evaluateTemp(temp, t);
    $("dht-hum-state").textContent = evaluateHum(hum, t);
    $("dht-tip").textContent = getTip(temp, hum, t);

    // Giữ tối đa 30 mẫu gần nhất để vẽ sparkline
    tempHistory.push(temp);
    humHistory.push(hum);
    if (tempHistory.length > 30) tempHistory.shift();
    if (humHistory.length > 30) humHistory.shift();

    $("dht-spark-temp").setAttribute("points", buildSparkline(tempHistory, 15, 38));
    $("dht-spark-hum").setAttribute("points", buildSparkline(humHistory, 20, 95));

    ctx.markPacket();
  }

  // 1. Lấy ngay mẫu mới nhất qua REST khi vừa mở trang
  fetch(`${ctx.config.API_BASE}/api/dht/latest`)
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && typeof data.temp === "number") applyReading(data);
    })
    .catch(() => {});

  // 2. Nhận dữ liệu cập nhật liên tục qua WebSocket
  ctx.client.subscribe("dht", applyReading);
}
