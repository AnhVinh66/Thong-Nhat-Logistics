# ADR-0005: Viết JavaScript thuần, không TypeScript, không Tailwind

- **Trạng thái:** Đang áp dụng
- **Ngày:** áp dụng từ 15/11/2026; ghi lại thành ADR ngày 01/12/2026
- **Người quyết định:** Chủ dự án (AnhVinh66)

## Bối cảnh

Dự án do một người phụ trách, code chủ yếu do AI viết theo yêu cầu bằng tiếng Việt. Ưu tiên: ra tính năng nhanh, ít công cụ phải cấu hình, build đơn giản. Giao diện cần thống nhất giữa các trang CMS.

## Các phương án đã cân nhắc

| Phương án | Được | Mất |
|---|---|---|
| **A. JavaScript thuần + một file CSS chung** (`app/globals.css`, class tiện ích) | Ít cấu hình; build nhanh; dễ đọc với người không chuyên | Không có kiểm tra kiểu dữ liệu lúc viết code → lỗi gõ sai tên chỉ lộ ra khi chạy |
| B. TypeScript | Bắt lỗi sai kiểu, sai tên ngay lúc viết | Thêm cấu hình, thêm thời gian; phải khai báo kiểu cho dữ liệu Supabase |
| C. Tailwind CSS | Viết style nhanh trong từng thẻ | Class dài, khó thống nhất giao diện; trái quy tắc "dùng class có sẵn" của dự án |

## Quyết định

Chọn **A**. Style dùng class trong `app/globals.css` (không viết `style={{…}}` trực tiếp, xem `CLAUDE.md`, mục Giao diện CMS). `app/theme-dark.css` sinh tự động bằng `scripts/gen-dark-css.mjs`.

## Hệ quả

- **Được:** đơn giản, nhanh.
- **Mất / rủi ro và cách bù:**
  - Thiếu kiểm tra kiểu → bù bằng: trạm 3 ESLint bật luật `no-undef` (bắt biến / hàm chưa khai báo); test cho phần tính toán trong `lib/` (trạm 5); kiểm tra dữ liệu nhập theo "Tiêu chuẩn xong" trong `CLAUDE.md`.
  - `globals.css` lớn (~116 KB) → tìm bằng Grep, đọc theo khoảng dòng.
- **Khi nào xem lại:** nếu có thêm người phát triển, hoặc lỗi sai kiểu dữ liệu xảy ra thường xuyên — cân nhắc chuyển dần sang TypeScript (bắt đầu từ `lib/`), viết ADR mới.
