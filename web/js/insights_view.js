// YC11 optimal study condition recommendations ("Điều kiện học tốt nhất").
// Owner: minh

export function initInsightsView(ctx) {
  const elKpiCount = document.getElementById("ins-kpi-count");
  const elSampleBadge = document.getElementById("ins-sample-badge");
  const elHour = document.getElementById("ins-hour");
  const elTemp = document.getElementById("ins-temp");
  const elHum = document.getElementById("ins-hum");
  const elQuality = document.getElementById("ins-quality");
  const elNote = document.getElementById("ins-note");
  const elBtnRefresh = document.getElementById("btn-refresh-insights");

  let loading = false;

  async function loadInsights() {
    if (loading) return;
    loading = true;

    try {
      const res = await fetch(`${ctx.config.API_BASE}/api/insights?tz=${ctx.config.TZ_OFFSET_HOURS}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      const count = typeof data.sampleCount === "number" ? data.sampleCount : 0;
      if (elKpiCount) elKpiCount.textContent = count;
      if (elSampleBadge) {
        elSampleBadge.textContent = `${count} phiên`;
        elSampleBadge.classList.toggle("off", count === 0);
      }

      if (data.coldStart || !data.optimal) {
        if (elHour) elHour.textContent = "--";
        if (elTemp) elTemp.textContent = "--";
        if (elHum) elHum.textContent = "--";
        if (elQuality) elQuality.textContent = "--";
      } else {
        const { bestHour, tempRange, humRange, avgQuality } = data.optimal;
        if (elHour) elHour.textContent = bestHour || "--";
        if (elTemp) elTemp.textContent = Array.isArray(tempRange) ? `${tempRange[0]}–${tempRange[1]} °C` : "--";
        if (elHum) elHum.textContent = Array.isArray(humRange) ? `${humRange[0]}–${humRange[1]} %` : "--";
        if (elQuality) elQuality.textContent = typeof avgQuality === "number" ? `${Math.round(avgQuality * 100)} %` : "--";
      }

      if (elNote && data.recommendation) {
        elNote.textContent = data.recommendation;
      }
    } catch {
      if (elNote) {
        elNote.textContent = "Không thể tải phân tích từ máy chủ. Kiểm tra kết nối Node-RED.";
      }
    } finally {
      loading = false;
    }
  }

  if (elBtnRefresh) {
    elBtnRefresh.addEventListener("click", () => loadInsights());
  }

  window.addEventListener("hashchange", () => {
    if (location.hash.includes("lich-su")) {
      loadInsights();
    }
  });

  loadInsights();
}
