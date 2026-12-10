# Báo cáo luồng xử lý của Trần Nguyễn Tuấn Minh (`minh`) — Đồ án Study Station (Pomodoro-Box)

> **Phạm vi báo cáo:** Mô tả luồng đo nhiệt độ/độ ẩm (DHT22), lưu trữ dữ liệu môi trường & phiên học, biểu đồ thống kê lịch sử học tập và gợi ý điều kiện học tập tối ưu thuộc phần đảm nhiệm của `minh`.

---

## 1. Mục tiêu của luồng

Luồng thực hiện việc đọc nhiệt độ và độ ẩm từ cảm biến DHT22 trên ESP32, gửi dữ liệu qua MQTT về Node-RED để hiển thị trực tiếp lên Dashboard và lưu lịch sử vào cơ sở dữ liệu Supabase; đồng thời ghi nhận các phiên học để vẽ biểu đồ thống kê thời lượng học và phân tích đề xuất khung giờ, nhiệt độ, độ ẩm học tập phù hợp nhất.

---

## 2. Sơ đồ luồng dữ liệu

```text
Cảm biến DHT22 (chân GPIO4)
  │  (đọc mỗi 5 giây bằng millis(), lọc lỗi bằng isnan() & kiểm tra ngưỡng)
  ▼
ESP32 - dht_flow.cpp (đóng gói JSON {"temp": ..., "hum": ...})
  │  (đi qua tầng mạng dùng chung net.*)
  ▼
MQTT Broker - Mosquitto (topic: study/dht, QoS 0)
  │
  ▼
Node-RED - Tab "Minh - Backend" (nodered/flows.json)
  ├──► [Nhánh Realtime - mỗi 5s] ──────────► Dashboard 2.0 (Gauge, Biểu đồ Realtime & nhận định)
  ├──► [Nhánh lưu DB - giới hạn 60s/lần] ──► POST lên Supabase (bảng sensor_data)
  ├──► [Nhánh lưu phiên học từ giao diện] ─► POST lên Supabase (bảng study_sessions)
  └──► [Nhánh tải mỗi 60s / sau khi lưu] ◄─► GET từ Supabase (bảng study_sessions)
          ├──► Biểu đồ cột phút học theo ngày + Tổng phút học / Số phiên
          └──► Phân tích tối ưu (Giờ học, Nhiệt độ, Độ ẩm phù hợp)
```

*(Ghi chú ranh giới: Việc kết nối Wi-Fi/MQTT ở ESP
32 đi qua tầng mạng dùng chung `firmware/src/net/net.*`, và việc đăng nhập để vào trang `Tổng quan` trên Dashboard đi qua phần xác thực tài khoản của Hào.)*

---

## 3. Mô tả từng bước trong luồng

### Bước 1: Đọc cảm biến và gửi dữ liệu từ ESP32
- **File liên quan:** `firmware/src/flows/dht_flow.h`, `firmware/src/flows/dht_flow.cpp` (dùng định nghĩa chân ở `firmware/include/pins.h` và tên topic ở `firmware/include/topics.h`).
- **Đầu vào:** Tín hiệu số (digital) từ cảm biến DHT22 nối vào chân `GPIO4` (`PIN_DHT`) của ESP32.
- **Cách xử lý:**
  - Dùng `millis()` để kiểm tra chu kỳ **5 giây** một lần thay cho `delay(5000)`, vì `delay()` sẽ làm dừng toàn bộ hệ thống trong 5 giây và gây tắc nghẽn cho các luồng khác trên ESP32.
  - Dùng `isnan()` và kiểm tra ngưỡng cho phép (`-40..80°C` cho nhiệt độ, `0..100%` cho độ ẩm) để loại bỏ các lần đọc bị lỗi (không phải số) hoặc nằm ngoài dải đo hợp lệ.
  - Ghép nhiệt độ và độ ẩm thành chuỗi **JSON** dạng `{"temp": <nhiệt độ>, "hum": <độ ẩm>}` để các thành phần phía sau dễ dàng bóc tách và lấy dữ liệu.
  - Gửi chuỗi JSON qua tầng mạng dùng chung lên **MQTT Broker** (đóng vai trò trung gian giữa ESP32 và Node-RED) tại topic `study/dht` với mức **QoS 0**. Mức QoS 0 chỉ gửi dữ liệu 1 lần, tuy không đảm bảo chắc chắn dữ liệu sẽ tới đích nhưng cho tốc độ nhanh, phù hợp với dữ liệu nhiệt độ/độ ẩm cập nhật liên tục mỗi 5 giây.
