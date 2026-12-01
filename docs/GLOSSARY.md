# Từ điển thuật ngữ — Thống Nhất Logistic

> Phiên bản 1.0 · Ngày 01/12/2026 · Người duyệt: chủ dự án (AnhVinh66)
> Mục đích: mọi người (nhân viên, lập trình viên, đơn vị thuê ngoài, AI) hiểu các từ dưới đây giống nhau.
> Thêm thuật ngữ mới khi thêm tính năng mới. Cột "Trong database" giúp lập trình viên tìm đúng bảng / cột.

## 1. Vai trò người dùng

| Thuật ngữ | Nghĩa | Trong database |
|---|---|---|
| Admin | Toàn quyền: tạo tài khoản, phân quyền, duyệt chi vượt hạn mức, khoá sổ, xem nhật ký thao tác | `staff_roles.role = 'staff'` |
| Nhân viên kinh doanh | Chỉ thấy khách hàng mình phụ trách và đơn / phiếu Thu của các khách đó | `'sales'` |
| Kế toán | Xem tất cả; toàn quyền Chi tiền, Ngân hàng, Danh sách xe | `'accountant'` |
| Điều phối xe | Xem tất cả; thêm / sửa đơn, xếp xe; Chi tiền chỉ phiếu của mình; không xem Ngân hàng | `'dispatcher'` |
| Lái xe | Chỉ dùng app lái xe trên điện thoại, chỉ thấy chuyến của mình | `'driver'` |
| Tài khoản đăng nhập | Đăng nhập bằng tên (ví dụ `trang`), hệ thống tự ghép thành `trang@thongnhat.local`. Không cần email thật | `auth.users`, hàm `login_domain()` |

Chi tiết ai được làm gì: `supabase/roles.sql` (đầu file) và `docs/spec/<muc>.md`.

## 2. Đơn hàng và vận chuyển

| Thuật ngữ | Nghĩa | Trong database |
|---|---|---|
| Đơn hàng (đơn) | Một yêu cầu chở hàng của khách: điểm lấy, điểm trả, hàng, xe, tài xế, ngày, cước. Mỗi đơn là một chuyến của xe | `orders` |
| Mã đơn | `DH` + số thứ tự 4 chữ số, ví dụ `DH0012` | `orders.order_no`, `lib/codes.js` → `orderCode` |
| Đơn nhiều điểm | Đơn có từ 2 điểm trả trở lên, mỗi điểm trả có thể là một khách khác | `orders` + nhiều dòng `order_stops` |
| Điểm trả / đơn con | Một nơi giao hàng trong đơn nhiều điểm, có khách, địa chỉ, hàng, cước, trạng thái riêng | `order_stops` |
| Mã đơn con | Mã đơn + `-` + số thứ tự điểm trả, ví dụ `DH0004-2`. Số do database cấp, cố định, không dùng lại khi xoá | `order_stops.stop_no`, `stopCode` |
| Điểm lấy hàng | Nơi xe nhận hàng; các điểm đã dùng được lưu lại để gợi ý khi tạo đơn mới | `pickup_points` |
| Cước | Tiền vận chuyển khách phải trả cho đơn / điểm trả | `orders.fee`, `order_stops.fee` |
| Phí phát sinh | Phí cầu đường (BOT) và phí bến bãi xe phải trả khi chạy đơn (nếu có). Ghi riêng, **không cộng vào cước** và **không tính vào công nợ khách**. Lãi lỗ theo xe tính phí cầu đường là chi phí. Đơn nhiều điểm: ghi ở từng điểm, đơn lưu tổng | `orders.toll_fee`, `orders.parking_fee`, `order-fees.sql` |
| Trạng thái đơn | **Chưa hoàn thành** / **Hoàn thành**. Đơn / điểm trả chỉ Hoàn thành khi có ảnh biên bản giao nhận | `status in ('incomplete', 'done')` |
| Biên bản giao nhận | Ảnh giấy tờ ký nhận hàng do lái xe chụp, lưu kèm vị trí GPS lúc chụp | bucket `delivery-docs`, `delivery_photos` |
| Kế hoạch chạy xe | Lịch theo tuần: mỗi xe, mỗi ngày chạy những đơn nào, buổi nào (Sáng / Chiều / Tối), thứ tự ra sao | `orders.trip_period`, `plan.sql` |
| Chuyến xe | Số liệu thực tế của một chuyến lấy từ GPS: giờ bắt đầu / kết thúc, km có hàng, km rỗng, thời gian chờ | `order_trips` |
| Định vị xe | Vị trí, trạng thái xe lấy từ Vietmap (công ty cung cấp thiết bị GPS) | Edge Function `vietmap` |

## 3. Tiền: thu, chi, ngân hàng

