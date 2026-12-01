# ADR-0004: Phân quyền đặt trong database (RLS), giao diện chỉ ẩn / hiện

- **Trạng thái:** Đang áp dụng
- **Ngày:** RLS từ 16/11/2026 (`schema.sql`); phân quyền 5 vai trò từ 18/11/2026 (`roles.sql`). Ghi lại thành ADR ngày 01/12/2026
- **Người quyết định:** Chủ dự án (AnhVinh66)

## Bối cảnh

Web không có máy chủ riêng (ADR-0002): trình duyệt gọi thẳng Supabase bằng khoá công khai, nằm trong code web nên ai cũng lấy được. Người có tài khoản (hoặc kẻ lấy được phiên đăng nhập) có thể gọi API trực tiếp, bỏ qua giao diện. Công ty cần 5 vai trò với quyền khác nhau (Admin, Kinh doanh, Kế toán, Điều phối, Lái xe), trong đó Kinh doanh chỉ thấy khách mình, Lái xe chỉ thấy chuyến mình.

## Các phương án đã cân nhắc

| Phương án | Được | Mất |
|---|---|---|
| **A. RLS + policy trong Postgres**, hàm `security definer` cho phép tính; giao diện chỉ ẩn nút | Không vượt qua được bằng cách gọi API trực tiếp; một chỗ duy nhất quyết định quyền | Policy viết bằng SQL, khó đọc hơn; phải sửa 2 nơi (giao diện + SQL) khi đổi quyền |
| B. Chỉ kiểm tra ở giao diện | Dễ làm | **Không an toàn**: gọi API trực tiếp là qua (rủi ro R01, R02 của checklist) |
| C. Dựng API riêng để kiểm tra quyền | Logic quyền viết bằng JavaScript | Cần máy chủ — trái ADR-0002 |

## Quyết định

Chọn **A**:

- **Mọi bảng** bật RLS và có ít nhất một policy. Trạm 4 (`scripts/check-arch.mjs`) chặn deploy nếu có bảng thiếu.
- Hàm phân quyền dùng chung trong `supabase/roles.sql`: `my_role()`, `is_staff()`, `is_office()`, `sees_all()`, `is_fin()`, `is_sales()`, `can_edit_order()`, `sales_owns_customer()`, `driver_owns_order()`…
- Ảnh trong Storage cũng có policy theo quyền xem phiếu / đơn tương ứng.
- Giao diện (`components/staff/Role.js`: `canView`, `useRole`) chỉ để ẩn mục / nút không dùng được.
- `roles.sql` luôn chạy **cuối cùng** sau mọi file SQL khác (file khác có thể ghi đè policy).
- Không bao giờ dùng khoá `service_role` (vượt mọi RLS).

## Hệ quả

- **Được:** phân quyền đúng ngay cả khi bị gọi API trực tiếp; đạt mục B6.2, B6.3 của checklist.
- **Mất / rủi ro:**
  - Đổi quyền phải sửa cả `Role.js` và `roles.sql`; quên một nơi → hoặc nút hiện mà bấm báo lỗi, hoặc (nguy hiểm hơn) policy sai. Ghi trong `CLAUDE.md`, mục Phân quyền.
  - Chạy lại một file SQL cũ mà quên chạy lại `roles.sql` → quyền có thể mở rộng ngoài ý muốn (ví dụ `pickup-points.sql` có cảnh báo riêng).
  - **Chưa có test tự động** đăng nhập từng vai trò để thử quyền — cần môi trường staging (giai đoạn 4–5, `TECH_DEBT.md`).