- **Đầu ra:** Bản tin JSON trên topic `study/dht`.

### Bước 2: Nhận dữ liệu trên Node-RED, hiển thị Realtime và lưu lịch sử cảm biến
- **File liên quan:** `nodered/flows.json` (tab `Minh - Backend`), bảng `sensor_data` trong `nodered/supabase_schema.sql`.
- **Đầu vào:** Bản tin JSON từ topic `study/dht`.
- **Cách xử lý:**
  - Node-RED đóng vai trò tiếp nhận, kiểm tra hợp lệ dữ liệu (`-40..80°C`, `0..100%`), sau đó tách thành 2 nhịp xử lý khác nhau:
    - **Nhánh hiển thị Realtime (5 giây/lần):** Đẩy dữ liệu ngay lên Dashboard 2.0 để cập nhật liên tục đồng hồ đo (gauge), biểu đồ đường Realtime và nhận định trạng thái nhiệt độ, độ ẩm.
    - **Nhánh lưu cơ sở dữ liệu (giới hạn 60 giây/lần):** Dù cảm biến gửi mỗi 5 giây để hiển thị realtime, luồng lưu trữ giới hạn lại còn **1 bản ghi mỗi 60 giây** trước khi gửi yêu cầu **`POST`** vào bảng `sensor_data` trên Supabase. Cách này giúp tránh làm quá tải và tiết kiệm số dòng lưu trữ của database.
- **Đầu ra:** Giá trị nhiệt độ, độ ẩm cập nhật tức thời trên Dashboard và các bản ghi gồm nhiệt độ, độ ẩm, thời gian được ghi trong bảng `sensor_data`.

### Khối giao tiếp Supabase dùng chung (`link call` → `Supabase REST`)
- **Đầu vào:** Các nhánh `GET`/`POST` truyền vào `msg.method` (`GET`/`POST`), `msg.path` (tên bảng và điều kiện), `msg.payload` (dữ liệu khi `POST`) và `msg.prefer` (`return=minimal` cho `sensor_data` để lưu nhanh, `return=representation` cho `study_sessions` để kiểm tra dòng vừa lưu).
- **Cách xử lý:**
  1. **`Gan URL & Headers`:** Đọc `SUPABASE_URL` và khóa truy cập từ `.env`, ghép đường dẫn `/rest/v1/` + `msg.path` và gắn khóa vào `msg.headers` để xác thực. Nếu thiếu cấu hình hoặc có sẵn lỗi thì trả lỗi luôn, không gọi `HTTP Supabase`.
  2. **`HTTP Supabase`:** Gửi request HTTPS lên Supabase.
  3. **`Parse & Check Error`:** Xóa `msg.headers` để không lộ API key ra phía sau, dùng `JSON.parse()` chuyển chuỗi dữ liệu trả về sang dạng mảng/object JS để code xử lý được, và kiểm tra tình trạng lỗi.
- **Đầu ra:** `msg.statusCode` và `msg.payload` (dữ liệu đúng định dạng nếu thành công, hoặc `{ error, detail }` nếu lỗi).