| Thuật ngữ | Nghĩa | Trong database |
|---|---|---|
| Phiếu Thu / lệnh Thu | Ghi nhận tiền khách trả. Một phiếu có thể trả cho nhiều đơn / điểm trả | `collections` |
| Mã phiếu Thu | `PT` + 4 chữ số, ví dụ `PT0007` | `collectionCode` |
| Dòng Thu | Phần tiền của phiếu Thu gắn với **một đơn hoặc một điểm trả** cụ thể. Đã thu của điểm trả nào chỉ tính từ các dòng gắn đúng điểm đó | `collection_items`, `lib/collectionLines.js` |
| Phương thức | **Tiền mặt** hoặc **Chuyển khoản** | `method in ('cash', 'transfer')` |
| Phiếu Chi | Ghi nhận một khoản chi của công ty | `expenses` |
| Mã phiếu Chi | `PC` + 4 chữ số, ví dụ `PC0034` | `expenseCode` |
| Loại chi | Lương; Bảo dưỡng xe; Nhiên liệu; Phí cầu đường; Quảng cáo; Điện thoại, điện nước; Tạm ứng nhân viên; Khác. Ba loại Bảo dưỡng, Nhiên liệu, Cầu đường bắt buộc chọn xe | `expenses.type`, `expenseTypes` |
| Tạm ứng | Tiền ứng trước cho nhân viên. **Không tính là chi phí** khi tính lãi lỗ | `type = 'advance'` |
| Trạng thái phiếu Chi | **Chờ duyệt** → **Đã duyệt** → **Đã thanh toán** | `status in ('pending', 'approved', 'paid')` |
| Hạn mức duyệt chi | Phiếu Chi từ một số tiền trở lên chỉ Admin được duyệt; không ai (trừ Admin) tự duyệt phiếu mình lập | `mgmt_settings`, `quan-tri.sql` mục 3 |
| Sao kê | File giao dịch ngân hàng tải lên hệ thống (tiền vào, tiền ra) | `bank_transactions` |
| Tài khoản ngân hàng | Tài khoản của công ty, mỗi tài khoản có sao kê riêng | `bank_accounts` |
| Đối soát / khớp | Tự động ghép phiếu Thu với dòng sao kê tiền vào: đúng tài khoản, đúng tổng tiền, đúng ngày (giờ Việt Nam). Khớp = tích xanh, chưa khớp = X đỏ. Phiếu Chi cũng được khớp với tiền ra | `reconcile.sql`, `try_match_txn` |
| Công nợ | Số tiền khách còn phải trả = cước của đơn (đơn nhiều điểm: cước các điểm trả của khách đó) − đã thu. Phí cầu đường, bến bãi không tính vào công nợ | `quan-tri.sql` mục 5 |
| Tuổi nợ | Số ngày từ ngày vận chuyển (chưa có thì ngày tạo đơn) đến hôm nay; chia nhóm dưới 30, 30–60, trên 60 ngày | `components/staff/AgingTable.js` |
| Hạn mức nợ | Mức nợ tối đa của một khách, do Admin đặt; tạo đơn mới sẽ cảnh báo khi vượt | `customers.credit_limit`, `quan-tri.sql` mục 5 |
| Khoá sổ | Admin khoá một tháng: không ai thêm / sửa / xoá được số liệu tiền của tháng đó nữa | `period_locks` |

## 4. Xe, dầu, cầu đường

| Thuật ngữ | Nghĩa | Trong database |
|---|---|---|
| Xe | Xe tải của công ty, nhận diện bằng biển số (ví dụ `29E-373.03`) | `vehicles` |
| Hồ sơ xe | Hạn giấy tờ (đăng kiểm, bảo hiểm, phù hiệu…) và lịch bảo dưỡng theo km / tháng. Mỗi lần gia hạn là một dòng mới | `vehicle_docs`, `maint_items`, `maint_logs` |
| Lần đổ dầu | Lần đổ nhiên liệu do cảm biến Vietmap nhận ra (thời điểm, số lít, địa chỉ) | `fuel_refills` |
| Chờ nhập tiền | Lần đổ dầu đã nhận ra nhưng chưa có phiếu Chi nhiên liệu; người dùng nhập số tiền để tạo phiếu | `fuel_refills` + `expenses.fuel_refill_id` |
| Đối chiếu dầu | So số lít, đơn giá trên phiếu Chi nhiên liệu với dữ liệu cảm biến; đánh dấu "đã kiểm tra" | `fuel_checks`, `lib/fuelCheck.js` |
| Qua trạm | Một lần xe đi qua trạm thu phí (Vietmap báo trạm và giờ, nhưng giá Vietmap báo không đúng thực tế) | `toll_passes` |
| Đối chiếu cầu đường | Nhập tiền **thực tế** bị trừ ở từng lần qua trạm (theo sao kê thẻ thu phí không dừng / biên lai) và gắn vào đơn | `toll_passes`, `qua-tram.sql` |
| Khấu hao xe | Phần giá trị xe tính vào chi phí mỗi tháng, nhập tay theo tháng | `vehicle_depreciation` |
| Lãi ngân hàng của xe | Tiền lãi khoản vay mua xe, nhập theo tháng | `vehicle_loan_interest` |
| Lãi lỗ theo xe | Doanh thu (cước các đơn của xe) − (nhiên liệu + cầu đường của các đơn + bảo dưỡng + khấu hao + lãi ngân hàng) | `lai-lo.sql` |

