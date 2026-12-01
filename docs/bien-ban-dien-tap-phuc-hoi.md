# Biên bản diễn tập phục hồi dữ liệu — Thống Nhất Logistic

> Mục B5.2 / điều kiện K6 của checklist kiến trúc (01/2026/CL-CNTT). Cách làm: `docs/runbook.md` mục 11.5.
> Mỗi lần diễn tập thêm một mục mới lên đầu. Số liệu chép từ trang tóm tắt của lượt chạy "Diễn tập khôi phục" trên GitHub Actions.

---

## Lần 1 — [cần điền ngày]

| | |
|---|---|
| Người thực hiện | [cần điền] |
| Người chứng kiến / duyệt | [cần điền — chủ doanh nghiệp] |
| Lượt sao lưu dùng (GitHub Actions) | [mã lượt chạy "Sao lưu database"] — file `tn-db-[...]` |
| Thời điểm sao lưu | [chép từ info.txt] |
| Phiên bản Postgres (Supabase) | [chép từ info.txt] |
| Lượt diễn tập (GitHub Actions) | [mã lượt chạy "Diễn tập khôi phục"] |
| Nơi khôi phục | Database Postgres 17 trống, chạy tạm trên máy GitHub (không đụng Supabase thật) |
| Thời gian khôi phục | [… giây] |
| Số lỗi pg_restore | [… — ghi rõ nếu khác 0] |
| Kết quả đối chiếu số dòng | [ĐẠT / KHÔNG ĐẠT: … / … bảng khớp] |
| Mục tiêu | Mất tối đa 24 giờ dữ liệu (RPO ≤ 24h — sao lưu mỗi đêm); khôi phục thật ≤ 4 giờ (RTO ≤ 4h — runbook 11.4) |
| Đạt mục tiêu? | [Có / Không — lý do] |

**Bảng đối chiếu số dòng** (dán bảng từ trang tóm tắt):

| Bảng | Lúc sao lưu | Sau khôi phục | Kết quả |
|---|---:|---:|---|
| … | … | … | … |

**Ghi chú / việc cần sửa sau diễn tập:** [cần điền]

**Ký xác nhận:**

| | Người thực hiện | Chủ doanh nghiệp |
|---|---|---|
| Họ tên | | |
| Ngày | | |
| Chữ ký | | |