### Bước 3: Lưu phiên học và thống kê lịch sử học tập
- **File liên quan:** `nodered/flows.json` (tab `Minh - Backend`), bảng `study_sessions` trong `nodered/supabase_schema.sql`.
- **Đầu vào:** Thông tin phiên học người dùng gửi từ giao diện Dashboard và danh sách phiên học trong `study_sessions`.
- **Cách xử lý:**
  - **Lưu phiên học:** Khi người dùng gửi biểu mẫu lưu phiên học trên trang `Tổng quan`, Node-RED kiểm tra thời lượng (`1..480` phút) và đánh giá (`1..5` sao), rồi gửi yêu cầu **`POST`** thêm bản ghi vào bảng `study_sessions` trên Supabase. Bản ghi lưu: mục tiêu dự kiến (`target_min`), thời lượng học thực tế (`duration_min`), đánh giá buổi học (`rating` từ `1` đến `5`), thời gian diễn ra buổi học, kèm theo nhiệt độ và độ ẩm ghi nhận lúc lưu.
  - **Thống kê & biểu đồ phiên học:** Định kỳ mỗi `60` giây (hoặc ngay sau khi lưu phiên học mới), Node-RED gửi yêu cầu **`GET`** lấy danh sách các phiên học từ bảng `study_sessions` để vừa phục vụ vẽ **biểu đồ cột tổng số phút học theo ngày** (kèm tổng phút học và tổng số phiên), vừa đưa sang bước phân tích tối ưu bên dưới.
- **Đầu ra:** Bản ghi phiên học mới trong `study_sessions`, biểu đồ cột tổng phút học theo ngày và các chỉ số thống kê trên Dashboard.

### Bước 4: Phân tích điều kiện học tập tối ưu
- **File liên quan:** `nodered/flows.json` (tab `Minh - Backend`). *(Hai file `nodered/minh_logic.js` và `nodered/minh_logic.test.js` chỉ dùng để kiểm thử logic trong quá trình phát triển, không đưa vào chạy trực tiếp trong hệ thống Node-RED thực tế).*
- **Đầu vào:** Danh sách các phiên học hợp lệ lấy từ bước **`GET`** bảng `study_sessions` ở trên.
- **Cách xử lý:**
  - **Trường hợp ít dữ liệu (Cold start `< 5` phiên):** Khi số phiên học thực tế còn ít hơn 5 phiên, dữ liệu ít rất dễ gây sai lệch kết quả đầu ra nên hệ thống chưa lấy kết quả phân tích mà hiển thị khuyến nghị mặc định (`24–27°C`, độ ẩm `50–65%`). Khi số dữ liệu thực tế nhiều hơn thì kết quả mới đảm bảo an toàn và phù hợp.
  - **Chấm điểm chất lượng từng phiên học:** Mỗi phiên học được tính điểm theo công thức:
    `q = (duration / target) * 0.5 + (rating / 5) * 0.5`
    (trong đó `rating` thuộc `{1, 2, 3, 4, 5}`, tức 50% dựa trên tỷ lệ hoàn thành thời gian so với mục tiêu và 50% dựa trên mức đánh giá của buổi học).
  - **Gom nhóm (Binning):** Các phiên học có nhiệt độ, độ ẩm hoặc khung giờ nằm trong cùng một khoảng cố định sẽ được xếp vào cùng nhóm:
    - Nhiệt độ chia theo khoảng `2°C` (ví dụ: phiên học `30°C` vào nhóm `30–32°C`).
    - Độ ẩm chia theo khoảng `10%` (ví dụ: `45%` vào nhóm `40–50%`).
    - Thời gian chia theo khung `2 giờ` (ví dụ: `12–13h` vào khung `12:00–14:00`).
  - **Chọn nhóm tối ưu bằng Bayesian Average (`m = 3`):** Hệ thống tính điểm cho từng nhóm và chọn ra nhóm nhiệt độ, độ ẩm, khung giờ có điểm cao nhất theo phương pháp Bayesian Average. Tham số `m = 3` dùng để cân bằng lại điểm giữa các nhóm, tránh trường hợp nhóm có ít dữ liệu hoặc giá trị ngoại lệ (outlier) làm ảnh hưởng sai lệch đến kết quả đầu ra.
- **Đầu ra:** Khung giờ, khoảng nhiệt độ và khoảng độ ẩm phù hợp nhất hiển thị lên Dashboard.

---

## 4. Cách chạy và kiểm tra luồng

