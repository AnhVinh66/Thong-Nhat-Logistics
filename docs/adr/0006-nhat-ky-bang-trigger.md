# ADR-0006: Nhật ký thao tác tự ghi bằng trigger trong database

- **Trạng thái:** Đang áp dụng
- **Ngày:** áp dụng từ 29/11/2026 (`supabase/quan-tri.sql`, mục 2); ghi lại thành ADR ngày 01/12/2026
- **Người quyết định:** Chủ dự án (AnhVinh66)

## Bối cảnh

Admin và Kế toán cần biết ai đã thêm / sửa / xoá số liệu tiền, lúc nào, giá trị cũ là gì — để kiểm soát nội bộ, giải quyết tranh chấp, và khôi phục khi xoá nhầm. Web không có máy chủ riêng (ADR-0002) nên không thể ghi nhật ký ở tầng API.

## Các phương án đã cân nhắc

| Phương án | Được | Mất |
|---|---|---|
| **A. Trigger Postgres** gắn vào từng bảng quan trọng, ghi vào bảng `audit_log` | Ghi mọi thay đổi kể cả khi gọi API trực tiếp; người dùng không tắt được; không ai sửa / xoá được nhật ký qua API | Bảng nhật ký lớn dần; phải nhớ gắn trigger cho bảng mới |
| B. Giao diện tự ghi nhật ký sau mỗi thao tác | Dễ hiểu | Gọi API trực tiếp thì không ghi; người dùng có thể xoá được |
| C. Dùng nhật ký có sẵn của Supabase | Không cần code | Không ghi giá trị cũ / mới theo nghiệp vụ; khó đọc với Admin |

## Quyết định

Chọn **A**:

- Hàm `audit_row()` (`security definer`) ghi: thời điểm, người làm, bảng, khoá dòng, mã dễ đọc (`DH0012`, `PC0034`…), hành động, giá trị cũ, giá trị mới (khi sửa chỉ ghi các cột thay đổi).
- `audit_log` bật RLS: chỉ có policy **đọc** cho Admin; không có policy thêm / sửa / xoá → không ai ghi đè được qua API.
- Danh sách bảng gắn trigger `zz_audit`: trong `quan-tri.sql` (đơn, điểm trả, khách, thu, chi, ngân hàng, xe, phân quyền, lương, khấu hao, lãi vay, cài đặt, khoá sổ, kế hoạch) và `qua-tram.sql` (qua trạm).
- Trạm 4 (`scripts/check-arch.mjs`) chặn deploy nếu một bảng chạm tiền (danh sách `MONEY_TABLES`) thiếu trigger.

## Hệ quả

- **Được:** đạt mục B6.7 (ghi vết không chối bỏ được), B4.3 (thao tác nguy hiểm có ghi vết) của checklist; dữ liệu bị xoá vẫn còn trong nhật ký.
- **Mất / rủi ro:**
  - Bảng `fuel_refills` chưa có trigger (ngoại lệ đã biết, `TECH_DEBT.md`).
  - Chưa có chức năng khôi phục bản ghi đã xoá từ nhật ký (phải làm bằng tay trong SQL Editor) — giai đoạn 1.
  - Nhật ký lưu cả dữ liệu cá nhân trong giá trị cũ / mới → cần đưa vào chính sách thời hạn lưu dữ liệu (`TECH_DEBT.md`).
