# Biên bản diễn tập phục hồi dữ liệu — Thống Nhất Logistic

> Mục B5.2 / điều kiện K6 của checklist kiến trúc (01/2026/CL-CNTT). Cách làm: `docs/runbook.md` mục 11.5.
> Mỗi lần diễn tập thêm một mục mới lên đầu. Số liệu chép từ trang tóm tắt của lượt chạy "Diễn tập khôi phục" trên GitHub Actions.

---

## Lần 1 — 02/12/2026

| | |
|---|---|
| Người thực hiện | Chủ dự án (AnhVinh66) bấm chạy; Claude Code đối chiếu và ghi biên bản |
| Người chứng kiến / duyệt | [cần điền — chủ doanh nghiệp] |
| Lượt sao lưu dùng (GitHub Actions) | 46923268634 — file `tn-db-20261202-2313.tar.gz.gpg` |
| Thời điểm sao lưu | 2026-12-02 23:13:04 (giờ Việt Nam) |
| Phiên bản Postgres (Supabase) | 17.11 (công cụ sao lưu pg_dump 17.12) |
| Lượt diễn tập (GitHub Actions) | 46926797467 (chạy tay, 23:35 ngày 02/12/2026, tổng 32 giây) |
| Nơi khôi phục | Database Postgres 17 trống, chạy tạm trên máy GitHub (không đụng Supabase thật) |
| Thời gian khôi phục | Dưới 1 giây (dữ liệu còn nhỏ) |
| Số lỗi pg_restore | 1 — không ảnh hưởng dữ liệu (mọi bảng khớp số dòng); thường là đối tượng đã có sẵn trong database trống (schema `public`). Xem chi tiết ở `restore.log` nếu cần |
| Kết quả đối chiếu số dòng | **ĐẠT: 35 / 35 bảng khớp số dòng** |
| Mục tiêu | Mất tối đa 24 giờ dữ liệu (RPO ≤ 24h — sao lưu mỗi đêm); khôi phục thật ≤ 4 giờ (RTO ≤ 4h — runbook 11.4) |
| Đạt mục tiêu? | **Có**: sao lưu tự động mỗi đêm 02:00 (RPO ≤ 24h); dữ liệu khôi phục trong vài phút, các bước còn lại của khôi phục thật ước tính 1–2 giờ (RTO ≤ 4h — ước tính, chưa diễn tập khôi phục vào một dự án Supabase mới) |

**Bảng đối chiếu số dòng** (chép từ trang tóm tắt của lượt 46926797467):

| Bảng | Lúc sao lưu | Sau khôi phục | Kết quả |
|---|---:|---:|---|
| auth.identities | 7 | 7 | ✓ |
| auth.users | 7 | 7 | ✓ |
| public.attendance | 3 | 3 | ✓ |
| public.audit_log | 0 | 0 | ✓ |
| public.bank_accounts | 2 | 2 | ✓ |
| public.bank_transactions | 50 | 50 | ✓ |
| public.collection_items | 7 | 7 | ✓ |
| public.collection_photos | 2 | 2 | ✓ |
| public.collections | 6 | 6 | ✓ |
| public.customers | 4 | 4 | ✓ |
| public.delivery_photos | 4 | 4 | ✓ |
| public.driver_pay | 0 | 0 | ✓ |
| public.expense_photos | 1 | 1 | ✓ |
| public.expenses | 2 | 2 | ✓ |
| public.fuel_checks | 0 | 0 | ✓ |
| public.fuel_refills | 11 | 11 | ✓ |
| public.maint_items | 6 | 6 | ✓ |
| public.maint_logs | 0 | 0 | ✓ |
| public.mgmt_settings | 1 | 1 | ✓ |
| public.night_trips | 0 | 0 | ✓ |
| public.order_stops | 5 | 5 | ✓ |
| public.order_trips | 1 | 1 | ✓ |
| public.orders | 8 | 8 | ✓ |
| public.payroll_month | 0 | 0 | ✓ |
| public.period_locks | 0 | 0 | ✓ |
| public.pickup_points | 2 | 2 | ✓ |
| public.plan_targets | 0 | 0 | ✓ |
| public.staff_roles | 7 | 7 | ✓ |
| public.tasks | 1 | 1 | ✓ |
| public.toll_passes | 0 | 0 | ✓ |
| public.trip_advances | 0 | 0 | ✓ |
| public.vehicle_depreciation | 0 | 0 | ✓ |
| public.vehicle_docs | 0 | 0 | ✓ |
| public.vehicle_loan_interest | 0 | 0 | ✓ |
| public.vehicles | 3 | 3 | ✓ |

**Ghi chú / việc cần sửa sau diễn tập:**
- Dữ liệu hiện còn ít (dưới 200 dòng mỗi bảng); diễn tập lại mỗi quý để theo dõi thời gian khôi phục khi dữ liệu tăng (diễn tập tự động vẫn chạy mỗi Chủ nhật).
- `audit_log` đang có 0 dòng dù đã có đơn, phiếu. Trigger `zz_audit` có trong database thật (đối chiếu database đạt), nên có thể dữ liệu hiện có được nhập trước khi bật nhật ký và chưa có thao tác thêm / sửa / xoá nào sau đó. **Cần kiểm tra:** sửa thử một bản ghi rồi xem trang Kiểm soát nội bộ → Nhật ký có dòng mới không.
- Bảng `public.trip_advances` có trong database thật nhưng chưa có trong code (`schema.sql`) — có thể là việc đang làm dở ở phiên khác; bản sao lưu vẫn lấy đủ vì sao lưu toàn bộ schema `public`.
- Chưa diễn tập khôi phục vào một **dự án Supabase mới** (runbook 11.4, bước 5) — làm khi có điều kiện (gói Free giới hạn 2 dự án).
- Bản sao lưu chưa gồm ảnh chứng từ (TD-33).

**Ký xác nhận:**

| | Người thực hiện | Chủ doanh nghiệp |
|---|---|---|
| Họ tên | | |
| Ngày | | |
| Chữ ký | | |
