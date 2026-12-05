// Biểu đồ nhiệt độ & độ ẩm 24 giờ + thẻ thống kê (YC5 / ID 8).
// Owner: minh

// Quy đổi danh sách điểm thành chuỗi tọa độ "x,y ..." cho SVG viewBox 0..100 x 0..100
function buildChartPoints(points, key, minVal, maxVal) {
  if (points.length === 1) return "0,50 100,50";
  const range = maxVal - minVal || 1;
  return points
    .map((p, i) => {
      const x = Math.round((i / (points.length - 1)) * 96 + 2);
      const ratio = Math.max(0, Math.min(1, (p[key] - minVal) / range));
      const y = Math.round(92 - ratio * 80); // Y=0 ở trên cùng nên đảo ngược
      return `${x},${y}`;
    })
    .join(" ");
}

export function initHistoryView(ctx) {
  const $ = (id) => document.getElementById(id);

  async function loadHistory() {
    $("hist-status").textContent = "Đang tải dữ liệu...";

    try {
      const res = await fetch(`${ctx.config.API_BASE}/api/history?hours=24`);
      const { summary, points } = await res.json();

      // Điền các thẻ thống kê ở trang Lịch sử và trang Tổng quan
      $("hist-avg-temp").textContent = summary.avgTemp.toFixed(1);
      $("hist-min-max-temp").textContent = `Min: ${summary.minTemp}°C / Max: ${summary.maxTemp}°C`;
      $("hist-avg-hum").textContent = Math.round(summary.avgHum);
      $("hist-sample-count").textContent = summary.count;

      $("ov-avg-temp").textContent = summary.count ? `${summary.avgTemp.toFixed(1)} °C` : "--";
      $("ov-avg-hum").textContent = summary.count ? `${Math.round(summary.avgHum)} %` : "--";
      $("ov-sample-count").textContent = summary.count;

      // Vẽ biểu đồ đường 24h
      if (points.length === 0) {
        $("chart-24h-empty").hidden = false;
        $("chart-24h-temp").setAttribute("points", "");
        $("chart-24h-hum").setAttribute("points", "");
      } else {
        $("chart-24h-empty").hidden = true;
        const minT = Math.floor(summary.minTemp) - 1;
        const maxT = Math.ceil(summary.maxTemp) + 1;
        $("chart-24h-temp").setAttribute("points", buildChartPoints(points, "temp", minT, maxT));
        $("chart-24h-hum").setAttribute("points", buildChartPoints(points, "hum", 20, 100));
      }

      const timeStr = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
      $("hist-status").textContent = `Cập nhật: ${timeStr} (${summary.count} điểm)`;
    } catch {
      $("hist-status").textContent = "Không thể kết nối API lịch sử";
    }
  }

  $("btn-refresh-history").addEventListener("click", loadHistory);
  window.addEventListener("hashchange", () => {
    if (location.hash.includes("lich-su")) loadHistory();
  });

  loadHistory();
}