1. **Khởi động MQTT Broker:** Chạy `docker compose up -d` để bật Mosquitto (cổng `1883`).
2. **Chuẩn bị cơ sở dữ liệu:** Chạy `nodered/supabase_schema.sql` trên Supabase để tạo các bảng (`sensor_data`, `study_sessions`); có thể chạy thêm `nodered/seed_demo.sql` nếu muốn có dữ liệu mẫu cho biểu đồ phiên học và phần phân tích tối ưu.
3. **Chạy Node-RED & mở Dashboard:** Khởi động `node-red`, import `nodered/flows.json`, truy cập `http://localhost:1880/dashboard` và đăng nhập để vào trang `Tổng quan`.
4. **Nạp firmware cho ESP32:** Vào thư mục `firmware`, nạp code bằng PlatformIO (`pio run -t upload`) và mở `pio device monitor` để theo dõi log đọc cảm biến DHT22.
5. **Kiểm tra hoạt động:**
   - Quan sát Serial Monitor xem ESP32 có đọc được nhiệt độ/độ ẩm (hoặc báo lỗi nếu cảm biến hỏng/ngắt dây).
   - Quan sát trang `Tổng quan` cập nhật gauge & biểu đồ Realtime mỗi 5 giây; kiểm tra dữ liệu lưu vào bảng `sensor_data` mỗi 60 giây trên Supabase.
   - Thử lưu một phiên học trên Dashboard và kiểm tra biểu đồ cột phút học theo ngày, các ô thống kê và phần đề xuất tối ưu tự cập nhật lại.
   - *(Kiểm thử lúc phát triển)* Chạy `node --test nodered/minh_logic.test.js` để kiểm tra các hàm logic JS đối chiếu.

---

## 5. Kết quả và hiển thị trên Dashboard

Trên trang `Tổng quan` của Node-RED Dashboard 2.0, phần giao diện của luồng gồm 2 khung:
- **Nhiệt ẩm · DHT22 (Realtime):** 2 đồng hồ đo (gauge) hiển thị nhiệt độ (°C) và độ ẩm (%), dòng nhận định trạng thái môi trường hiện tại, và biểu đồ đường Realtime (30 mẫu gần nhất).
- **Lịch sử học tập & Phân tích tối ưu:**
  - 2 ô thống kê: `Tổng phút học`, `Số phiên đã lưu`.
  - Biểu đồ cột (`bar chart`): `Tổng phút học theo ngày` lấy từ bảng `study_sessions`.
  - Khu vực hiển thị khung giờ, khoảng nhiệt độ, khoảng độ ẩm phù hợp nhất (hoặc khuyến nghị mặc định khi chưa đủ 5 phiên).
  - Biểu mẫu lưu phiên học (thời lượng và đánh giá `1–5` sao).

---

## [Ghi chú riêng cho người viết — KHÔNG NỘP PHẦN NÀY]

### Bảng đối chiếu khái niệm đã dùng và đã bỏ qua

