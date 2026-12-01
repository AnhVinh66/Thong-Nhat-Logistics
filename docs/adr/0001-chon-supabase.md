# ADR-0001: Dùng Supabase làm database, đăng nhập và lưu ảnh

- **Trạng thái:** Đang áp dụng
- **Ngày:** áp dụng từ 16/11/2026 (file `supabase/schema.sql` đầu tiên); ghi lại thành ADR ngày 01/12/2026
- **Người quyết định:** Chủ dự án (AnhVinh66)

## Bối cảnh

Website công khai cần thêm khu vực nội bộ (CMS) có đăng nhập, lưu đơn hàng, khách hàng, thu chi, ảnh chứng từ. Không có đội IT; một người phát triển, code chủ yếu do AI viết. Hosting hiện có là Hostinger shared hosting (chỉ lưu file, xem ADR-0002). Ngân sách nhỏ.

## Các phương án đã cân nhắc

| Phương án | Được | Mất |
|---|---|---|
| **A. Supabase** (Postgres + Auth + Storage dạng dịch vụ) | Có sẵn đăng nhập, lưu ảnh, phân quyền theo dòng (RLS); gọi thẳng từ trình duyệt; gói miễn phí / rẻ; Postgres là chuẩn phổ biến, dễ chuyển đi nơi khác | Phụ thuộc một nhà cung cấp; quy tắc nghiệp vụ phải viết bằng SQL; gói miễn phí giới hạn sao lưu |
| B. Tự dựng máy chủ (Node / .NET + database) | Toàn quyền kiểm soát | Phải thuê VPS, tự lo bảo mật, cập nhật, sao lưu, đăng nhập — vượt sức một người |
| C. Firebase | Có Auth, Storage | Database dạng tài liệu (NoSQL), khó làm báo cáo tiền, đối soát, khoá sổ |
| D. Google Sheets / Excel chia sẻ | Không cần code | Không phân quyền theo dòng, không ghi vết, dễ sửa nhầm số liệu |

## Quyết định

Chọn **A. Supabase**: một dự án Supabase cho Thống Nhất (riêng với dự án Tiên Phong), dùng Postgres, Auth (tên đăng nhập ghép thành `<ten>@thongnhat.local`), Storage, và Edge Function khi cần giữ khoá bí mật (ADR-0002, Edge Function `vietmap`).

## Hệ quả

- **Được:** không phải vận hành máy chủ; đăng nhập và lưu ảnh có sẵn; RLS cho phép phân quyền chặt mà không cần máy chủ (ADR-0004).
- **Mất / rủi ro:**
  - Supabase ngừng = CMS ngừng. Giảm rủi ro: Postgres chuẩn, có thể xuất (`pg_dump`) và dựng lại ở nơi khác.
  - Sao lưu phụ thuộc gói Supabase → cần quy trình sao lưu riêng (giai đoạn 1, `TECH_DEBT.md`).
  - Thay đổi database do người dùng tự chạy file SQL trong SQL Editor → dễ lệch giữa file và database thật. Giảm rủi ro: file viết chạy lại an toàn, `schema.sql` tổng hợp; về sau chuyển sang Supabase CLI migrations (`TECH_DEBT.md`).
- **Ràng buộc kèm theo:** không bao giờ dùng khoá `service_role` / `sb_secret_` (trạm 4 kiểm tra).
