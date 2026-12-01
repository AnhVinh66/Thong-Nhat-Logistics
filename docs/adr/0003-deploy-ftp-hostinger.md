# ADR-0003: Deploy lên Hostinger bằng FTP qua GitHub Actions

- **Trạng thái:** Đang áp dụng
- **Ngày:** áp dụng từ 15/11/2026; thêm thử lại 3 lần 16/11/2026, 5 lần 29/11/2026; thêm 5 trạm kiểm tra 01/12/2026. Ghi lại thành ADR ngày 01/12/2026
- **Người quyết định:** Chủ dự án (AnhVinh66)

## Bối cảnh

Web xuất tĩnh (ADR-0002) cần được đưa lên Hostinger sau mỗi lần sửa. Hostinger shared hosting chỉ nhận file qua FTP / File Manager; không có tích hợp Git sẵn phù hợp. Máy chủ FTP của Hostinger thỉnh thoảng ngắt kết nối (ECONNRESET), có lúc từ chối liên tục vài phút.

## Các phương án đã cân nhắc

| Phương án | Được | Mất |
|---|---|---|
| **A. GitHub Actions build rồi upload FTP** khi push `main` | Tự động; ai có quyền push là deploy được; có chỗ đặt bước kiểm tra trước khi deploy | Push `main` = lên web thật ngay; FTP chậm, hay đứt; FTP không mã hoá nếu máy chủ không hỗ trợ FTPS |
| B. Upload tay qua File Manager | Không cần cấu hình | Dễ quên file, dễ sai, không có kiểm tra |
| C. Chuyển sang hosting tĩnh có Git (Netlify, Cloudflare Pages, Vercel) | Deploy nhanh, có bản xem trước, quay lui một nút bấm | Đổi nhà cung cấp, đổi DNS; Hostinger đang trả tiền sẵn |

## Quyết định

Chọn **A**. Workflow `.github/workflows/deploy.yml`:

1. 5 trạm kiểm tra (khoá lộ, thư viện, lỗi code, quy tắc an toàn, test) — trạm nào lỗi thì dừng.
2. `next build` với biến môi trường từ GitHub Variables.
3. Upload `out/` bằng `SamKirkland/FTP-Deploy-Action`, thử tối đa 5 lần, nghỉ 1, 2, 3, 5 phút giữa các lần.

Thông tin FTP nằm trong GitHub Secrets (`FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`, `FTP_DIR`).

## Hệ quả

- **Được:** deploy tự động, có kiểm tra; web đang chạy không đổi khi một trạm báo lỗi.
- **Mất / rủi ro:**
  - **Chỉ có một môi trường** (production): mọi thay đổi lên thẳng web thật. Cần staging (giai đoạn 5, `TECH_DEBT.md`).
  - Quay về bản cũ = `git revert` rồi chờ deploy lại (vài phút), không tức thì (xem `runbook.md`).
  - Một lần deploy có thể mất tới ~15 phút nếu FTP lỗi liên tục.
  - Chưa bật bảo vệ nhánh `main` (chủ dự án quyết định 01/12/2026: làm một mình, chưa cần) — ghi trong `TECH_DEBT.md`.
- **Khi nào xem lại:** nếu FTP lỗi thường xuyên hơn, hoặc cần staging / quay lui nhanh — cân nhắc phương án C, viết ADR mới.
