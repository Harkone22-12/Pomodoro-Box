# Thiết kế viết lại code Node-RED (Minh - Backend) theo phong cách cơ bản, dễ đọc

- **Ngày:** 2026-12-14
- **Phạm vi:** 12 function node trong tab `Minh - Backend` của `nodered/flows.json`
- **Mức độ thay đổi:** Nhỏ (chỉ refactor hình thức code bên trong function node, không đổi hành vi và sơ đồ node)

## 1. Mục tiêu & Lý do
- Chuyển toàn bộ code JS trong các function node thuộc phần của Minh từ kiểu viết ngắn gọn nhiều short-hand sang kiểu viết tuần tự, cơ bản như người mới học Node-RED.
- Giúp dễ đọc từng dòng, dễ kiểm soát logic và trình bày rõ ràng khi vấn đáp đồ án.

## 2. Phạm vi áp dụng & Giới hạn (Goals / Non-goals)
**Trong phạm vi:**
- Viết lại JS bên trong 12 function node thuộc tab `Minh - Backend`:
  - `fn_validate_dht`, `fn_prep_get_sessions`, `fn_analyze_optimal`, `fn_prep_insert_session`
  - `fn_supa_prep`, `fn_supa_parse`, `fn_ui_dht_live`, `fn_ui_chart_24h`
  - `fn_ui_insights`, `fn_after_insert_session`, `fn_filter_overview`, `fn_save_timer`

**Ngoài phạm vi (Không đụng tới):**
- Giữ nguyên 100% tab `LaHao - Backend` (10 function node của Hào).
- Không thêm, xóa, đổi tên ID hoặc thay đổi dây nối (`wires`) của bất kỳ node nào.
- Không thay đổi logic xử lý, tên biến `global` (`latestDht`, `auth_sessions`, `activeTimer`), đường dẫn query Supabase hay cấu trúc payload gửi ra Dashboard/MQTT.
- Giữ nguyên `nodered/minh_logic.js` và `nodered/minh_logic.test.js` (chỉ phục vụ unit test đối chiếu).

## 3. Các hướng đã cân nhắc (Approaches)
- **Cách 1 (Đã chọn):** Giữ nguyên sơ đồ node, chỉ viết lại JS bên trong 12 function node theo kiểu từng bước cơ bản. Đảm bảo không xáo trộn sơ đồ flow đã hoàn thiện mà code dễ đọc hơn hẳn.
- **Cách 2 (Không chọn):** Thay các node đơn giản (`fn_filter_overview`, `fn_supa_parse`) bằng node kéo-thả `switch`/`json` của Node-RED. Loại vì làm thay đổi cấu trúc sơ đồ node trước ngày vấn đáp.
- **Cách 3 (Không chọn):** Chỉ bỏ vài toán tử viết tắt nhưng giữ `.filter`, `.map`, hàm phụ. Loại vì vẫn khó theo dõi với người mới.

## 4. Quy ước viết code mới (Cách 1)
1. **Biến và tên rõ ràng:** Dùng `let`, đặt tên đầy đủ (`data`, `session`, `group`, `qualityScore`, `result`) thay cho ký tự đơn (`d`, `s`, `g`, `q`, `r`).
2. **Bỏ toàn bộ short-hand JS:**
   - Không dùng toán tử 3 ngôi (`? :`), toán tử `??`, hay biểu thức lồng kiểu `(a || {})[b]`.
   - Luôn tách từng bước kiểm tra bằng `if (...) { ... }` có ngoặc nhọn đầy đủ.
   - Không dùng object shorthand (`{ rating }`) hay spread (`{ ...g, avg }`); viết rõ key-value (`{ rating: rating }`).
   - Không dùng template string phức tạp; ghép chuỗi bằng `+` rõ ràng.
3. **Vòng lặp & xử lý mảng truyền thống:**
   - Thay `.filter()`, `.map()`, `Object.entries()`, `Object.values()`, `.slice().reverse()`, `padStart()` bằng vòng lặp `for (let i = 0; ...)` hoặc `for (let key in ...)` và `if/else` cơ bản.
4. **Không lồng hàm phụ trong `fn_analyze_optimal`:**
   - Viết thẳng từ trên xuống dưới thành các bước đánh số (`// Bước 1`, `// Bước 2`, ...), cộng dồn và tìm giá trị lớn nhất bằng vòng `for` đơn giản.
5. **Tách biến message trước khi `return`:**
   - Khởi tạo rõ `let msgUi = ...; let msgDb = ...;` rồi mới `return [msgUi, msgDb];`.

## 5. Kế hoạch kiểm chứng
- Kiểm tra cú pháp toàn bộ function node bằng Node `vm.Script`.
- Kiểm tra diff của tab `LaHao - Backend` và cấu trúc `wires` của `Minh - Backend` không đổi.
- Chạy script kiểm thử so sánh input/output của cả 12 node trước và sau khi sửa để chắc chắn hành vi giống hệt 100%.
