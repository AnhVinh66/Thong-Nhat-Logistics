# Spec: Lãi lỗ theo xe (`/nhan-vien/lai-lo/`)

> Viết ngược từ code ngày 01/12/2026, chủ dự án chốt 8 câu hỏi cùng ngày (mục 8). Các REQ ✗ / ◐ do câu chốt sinh ra là việc sửa code, theo dõi ở `TECH_DEBT.md` (TD-19, TD-27 → TD-31).
> Cột **Hiện tại**: ✓ đã đúng · ◐ làm một phần · ✗ chưa làm. Mọi REQ ◐ / ✗ đều có ghi chú lý do.
> Mức rủi ro (CLAUDE.md, "Dùng AI để sửa code"): **mức 2 — chạm tiền** (báo cáo dùng để ra quyết định về xe).

**File liên quan:** `app/nhan-vien/lai-lo/page.js` (báo cáo lãi lỗ, tab nhập Khấu hao xe và Lãi ngân hàng), `components/staff/LoanImport.js` (import lịch trả nợ từ Excel), `lib/period.js` (kỳ báo cáo; test ở `tests/period.test.js`), `supabase/lai-lo.sql` (bảng khấu hao, lãi vay, hàm `vehicle_profit`), `supabase/order-fees.sql` (phí cầu đường trên đơn), `supabase/expenses.sql` (phiếu chi), `supabase/quan-tri.sql` (khoá sổ, nhật ký; Bảng điều hành tính theo cùng cách).

**Công thức hiện tại** (`vehicle_profit` + hàm `sum` trong `page.js`):

```
Lãi / lỗ của xe trong tháng = Doanh thu − Tổng chi phí
  Doanh thu   = tổng cước (orders.fee) các đơn có biển số = biển số xe, theo NGÀY VẬN CHUYỂN
  Tổng chi phí = Nhiên liệu + Cầu đường BOT + Bảo dưỡng + Khấu hao + Lãi ngân hàng   (đã chốt thêm: + Bến bãi, + Lương lái xe — chưa làm)
    Nhiên liệu, Bảo dưỡng = phiếu Chi loại tương ứng gắn với xe, theo NGÀY CHI,
                            chỉ phiếu Đã duyệt / Đã thanh toán (tuỳ chọn: tính cả Chờ duyệt)
    Cầu đường BOT         = tổng phí cầu đường ghi trên đơn hàng (orders.toll_fee) của xe, theo ngày vận chuyển
    Khấu hao, Lãi ngân hàng = số nhập tay cho từng xe × tháng
Tỷ suất = Lãi / lỗ ÷ Doanh thu
```

---

## 1. Phân quyền

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-01 | Ai được vào trang | Chỉ Admin và Kế toán. | ✓ |
| REQ-02 | Ai xem / nhập khấu hao, lãi vay | Chỉ Admin và Kế toán (RLS `is_fin()`). Người khác gọi hàm báo cáo thì khấu hao, lãi vay hiện 0. | ✓ |
| REQ-03 | Hàm báo cáo | *(Chốt Q6.)* `vehicle_profit` chỉ Admin, Kế toán gọi được; vai trò khác gọi qua API thì nhận lỗi "không có quyền". Người chưa đăng nhập không gọi được. | ◐ *Hàm chạy với quyền người gọi (`security invoker`) và chưa chặn theo vai trò: Điều phối gọi qua API vẫn thấy doanh thu theo xe. Chưa làm — TD-30.* |

