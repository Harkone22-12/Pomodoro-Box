// Hiển thị khuyến nghị điều kiện học tập tối ưu từ API /api/insights (YC11 / ID 13).
// Owner: minh

export function initInsightsView(ctx) {
  const $ = (id) => document.getElementById(id);

  async function loadInsights() {
    try {
      const res = await fetch(`${ctx.config.API_BASE}/api/insights?tz=${ctx.config.TZ_OFFSET_HOURS}`);
      const data = await res.json();
      const count = data.sampleCount || 0;

      $("ins-kpi-count").textContent = count;
      $("ins-sample-badge").textContent = `${count} phiên`;
      $("ins-sample-badge").classList.toggle("off", count === 0);

      if (data.coldStart || !data.optimal) {
        $("ins-hour").textContent = "--";
        $("ins-temp").textContent = "--";
        $("ins-hum").textContent = "--";
        $("ins-quality").textContent = "--";
      } else {
        const { bestHour, tempRange, humRange, avgQuality } = data.optimal;
        $("ins-hour").textContent = bestHour;
        $("ins-temp").textContent = `${tempRange[0]}–${tempRange[1]} °C`;
        $("ins-hum").textContent = `${humRange[0]}–${humRange[1]} %`;
        $("ins-quality").textContent = `${Math.round(avgQuality * 100)} %`;
      }

      $("ins-note").textContent = data.recommendation;
    } catch {
      $("ins-note").textContent = "Không thể tải phân tích từ máy chủ. Kiểm tra kết nối Node-RED.";
    }
  }

  $("btn-refresh-insights").addEventListener("click", loadInsights);
  window.addEventListener("hashchange", () => {
    if (location.hash.includes("lich-su")) loadInsights();
  });

  loadInsights();
}