| Trạng thái | Khái niệm / Chi tiết | Lý do |
|---|---|---|
| **Đã dùng trong báo cáo** | DHT22 & chân digital `GPIO4` (`PIN_DHT`) | Bạn giải thích đúng vai trò đo nhiệt độ, độ ẩm và truyền tín hiệu vào ESP32. |
| **Đã dùng trong báo cáo** | `millis()` chu kỳ 5s thay cho `delay()` | Bạn giải thích đúng việc tránh đứng toàn bộ hệ thống trong 5 giây. |
| **Đã dùng trong báo cáo** | `isnan()` & kiểm tra ngưỡng `-40..80°C`, `0..100%` | Bạn giải thích đúng mục đích lọc dữ liệu lỗi / ngoài dải cho phép. |
| **Đã dùng trong báo cáo** | Đóng gói JSON `{"temp": ..., "hum": ...}` | Bạn giải thích đúng để phía sau dễ bóc tách dữ liệu. |
| **Đã dùng trong báo cáo** | MQTT trung gian, topic `study/dht`, `QoS 0` | Bạn giải thích đúng cơ chế gửi 1 lần ưu tiên tốc độ cho dữ liệu realtime. |
| **Đã dùng trong báo cáo** | Vai trò Node-RED, tách nhịp 5s realtime & 60s lưu DB | Bạn giải thích đúng lý do cập nhật liên tục nhưng giới hạn ghi DB để tránh quá tải. |
| **Đã dùng trong báo cáo** | `POST` / `GET` với bảng `sensor_data`, `study_sessions` | Bạn giải thích đúng mục đích thêm/lấy và dữ liệu chính trong từng bảng. |
| **Đã dùng trong báo cáo** | Biểu đồ cột `study_sessions` theo ngày + 2 ô thống kê | Bạn đã chọn Phương án 2 để tránh trùng biểu đồ Realtime và gộp chung 1 lần `GET study_sessions`. |
| **Đã dùng trong báo cáo** | Cold start `< 5` phiên, công thức `q`, Binning (`2°C`, `10%`, `2h`), vai trò `m = 3` chống outlier | Bạn hiểu rõ bản chất, đưa ví dụ binning chuẩn và nhớ đúng công thức `q`. |
| **Đã dùng trong báo cáo** | `minh_logic.js` / `.test.js` chỉ dùng test khi phát triển | Bạn hiểu đúng ranh giới runtime (`flows.json`) và test phát triển. |
| **Đã dùng trong báo cáo** | Khối `link call` (`Supabase REST`: `msg.method`/`path`/`payload`/`prefer`, xóa `headers`, `JSON.parse`) | Bạn đã giải thích đúng đầu vào, bảo mật key, chuyển dữ liệu và output. |
| **Đã bỏ qua** | Cờ `không retain` (not retained) của MQTT | Bạn nói chưa hiểu nên không đưa vào báo cáo. |
| **Đã bỏ qua** | `global.latestDht` (biến bộ nhớ dùng chung của Node-RED) | Bạn nói chưa rõ nên chỉ mô tả ở mức quan sát được ("kèm theo nhiệt độ và độ ẩm ghi nhận lúc lưu"). |
| **Đã bỏ qua** | Ngõ 2 đi tắt ra `Return` (`link out`) & `try/catch` trong `Parse & Check Error` | Bạn chưa nhớ chính xác đường đi Ngõ 2 và vai trò `try/catch` nên đã lược bỏ. |
| **Đã bỏ qua** | `SUPABASE_SERVICE_ROLE_KEY`, RLS, kiểu dữ liệu SQL chi tiết | Bạn nói chưa rõ nên đã lược bỏ hoàn toàn. |
| **Đã bỏ qua** | Công thức toán học chi tiết của Bayesian Average | Bạn nói không nhớ công thức nên chỉ giữ ý nghĩa cân bằng & chống outlier (`m = 3`). |

### Gợi ý nên xem lại nhanh trước buổi vấn đáp
1. **Công thức Bayesian Average (`m = 3`):** `(tổng điểm q của nhóm + m * điểm trung bình toàn cục) / (số phiên trong nhóm + m)` — xem lại để nếu thầy/cô hỏi "cân bằng cụ thể tính như thế nào" thì trả lời trôi chảy.
2. **Chi tiết nhỏ trong công thức `q`:** Trong code thực tế, tỷ lệ `duration / target` được chặn trần tối đa bằng `1` (`Math.min(1, ...)` để học vượt giờ không bù cho điểm sao thấp).
3. **Cách Node-RED nhớ nhiệt độ/độ ẩm khi lưu phiên học:** `Cache + tach luong UI & DB` lưu cặp mới nhất vào `global.set("latestDht", ...)` và `Prep POST session` đọc `global.get("latestDht")` điền vào `avg_temp`, `avg_hum`.
4. **Điểm lưu ý khi báo cáo với thuyết minh:** Chuyển biểu đồ Cloud (YC5) sang thống kê phút học từ `study_sessions` giữ trọn 1.5 điểm YC5 và tách biệt hoàn toàn với biểu đồ Realtime; nhớ báo lại với Hào nếu cần đồng bộ tên hiển thị trong docs chung (`README.md`, `docs/topics.md`).