## 2. Báo cáo

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-04 | Chọn kỳ | Tháng / quý / năm…, nút kỳ trước / kỳ sau / kỳ này (giờ Việt Nam). Tối đa 5 năm một lần xem. | ✓ |
| REQ-05 | Tất cả xe | Mỗi xe một dòng: số đơn, doanh thu, nhiên liệu, cầu đường BOT, bảo dưỡng, khấu hao, lãi ngân hàng, tổng chi phí, lãi / lỗ, tỷ suất. Dòng tổng cuối bảng. Số âm hiện dấu `−`. | ✓ |
| REQ-06 | Một xe | Chọn một xe: mỗi tháng trong kỳ một dòng (bỏ các tháng chưa tới). | ✓ |
| REQ-07 | Thẻ tổng | Doanh thu, Tổng chi phí, Lãi / lỗ, Tỷ suất của kỳ (theo xe đang chọn). | ✓ |
| REQ-08 | Phiếu chờ duyệt | Mặc định chỉ tính phiếu Chi Đã duyệt / Đã thanh toán; có ô "Tính cả phiếu chi chờ duyệt"; ghi rõ dưới bảng đang tính theo cách nào. | ✓ |
| REQ-09 | Nhắc thiếu khấu hao | Liệt kê các tháng đã qua mà xe chưa nhập khấu hao ("Chưa nhập"), có nút đi tới tab nhập. | ✓ |
| REQ-10 | Doanh thu đúng — mọi đơn đều gắn xe | *(Chốt Q1.)* Mọi đơn hàng **bắt buộc gắn với một xe của công ty**, xe **chọn từ Danh sách xe**, không nhập tay. *(Chốt Q7.)* Lúc tạo đơn được để trống xe (kinh doanh chưa biết xe nào chạy); database **chặn** đơn chưa có xe khi đã **qua ngày vận chuyển** hoặc khi chuyển sang **Hoàn thành**, và chặn xe không có trong Danh sách xe. Đơn chưa có xe hiện cảnh báo ở Trung tâm cảnh báo và trang Đơn hàng để Điều phối xếp; trang Lãi lỗ có thêm dòng **"Đơn chưa gắn xe"** (số đơn, tổng cước) để không bỏ sót doanh thu. Nhờ vậy doanh thu không bao giờ bị mất khỏi báo cáo. Doanh thu của xe = tổng cước các đơn chạy bằng xe đó trong kỳ; đơn nhiều điểm: cước đơn = tổng cước các điểm trả. | ◐ *Ô xe trên form đã là danh sách chọn (không gõ tay được), nhưng: (1) vẫn cho để **"Chưa chọn"** khi lưu; (2) database không bắt buộc và không ràng buộc với bảng xe — đơn gắn xe bằng **chữ biển số** (`orders.plate`), xe đổi biển số thì đơn cũ mất liên kết; (3) cước đơn nhiều điểm = tổng điểm trả do giao diện tính, database không kiểm tra. Chưa có dòng "Đơn chưa gắn xe" trên Lãi lỗ. Chưa làm — TD-27.* |
| REQ-11 | Chi phí đầy đủ | Tổng chi phí gồm: nhiên liệu, cầu đường BOT, bảo dưỡng, khấu hao, lãi ngân hàng, và *(chốt Q2)* **lương lái xe** chia cho từng xe theo số ngày lái xe đó chạy xe đó trong tháng (nếu chưa chia được thì hiện cột "Lương lái xe (ước tính)" tách riêng), và *(chốt Q8)* **phí bến bãi** nhập trên đơn (`orders.parking_fee`) — cột "Bến bãi" cạnh "Cầu đường BOT". Chi phí chung không gắn xe không chia vào xe (xem ở Bảng điều hành). | ◐ *Chưa tính lương lái xe — TD-28; chưa tính phí bến bãi — TD-31.* |
| REQ-12 | Cầu đường theo số nhập ở đơn hàng | *(Chốt Q3.)* Cầu đường BOT lấy theo **số tiền nhập trên đơn hàng** (`orders.toll_fee`). **Không** lấy giá Vietmap báo (sai thực tế) và không cộng thêm phiếu Chi loại Phí cầu đường (tránh tính hai lần). | ✓ |

