// 24h temperature & humidity chart + summary KPIs ("Lịch sử") — YC5 / ID 8.
// Owner: minh

function buildChartPoints(points, key, minVal, maxVal) {
  if (!points || points.length === 0) return "";
  if (points.length === 1) return "0,50 100,50";
  const range = (maxVal - minVal) || 1;
  return points
    .map((p, idx) => {
      const x = Math.round((idx / (points.length - 1)) * 96 + 2);
      const val = p[key];
      const clamped = Math.max(minVal, Math.min(maxVal, val));
      const norm = (clamped - minVal) / range;
      // Invert Y: 0 is top (maxVal), 100 is bottom (minVal)
      const y = Math.round(92 - norm * 80);
      return `${x},${y}`;
    })
    .join(" ");
}

export function initHistoryView(ctx) {
  const elAvgTemp = document.getElementById("hist-avg-temp");
  const elMinMaxTemp = document.getElementById("hist-min-max-temp");
  const elAvgHum = document.getElementById("hist-avg-hum");
  const elSampleCount = document.getElementById("hist-sample-count");
  const elStatus = document.getElementById("hist-status");
  const elBtnRefresh = document.getElementById("btn-refresh-history");

  const elOvAvgTemp = document.getElementById("ov-avg-temp");
  const elOvAvgHum = document.getElementById("ov-avg-hum");
  const elOvCount = document.getElementById("ov-sample-count");

  const elChartTemp = document.getElementById("chart-24h-temp");
  const elChartHum = document.getElementById("chart-24h-hum");
  const elChartEmpty = document.getElementById("chart-24h-empty");

  let loading = false;

  async function loadHistory() {
    if (loading) return;
    loading = true;
    if (elStatus) elStatus.textContent = "Đang tải dữ liệu...";

    try {
      const res = await fetch(`${ctx.config.API_BASE}/api/history?hours=24`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const summary = data.summary || { avgTemp: 0, minTemp: 0, maxTemp: 0, avgHum: 0, count: 0 };
      const points = Array.isArray(data.points) ? data.points : [];

      if (elAvgTemp) elAvgTemp.textContent = summary.avgTemp.toFixed(1);
      if (elMinMaxTemp) elMinMaxTemp.textContent = `Min: ${summary.minTemp}°C / Max: ${summary.maxTemp}°C`;
      if (elAvgHum) elAvgHum.textContent = Math.round(summary.avgHum);
      if (elSampleCount) elSampleCount.textContent = summary.count;

      if (elOvAvgTemp) elOvAvgTemp.textContent = summary.count ? `${summary.avgTemp.toFixed(1)} °C` : "--";
      if (elOvAvgHum) elOvAvgHum.textContent = summary.count ? `${Math.round(summary.avgHum)} %` : "--";
      if (elOvCount) elOvCount.textContent = summary.count;

      if (points.length === 0) {
        if (elChartEmpty) elChartEmpty.hidden = false;
        if (elChartTemp) elChartTemp.setAttribute("points", "");
        if (elChartHum) elChartHum.setAttribute("points", "");
      } else {
        if (elChartEmpty) elChartEmpty.hidden = true;
        const minT = Math.floor(summary.minTemp) - 1;
        const maxT = Math.ceil(summary.maxTemp) + 1;
        const minH = 20;
        const maxH = 100;

        if (elChartTemp) elChartTemp.setAttribute("points", buildChartPoints(points, "temp", minT, maxT));
        if (elChartHum) elChartHum.setAttribute("points", buildChartPoints(points, "hum", minH, maxH));
      }

      const now = new Date();
      const timeStr = now.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
      if (elStatus) elStatus.textContent = `Cập nhật: ${timeStr} (${summary.count} điểm)`;
    } catch {
      if (elStatus) elStatus.textContent = "Không thể kết nối API lịch sử";
    } finally {
      loading = false;
    }
  }

  if (elBtnRefresh) {
    elBtnRefresh.addEventListener("click", () => loadHistory());
  }

  // Load when switching to History tab
  window.addEventListener("hashchange", () => {
    if (location.hash.includes("lich-su")) {
      loadHistory();
    }
  });

  // Initial load
  loadHistory();
}