## 5. Nhân sự

| Thuật ngữ | Nghĩa | Trong database |
|---|---|---|
| Chấm công | Mỗi lái xe mỗi ngày: **Đủ công** / **Nửa công** / **Nghỉ phép** / **Nghỉ** | `attendance.status in ('full', 'half', 'leave', 'off')` |
| Lương tháng lái xe | Tính từ chấm công, chuyến đêm và thưởng | `driver_pay`, `payroll_month`, `night_trips`, `lib/driver.js` |
| Giao việc | Admin giao việc cho nhân viên (nội dung, người nhận, hạn); người nhận chỉ đổi trạng thái / ghi chú | `tasks` |

## 6. Quản trị và kiểm soát

| Thuật ngữ | Nghĩa | Trong database |
|---|---|---|
| Nhật ký thao tác | Tự ghi ai thêm / sửa / xoá gì, lúc nào, giá trị cũ và mới. Không ai sửa / xoá được nhật ký | `audit_log`, trigger `zz_audit` |
| Kế hoạch & ngân sách | Chỉ tiêu doanh thu, ngân sách chi phí, định mức dầu theo tháng | `plan_targets` |
| Bảng điều hành | Số liệu tổng theo xe × tháng: doanh thu, số đơn, km, chi phí (chỉ Admin) | `quan-tri.sql` mục 8 |
| Kỳ báo cáo | Khoảng thời gian chọn để xem số liệu (tháng, quý, năm, tuỳ chọn) | `lib/period.js` |

## 7. Kỹ thuật (cho người tiếp quản)

| Thuật ngữ | Nghĩa |
|---|---|
| CMS | Khu vực quản trị nội bộ tại `/nhan-vien/` (khác với website công khai) |
| Supabase | Dịch vụ cung cấp database (PostgreSQL), đăng nhập và lưu ảnh cho hệ thống |
| RLS (Row Level Security) | Khoá phân quyền đặt trong database: mỗi lần đọc / ghi, database tự kiểm tra người đang đăng nhập có quyền với dòng dữ liệu đó không. Đây là lớp phân quyền thật; ẩn nút trên giao diện chỉ để dễ dùng |
| Policy | Một quy tắc RLS cụ thể, ví dụ "Kinh doanh chỉ đọc khách mình phụ trách" |
| Khoá công khai (`sb_publishable_…`) | Khoá Supabase nằm trong code web, ai cũng thấy được; an toàn vì quyền do RLS quyết định |
| Khoá quản trị (`service_role`, `sb_secret_…`) | Khoá vượt qua mọi RLS. **Dự án không dùng**, không bao giờ được đưa vào code |
| Bucket | Một "thư mục" lưu ảnh trên Supabase Storage (`delivery-docs`, `collection-bills`, `expense-docs`, `avatars`) |
| Edge Function | Đoạn code nhỏ chạy trên máy chủ Supabase; dự án có một hàm `vietmap` để gọi API Vietmap mà không lộ khoá |
| Xuất tĩnh | Website được đóng gói thành file HTML/JS cố định rồi tải lên Hostinger, không có máy chủ chạy code riêng |
| Workflow / trạm kiểm tra | Các bước GitHub tự chạy mỗi lần push: 5 trạm kiểm tra rồi mới đẩy lên Hostinger (xem `CLAUDE.md`) |

## 8. Quy ước chung

- **Tiền:** đồng Việt Nam, số nguyên, hiển thị `1.234.567 đ`; ô nhập tiền hiển thị `1,234,567`.
- **Ngày giờ:** luôn hiển thị `ngày/tháng/năm` (năm đủ 4 chữ số) theo **giờ Việt Nam** (`Asia/Ho_Chi_Minh`); database lưu kiểu `timestamptz` (có múi giờ). Hàm: `fmtDate`, `fmtDateTime` trong `lib/supabase.js`.
- **Mã khách hàng:** `KH` + 4 chữ số, hiển thị kèm tên: `KH0001 – Hoàng Mai`.
- **Ngôn ngữ:** giao diện, thông báo lỗi và thông báo commit bằng tiếng Việt.