## 3. Nhập khấu hao và lãi ngân hàng

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-13 | Bảng nhập theo năm | Mỗi xe một dòng, 12 cột tháng; ô trống = chưa nhập; "Điền nhanh" một số cho cả năm, "Chép T1" sang các tháng; tổng tháng; số tiền ≥ 0. Có thay đổi chưa lưu thì hỏi trước khi rời / đổi năm. | ✓ |
| REQ-14 | Lưu | Lưu các ô đổi; xoá ô thì xoá số của tháng đó. Báo lỗi tiếng Việt ("Chỉ Admin và Kế toán được nhập…"). | ◐ *Lưu nhiều bước, không gộp một lần: lỗi giữa chừng thì một phần đã lưu, một phần chưa (báo "Không lưu được", tải lại thấy đúng số đã lưu).* |
| REQ-15 | Import lịch trả nợ | Chọn xe, chọn file Excel lịch trả nợ của ngân hàng, chọn dòng tiêu đề, cột ngày trả và cột tiền lãi; chỉ lấy **tiền lãi**, không lấy tiền gốc; xem trước rồi ghi vào bảng lãi theo tháng của ngày trả. | ✓ |
| REQ-16 | Khấu hao tự tính | *(Chốt Q4.)* Hồ sơ xe có giá mua, ngày bắt đầu khấu hao, số năm khấu hao; hệ thống tự điền khấu hao đều mỗi tháng; Kế toán vẫn sửa tay được từng tháng (ghi nhật ký). | ✗ *Hiện nhập tay, hệ thống không biết giá xe hay thời gian khấu hao. Chưa làm — TD-29.* |

## 4. Kiểm soát

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-17 | Khoá sổ | Tháng đã khoá: không thêm / sửa / xoá khấu hao, lãi vay của tháng đó; doanh thu và chi phí của tháng đó cũng không đổi vì đơn hàng và phiếu chi đã bị khoá. | ✓ |
| REQ-18 | Nhật ký | Thêm / sửa / xoá khấu hao, lãi vay được ghi `audit_log`. | ✓ |
| REQ-19 | Tên người nhập | "Sửa lần cuối" hiện đúng người: *(chốt Q5)* database tự điền từ tài khoản đang đăng nhập. | ◐ *`updated_by_name` do trình duyệt gửi. Chưa làm — gộp vào TD-19.* |
| REQ-20 | Khớp với Bảng điều hành | Lãi lỗ theo xe và Bảng điều hành (`quan-tri.sql` mục 8) ra **cùng số** cho cùng xe, cùng tháng. | ◐ *Hai nơi viết hai hàm SQL riêng theo cùng cách tính (ghi chú trong code), nhưng không có gì kiểm tra hai số luôn bằng nhau. Sửa công thức một nơi mà quên nơi kia thì lệch.* |
| REQ-21 | Test | Công thức lãi lỗ có test. | ◐ *Phần giao diện (`sumProfit`, `profitPct`, kỳ báo cáo) đã chuyển sang `lib/profit.js` và có test (`tests/profit.test.js`, 01/12/2026). Hàm SQL `vehicle_profit` chưa có test trên database tạm.* |

## 5. Threat model

| Dữ liệu nhạy cảm | Vì sao |
|---|---|
| Lãi / lỗ từng xe, khấu hao, lãi vay | Thông tin tài chính nội bộ, giá trị tài sản, khoản vay ngân hàng |

| Mối đe doạ | Ai | Cái gì chặn | Còn hở |
|---|---|---|---|
| Xem lãi lỗ, khấu hao, lãi vay | Kinh doanh, Điều phối, Lái xe | Trang chỉ cho Admin, Kế toán; RLS `is_fin()` trên 2 bảng nhập; hàm báo cáo `security invoker` | Điều phối gọi `vehicle_profit` qua API vẫn thấy **doanh thu đầy đủ** theo xe (vì xem được mọi đơn), nhiên liệu / bảo dưỡng chỉ của phiếu mình lập, khấu hao / lãi vay = 0. Sẽ chặn theo REQ-03 (TD-30) |
| Sửa khấu hao / lãi vay để đẹp số | Kế toán | Nhật ký; khoá sổ | Tên người sửa có thể ghi giả — sẽ sửa theo TD-19 |
| Làm "mất" doanh thu của một xe bằng cách sửa biển số trên đơn | Điều phối, Admin (người sửa được đơn) | Nhật ký thao tác trên đơn | Đơn có thể để "Chưa chọn" xe hoặc mất liên kết khi xe đổi biển số — sẽ chặn theo REQ-10 (TD-27) |

