# ADR-0002: Web xuất tĩnh, không có máy chủ ứng dụng riêng

- **Trạng thái:** Đang áp dụng
- **Ngày:** áp dụng từ 15/11/2026 (`next.config.mjs`: `output: 'export'`); ghi lại thành ADR ngày 01/12/2026
- **Người quyết định:** Chủ dự án (AnhVinh66)

## Bối cảnh

Hosting là Hostinger shared hosting: phục vụ file HTML / CSS / JS, không chạy Node.js lâu dài. Website công khai cần nhanh, SEO tốt. CMS cần dữ liệu động nhưng đã có Supabase (ADR-0001) để đọc / ghi trực tiếp từ trình duyệt.

## Các phương án đã cân nhắc

| Phương án | Được | Mất |
|---|---|---|
| **A. Next.js xuất tĩnh** (`output: 'export'`), CMS là trang `'use client'` gọi Supabase | Chạy trên hosting rẻ nhất; trang công khai tải nhanh; không có máy chủ để bị tấn công / bảo trì | Không có API riêng phía máy chủ; mọi bảo vệ phải nằm ở database; không dùng được tính năng máy chủ của Next.js |
| B. Next.js chạy máy chủ (Vercel / VPS) | Có API route, xử lý phía máy chủ | Thêm chi phí, thêm một hệ thống phải vận hành |
| C. WordPress cho web + phần mềm riêng cho CMS | Web dễ sửa nội dung | Hai hệ thống, hai nơi bảo trì, khó dùng chung giao diện |

## Quyết định

Chọn **A**. Toàn bộ website + CMS + app lái xe là file tĩnh trong thư mục `out/`, upload lên Hostinger (ADR-0003). Việc cần máy chủ (giữ khoá Vietmap) dùng Supabase Edge Function.

## Hệ quả

- **Được:** chi phí thấp; ít thành phần; deploy chỉ là upload file.
- **Mất / rủi ro:**
  - Trình duyệt gọi thẳng database bằng khoá công khai → **phân quyền bắt buộc nằm trong database** (ADR-0004). Không được tin bất kỳ kiểm tra nào chỉ có ở giao diện.
  - Quy tắc nghiệp vụ quan trọng phải viết bằng trigger / hàm SQL để không bị vượt qua.
  - Trang có đường dẫn động (`[slug]`) phải sinh trước lúc build (`generateStaticParams`); trang CMS dùng tham số trên URL (`?id=`) thay cho đường dẫn động.
- **Khi nào xem lại:** nếu cần xử lý phía máy chủ thường xuyên (gửi email tự động, tích hợp hoá đơn điện tử, gọi API có khoá bí mật nhiều nơi) — cân nhắc thêm Edge Function hoặc chuyển hosting; viết ADR mới.
