# Cam kết vận hành — Thống Nhất CMS (BẢN NHÁP)

> **Bản nháp chờ chủ doanh nghiệp duyệt.** Các con số dưới đây là đề xuất; sửa cho đúng thực tế rồi ký.
> Checklist kiến trúc mục **B5.1** (cam kết mức sẵn sàng và khung giờ bảo trì) — TECH_DEBT TD-36.

## 1. Mức sẵn sàng

| Chỉ tiêu | Đề xuất | Căn cứ |
|---|---|---|
| Giờ làm việc cần hệ thống chạy ổn định | **07:30 – 18:00, thứ Hai – thứ Bảy** | Giờ văn phòng và giờ chạy xe chính [cần xác nhận] |
| Mức sẵn sàng trong giờ làm việc | **≥ 99%** (gián đoạn không quá ~2,5 giờ / tháng) | Hệ thống phụ thuộc Supabase gói Free và Hostinger — công ty **không có cam kết bằng tiền** từ hai nhà cung cấp này |
| Mất dữ liệu tối đa khi sự cố nặng (RPO) | **24 giờ** | Sao lưu mỗi đêm 02:00 (`docs/runbook.md` 11.1) |
| Thời gian khôi phục tối đa (RTO) | **4 giờ** trong giờ làm việc | Runbook 11.4; diễn tập `docs/bien-ban-dien-tap-phuc-hoi.md` |
| Phát hiện web ngừng | Trong **5 phút** | UptimeRobot (runbook 13) — sau khi tạo |

## 2. Khung giờ bảo trì

| Việc | Khi nào làm | Báo trước |
|---|---|---|
| Deploy thay đổi giao diện nhỏ (chữ, màu, sửa lỗi rõ ràng) | Bất kỳ lúc nào (deploy không làm gián đoạn: web là file tĩnh) | Không cần |
| Deploy tính năng mới, thay đổi lớn | **Ngoài 07:30 – 18:00**, hoặc trưa Chủ nhật | Nhắn nhóm nhân viên trước **1 ngày** |
| Chạy file SQL đổi database | **Ngoài 07:30 – 18:00**; chạy "Sao lưu database" bằng tay ngay trước đó (runbook 11.2) | Nhắn nhóm trước **1 ngày**; sau khi chạy, bấm "Kiểm tra database thật" |
| Đổi mật khẩu / khoá dịch vụ (runbook 10) | Ngay khi nghi lộ, bất kể giờ | Báo sau |
| Khôi phục từ bản sao lưu (runbook 11.4) | Khi chủ doanh nghiệp quyết định | Báo ngay cho mọi người **ngừng nhập liệu** |

## 3. Khi có sự cố

1. Người phát hiện báo người phụ trách hệ thống (`docs/ban-giao.md` mục 3).
2. Người phụ trách xử lý theo `docs/runbook.md`; quá **1 giờ** chưa khắc phục được trong giờ làm việc thì báo chủ doanh nghiệp.
3. Ghi lại sự cố: thời điểm, ảnh hưởng, nguyên nhân, cách xử lý, việc cần làm để không lặp lại.

## 4. Duyệt

| | Người phụ trách hệ thống | Chủ doanh nghiệp |
|---|---|---|
| Họ tên | | |
| Ngày | | |
| Chữ ký | | |