## 6. Ghi chú

- **Doanh thu và chi phí lấy theo ngày khác nhau**: doanh thu theo ngày vận chuyển của đơn, nhiên liệu / bảo dưỡng theo ngày chi của phiếu. Đổ dầu cuối tháng cho chuyến đầu tháng sau sẽ rơi vào hai tháng khác nhau — chấp nhận được nếu xem theo quý / năm.
- Đơn **chưa gắn xe** hiện không có trong báo cáo theo xe (Bảng điều hành gom vào dòng "chưa gắn xe"); theo chốt Q7, Lãi lỗ sẽ có dòng "Đơn chưa gắn xe" (TD-27).
- Phiếu Chi loại **Tạm ứng** không phải chi phí (đúng).

## 7. Liên quan tới các spec khác

- Phiếu Chi: `docs/spec/chi-tien.md` (trạng thái, loại chi, gắn xe).
- Cước, phí trên đơn: `docs/spec/don-hang.md` (REQ-07 phí phát sinh).

## 8. Câu hỏi đã chốt (01/12/2026)

| # | Câu hỏi | Code lúc viết spec | Chốt |
|---|---|---|---|
| Q1 | Đơn gắn với xe bằng chữ biển số — có cần cảnh báo khi không khớp xe nào? | Ô xe là danh sách chọn nhưng cho để "Chưa chọn"; database không ràng buộc | **Không cần cảnh báo, mà chặn từ gốc**: xe phải **chọn** từ Danh sách xe, không nhập tay; mọi đơn **bắt buộc** gắn với một xe của công ty → REQ-10, TD-27. |
| Q2 | Có tính lương / thưởng lái xe không? | Không | **Có**: chia lương lái xe cho từng xe theo số ngày chạy; khó chia thì hiện cột ước tính riêng → REQ-11, TD-28. |
| Q3 | Cầu đường BOT lấy từ nguồn nào? | Phí nhập trên đơn hàng | **Giữ số tiền nhập ở đơn hàng.** Giá Vietmap báo đang sai, không dùng → REQ-12 (đã đúng). |
| Q4 | Khấu hao có cần hệ thống tự tính không? | Nhập tay | **Có**: thêm giá mua, ngày bắt đầu, số năm khấu hao vào hồ sơ xe; tự điền mỗi tháng, sửa tay được → REQ-16, TD-29. |
| Q5 | Tên người nhập khấu hao / lãi vay có để database tự điền không? | Trình duyệt gửi tên | **Có**, gộp vào TD-19 → REQ-19. |
| Q6 | Điều phối có được xem doanh thu / chi phí theo xe qua API không? | Được | **Không**: chặn hàm `vehicle_profit` cho vai trò không phải Admin / Kế toán → REQ-03, TD-30. |
| Q7 | Đơn bắt buộc có xe từ lúc nào? | — | Tạo đơn được để trống xe; **bắt buộc có xe khi đã qua ngày vận chuyển hoặc trước khi Hoàn thành** (database chặn); đơn chưa có xe được cảnh báo; Lãi lỗ có dòng "Đơn chưa gắn xe" → REQ-10, TD-27. |
| Q8 | Phí bến bãi trên đơn có cộng vào chi phí xe không? | Không cộng | **Có**: cột "Bến bãi" cạnh "Cầu đường BOT" → REQ-11, TD-31. |
