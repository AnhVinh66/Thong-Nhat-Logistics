# Hồ sơ quyết định kiến trúc (ADR)

Mỗi quyết định lớn về kiến trúc ghi một file `NNNN-ten-ngan.md`, đánh số tăng dần, không dùng lại số.

## Quy tắc

- Mỗi file gồm đủ 4 phần: **Bối cảnh → Các phương án đã cân nhắc → Quyết định → Hệ quả** (cả được và mất).
- Ghi **ngày** và **người quyết định**. Quyết định có ảnh hưởng chi phí hoặc pháp lý: chủ doanh nghiệp duyệt.
- **Không sửa nội dung ADR cũ.** Đổi quyết định thì viết ADR mới, và ở ADR cũ chỉ đổi dòng Trạng thái thành `Bị thay thế bởi ADR-NNNN`.
- Khi nào cần ADR: đổi / thêm dịch vụ bên ngoài, đổi cách deploy, đổi cách phân quyền, thêm ngôn ngữ / framework, đổi cách lưu dữ liệu quan trọng.

## Danh sách

| Số | Quyết định | Trạng thái |
|---|---|---|
| [0001](0001-chon-supabase.md) | Dùng Supabase làm database, đăng nhập và lưu ảnh | Đang áp dụng |
| [0002](0002-xuat-tinh.md) | Web xuất tĩnh, không có máy chủ ứng dụng riêng | Đang áp dụng |
| [0003](0003-deploy-ftp-hostinger.md) | Deploy lên Hostinger bằng FTP qua GitHub Actions | Đang áp dụng |
| [0004](0004-rls-la-lop-phan-quyen.md) | Phân quyền đặt trong database (RLS), giao diện chỉ ẩn / hiện | Đang áp dụng |
| [0005](0005-javascript-khong-typescript.md) | Viết JavaScript thuần, không TypeScript, không Tailwind | Đang áp dụng |
| [0006](0006-nhat-ky-bang-trigger.md) | Nhật ký thao tác tự ghi bằng trigger trong database | Đang áp dụng |

## Mẫu

```markdown
# ADR-NNNN: <tên quyết định>

- **Trạng thái:** Đề xuất / Đang áp dụng / Bị thay thế bởi ADR-NNNN
- **Ngày:** dd/mm/yyyy
- **Người quyết định:** …

## Bối cảnh
## Các phương án đã cân nhắc
## Quyết định
## Hệ quả
```
