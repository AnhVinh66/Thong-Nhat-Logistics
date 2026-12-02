# Tổng quan kiến trúc — Thống Nhất Logistic

| | |
|---|---|
| Phiên bản | 1.1 |
| Ngày cập nhật | 02/12/2026 |
| Người soạn | Claude Code (theo yêu cầu chủ dự án) |
| Người duyệt | Chủ dự án (AnhVinh66) — *chưa duyệt* |
| Chuẩn tham chiếu | ISO/IEC/IEEE 42010 (cấu trúc bản mô tả), C4 Model (sơ đồ), ADR (quyết định) |

Tài liệu nằm trong repo và được sửa cùng code (qua commit). Khi thêm module, đổi cách deploy, đổi dịch vụ bên ngoài hoặc đổi phân quyền: cập nhật file này, `docs/c4.md`, và thêm ADR nếu là quyết định lớn.

Tài liệu liên quan: [Sơ đồ C4](c4.md) · [Quyết định kiến trúc](adr/) · [Từ điển thuật ngữ](GLOSSARY.md) · [Sổ tay vận hành](runbook.md) · [Hồ sơ bàn giao](ban-giao.md) · [Spec từng mục](spec/) · [Việc còn nợ](../TECH_DEBT.md)

---

## 1. Hệ thống là gì

Hai phần trong cùng một repo, cùng một lần deploy:

1. **Website công khai** — giới thiệu công ty vận tải hàng hoá đường bộ nội địa, tính cước tham khảo, gửi yêu cầu báo giá, tin tức.
2. **Thống Nhất CMS** (`/nhan-vien/`) — phần mềm quản trị nội bộ: đơn hàng, điều phối xe, thu tiền, chi tiền, ngân hàng, lãi lỗ theo xe, đối chiếu dầu / cầu đường, hồ sơ xe, chấm công, quản trị điều hành; và app lái xe trên điện thoại.

Quy mô: một công ty vận tải nhỏ, 5 vai trò người dùng nội bộ, một người phụ trách phát triển (chủ dự án) dùng AI (Claude Code) để viết code.

## 2. Các bên liên quan và điều họ quan tâm

| Bên liên quan | Điều quan tâm cụ thể | Góc nhìn trả lời (mục 5) |
|---|---|---|
| **Admin / chủ doanh nghiệp** | Thấy toàn bộ tình hình: doanh thu, lãi lỗ từng xe, công nợ, cảnh báo. Không ai sửa được số liệu tháng đã khoá sổ. Biết ai đã sửa / xoá gì | Chức năng, Dữ liệu, Bảo mật |
| **Kế toán** | Số thu khớp với sao kê ngân hàng; phiếu Chi có chứng từ và được duyệt đúng hạn mức; số tiền tính đúng đến từng đồng | Dữ liệu, Bảo mật |
| **Nhân viên kinh doanh** | Tạo đơn nhanh cho khách mình; theo dõi khách mình còn nợ bao nhiêu; **không** bị người khác xem / sửa khách của mình | Chức năng, Bảo mật |
| **Điều phối xe** | Xếp xe, tài xế, lịch chạy theo tuần; biết xe đang ở đâu; hạn giấy tờ và bảo dưỡng xe | Chức năng, Triển khai |
| **Lái xe** | App điện thoại đơn giản: thấy chuyến của mình, chụp biên bản giao nhận ngay tại điểm trả (sóng có thể yếu) | Chức năng, Triển khai |
| **Khách hàng** (website) | Tính cước tham khảo, gửi yêu cầu báo giá; thông tin cá nhân không bị lộ | Chức năng, Bảo mật |
| **Người phát triển / người tiếp quản** | Hiểu được hệ thống mà không cần hỏi người viết; sửa không làm hỏng chỗ khác; deploy an toàn | Vận hành, tài liệu này |
| **Cơ quan thuế / kiểm toán** (gián tiếp) | Chứng từ thu chi lưu đủ, không bị sửa sau khi khoá sổ | Dữ liệu, Bảo mật |

### Mối quan tâm xung đột và cách xử lý

| Xung đột | Cách xử lý hiện tại |
|---|---|
| Điều phối muốn sửa đơn nhanh ↔ Kế toán muốn số liệu đã chốt không đổi | Khoá sổ theo tháng (`period_locks`): tháng đã khoá thì không ai sửa / xoá số liệu tiền, kể cả Admin muốn sửa phải mở khoá (có ghi nhật ký) |
| Người lập phiếu Chi muốn được duyệt nhanh ↔ Admin muốn kiểm soát chi lớn | Hạn mức duyệt chi (`mgmt_settings.approve_limit`, mặc định 2.000.000 đ): dưới ngưỡng thì người có quyền duyệt; từ ngưỡng trở lên chỉ Admin; không ai trừ Admin tự duyệt phiếu mình lập |
| Kinh doanh muốn thấy nhiều dữ liệu ↔ Công ty muốn giữ kín khách của từng người | RLS: Kinh doanh chỉ thấy khách mình phụ trách và đơn / phiếu Thu của các khách đó |
| Lái xe cần chụp ảnh nhanh ↔ Công ty cần chứng từ đáng tin | Ảnh bắt buộc có vị trí GPS lúc chụp; đơn chỉ Hoàn thành khi có ảnh biên bản |

## 3. Ràng buộc

| Loại | Ràng buộc | Hệ quả lên kiến trúc |
|---|---|---|
| Nhân lực | Một người phụ trách, không có đội IT, code chủ yếu do AI viết | Chọn kiến trúc ít thành phần nhất (không có máy chủ riêng); quy tắc ghi trong `CLAUDE.md`; trạm kiểm tra tự động trước deploy |
| Chi phí | Dùng gói giá rẻ / miễn phí: Supabase, Hostinger shared hosting, GitHub Actions | Web xuất tĩnh (Hostinger chỉ phục vụ file); logic chạy trên trình duyệt và trong database |
| Hạ tầng | Hostinger chỉ nhận file qua FTP, thỉnh thoảng ngắt kết nối | Upload thử lại tối đa 5 lần (ADR-0003) |
| Pháp lý | Lưu dữ liệu cá nhân nhân viên, lái xe, khách hàng (tên, SĐT, vị trí GPS, ảnh giấy tờ); chứng từ thu chi phải lưu đủ thời hạn | RLS theo vai trò; nhật ký thao tác; khoá sổ. **Chưa rà soát pháp lý chính thức** (xem `TECH_DEBT.md`) |
| Dịch vụ bên ngoài | Vietmap (GPS), Google Maps (tính km), Formspree (form báo giá) có thể đổi giá / ngừng | Gọi qua lớp riêng: `lib/vietmap.js` + Edge Function `vietmap`; Google Maps chỉ ở `FareCalculator.js`; thiếu khoá thì web vẫn chạy (nhập km tay, form mở email) |
| Thiết bị | Văn phòng dùng máy tính; lái xe dùng điện thoại, sóng có thể yếu ở một số tuyến | CMS làm cho màn hình máy tính; riêng app lái xe (`DriverApp.js`) làm cho điện thoại. Chưa có chế độ dùng khi mất mạng (xem `TECH_DEBT.md`) |

## 4. Kiểu kiến trúc

**Ứng dụng web tĩnh + Backend-as-a-Service (Supabase)**, chia module theo nghiệp vụ:

- Không có máy chủ ứng dụng riêng. Trình duyệt tải file tĩnh từ Hostinger, rồi gọi thẳng Supabase (REST qua thư viện `supabase-js`).
- **Phân quyền thật nằm trong database** (RLS + policy + hàm `security definer`). Giao diện chỉ ẩn / hiện nút cho dễ dùng (ADR-0004).
- **Quy tắc nghiệp vụ quan trọng nằm trong database** (trigger, hàm SQL): cấp mã đơn con, tự khớp sao kê, khoá sổ, hạn mức duyệt chi, trạng thái đơn, nhật ký thao tác. Nhờ vậy gọi API trực tiếp cũng không vượt qua được.
- **Tính toán thuần** (thưởng lái xe, đọc sao kê, đối chiếu dầu, kỳ báo cáo, dòng Thu…) nằm trong `lib/`, có test (`tests/`).
- Mỗi mục CMS là một thư mục `app/nhan-vien/<muc>/` — module chia theo nghiệp vụ, không chia theo tầng kỹ thuật.

So với checklist kiến trúc (01/2026/CL-CNTT): đây không phải Clean Architecture kiểu .NET, nên mục H1.1–H1.2 ghi "Không áp dụng". Thay vào đó, trạm 4 (`scripts/check-arch.mjs`) kiểm tra tự động các ràng buộc tương đương: mọi bảng có RLS + policy, bảng tiền có nhật ký, không có khoá quản trị trong code.

## 5. Năm góc nhìn kiến trúc

### 5.1. Góc nhìn chức năng — hệ thống làm gì

Sơ đồ: [C4 mức 1 và 2](c4.md). Các nhóm chức năng (theo menu CMS, `components/staff/StaffShell.js`):

| Nhóm | Mục | Vai trò dùng chính |
|---|---|---|
| Quản trị | Bảng điều hành, Trung tâm cảnh báo, Kế hoạch & ngân sách, Kiểm soát nội bộ (nhật ký, khoá sổ, hạn mức) | Admin |
| Điều phối | Tổng quan, Đơn hàng, Kế hoạch chạy xe, Chuyến xe, Định vị xe, Hồ sơ xe | Điều phối, Kinh doanh, Admin |
| Tài chính | Thu tiền, Chi tiền, Giao dịch ngân hàng, Lãi lỗ theo xe, Đối chiếu dầu, Đối chiếu cầu đường | Kế toán, Admin |
| Dữ liệu | Khách hàng, Danh sách xe, Lái xe, Chấm công & lương | Theo từng mục |
| Hệ thống | Tài khoản (tạo tài khoản, phân quyền) | Admin |
| App lái xe | Chuyến của mình, chụp biên bản / chứng từ kèm GPS | Lái xe |
| Website công khai | Trang chủ, Dịch vụ, Tính cước, Báo giá, Tin tức, Tuyển dụng, Liên hệ, Cài app | Khách hàng |

### 5.2. Góc nhìn dữ liệu — dữ liệu gì, module nào sở hữu

Cấu trúc đầy đủ: `supabase/schema.sql`. Thuật ngữ: [GLOSSARY.md](GLOSSARY.md).

| Module sở hữu (được ghi) | Bảng chính | Module chỉ đọc | Nhạy cảm |
|---|---|---|---|
| Khách hàng | `customers` | Đơn hàng, Thu tiền, Kế toán | Trung bình (tên, SĐT, công nợ) |
| Đơn hàng | `orders`, `order_stops`, `pickup_points`, `delivery_photos` | Kế hoạch, Chuyến xe, Thu tiền, Lãi lỗ, Điều hành | Trung bình |
| Kế hoạch / Chuyến xe | `orders.trip_period`, `order_trips` | Lãi lỗ, Điều hành | Thấp |
| Thu tiền | `collections`, `collection_items`, `collection_photos` | Ngân hàng (khớp), Công nợ | Cao (tiền) |
| Chi tiền | `expenses`, `expense_photos` | Ngân hàng, Lãi lỗ, Đối chiếu dầu | Cao (tiền) |
| Ngân hàng | `bank_accounts`, `bank_transactions` | Thu, Chi (khớp), Điều hành | **Rất cao** (số tài khoản, số dư) |
| Xe / Hồ sơ xe | `vehicles`, `vehicle_docs`, `maint_items`, `maint_logs` | Đơn hàng, Lãi lỗ | Thấp |
| Dầu / cầu đường | `fuel_refills`, `fuel_checks`, `toll_passes` | Chi tiền, Lãi lỗ | Trung bình |
| Lãi lỗ | `vehicle_depreciation`, `vehicle_loan_interest` | Điều hành | Cao |
| Chấm công | `attendance`, `driver_pay`, `payroll_month`, `night_trips` | — | **Cao** (lương cá nhân) |
| Quản trị | `mgmt_settings`, `period_locks`, `plan_targets`, `tasks`, `audit_log` | Mọi module (khoá sổ, hạn mức) | Cao |
| Tài khoản | `staff_roles` (+ `auth.users` của Supabase) | Mọi module (phân quyền) | **Rất cao** |

**Vòng đời dữ liệu:**
- Tạo → sửa (ghi nhật ký) → khoá sổ theo tháng (không sửa được nữa) → lưu vô thời hạn.
- Xoá: hiện là xoá thật; dữ liệu cũ vẫn còn trong `audit_log` nên khôi phục được bằng tay. Chưa có chức năng khôi phục (xem `TECH_DEBT.md`).
- Ảnh chứng từ: lưu trong Supabase Storage, xoá cùng phiếu.
- **Chưa có chính sách thời hạn lưu / huỷ dữ liệu cá nhân** (xem `TECH_DEBT.md`).

### 5.3. Góc nhìn triển khai — chạy ở đâu

| Thành phần | Nơi chạy | Ghi chú |
|---|---|---|
| Mã nguồn | GitHub `AnhVinh66/Thong-Nhat-Logistics`, nhánh `main` | Push lên `main` = deploy |
| Build + kiểm tra | GitHub Actions (`.github/workflows/deploy.yml`) | 5 trạm kiểm tra → `next build` → upload |
| Website + CMS (file tĩnh) | Hostinger shared hosting, nhận file qua FTP | Tên miền đặt trong biến `NEXT_PUBLIC_SITE_URL` (GitHub Variables) |
| Database, đăng nhập, lưu ảnh | Supabase (dự án `msigzqpnccabtkbuxtvc`) | PostgreSQL + Auth + Storage |
| Edge Function `vietmap` | Supabase Edge Functions | Giữ khoá Vietmap trong Secrets |
| Tin tức tự động | GitHub Actions (`news.yml`), 01:30 UTC mỗi ngày | Lấy RSS, tạo bài `.md`, commit vào repo |

Chỉ có **một môi trường** (production). **Không làm staging** — chủ dự án chấp nhận (02/12/2026, `TECH_DEBT.md` TD-06); bù bằng test database trên Postgres tạm (trạm 5), file đảo ngược kèm mỗi thay đổi quyền và sao lưu mỗi đêm.

### 5.4. Góc nhìn vận hành — sao lưu, giám sát, sự cố

Chi tiết: [runbook.md](runbook.md).

| Việc | Hiện trạng |
|---|---|
| Deploy | Tự động khi push `main`, có 5 trạm kiểm tra |
| Quay về bản cũ | `git revert` rồi push (runbook) |
| Thay đổi database | Người dùng tự chạy file `supabase/*.sql` trong SQL Editor; `roles.sql` luôn chạy cuối |
| Sao lưu | Mỗi đêm 02:00 (`backup.yml`): database + tài khoản, khoá bằng cụm mật khẩu, giữ 90 ngày. Diễn tập khôi phục tự động mỗi Chủ nhật (`restore-test.yml`). Chưa sao lưu ảnh chứng từ (TD-33) |
| Khôi phục bản ghi xoá nhầm | Nút "Khôi phục" ở Nhật ký thao tác (chỉ Admin, `restore_deleted`) |
| Giám sát, cảnh báo | **Chưa có** — giai đoạn 5 |
| Nhật ký thao tác người dùng | Có (`audit_log`), Admin xem ở trang Kiểm soát nội bộ |

### 5.5. Góc nhìn bảo mật — ai được làm gì

| Lớp | Cơ chế |
|---|---|
| Biên tin cậy | Trình duyệt **không** đáng tin (ai cũng gọi API được bằng khoá công khai). Database là nơi duy nhất quyết định quyền |
| Xác thực | Supabase Auth, tên đăng nhập + mật khẩu; tắt đăng ký công khai; Admin tạo tài khoản |
| Phân quyền | RLS trên **mọi** bảng (trạm 4 kiểm tra), theo 5 vai trò; hàm `my_role()`, `is_staff()`, `sees_all()`, `is_fin()`, `can_edit_order()`… trong `supabase/roles.sql` |
| Dữ liệu theo người | Kinh doanh: chỉ khách mình phụ trách. Lái xe: chỉ chuyến của mình. Điều phối: chỉ phiếu Chi của mình |
| Ảnh chứng từ | Bucket riêng, policy theo quyền xem phiếu / đơn tương ứng |
| Khoá bí mật | Không có trong code (trạm 1, trạm 4). Khoá Vietmap nằm trong Supabase Secrets; FTP trong GitHub Secrets |
| Ghi vết | `audit_log` ghi bằng trigger, không ai sửa / xoá được qua API |
| Toàn vẹn số liệu | Khoá sổ tháng; hạn mức duyệt chi; ràng buộc `check` trên số tiền |

Phân tích mối đe doạ theo từng mục: phần "Threat model" trong `docs/spec/<muc>.md`.

## 6. Bảng nối mối quan tâm với góc nhìn

| Mối quan tâm | Chức năng | Dữ liệu | Triển khai | Vận hành | Bảo mật |
|---|:-:|:-:|:-:|:-:|:-:|
| Thấy toàn bộ tình hình kinh doanh | ✓ | ✓ | | | |
| Số liệu đã chốt không bị sửa | | ✓ | | | ✓ |
| Biết ai sửa / xoá gì | | | | ✓ | ✓ |
| Thu khớp sao kê, tiền đúng từng đồng | ✓ | ✓ | | | |
| Kinh doanh không thấy khách của nhau | | | | | ✓ |
| Lái xe chụp chứng từ ngay tại điểm trả | ✓ | | ✓ | | |
| Người tiếp quản hiểu và sửa được | ✓ | ✓ | ✓ | ✓ | ✓ |
| Deploy không làm hỏng web | | | ✓ | ✓ | |
| Không mất dữ liệu | | ✓ | | ✓ | |
| Thông tin cá nhân không bị lộ | | ✓ | | | ✓ |

## 7. Mục tiêu hiệu năng và tải (B2 của checklist)

| Chỉ tiêu | Mục tiêu | Đo bằng |
|---|---|---|
| Trang danh sách (Đơn hàng, Thu tiền, Chi tiền, Khách hàng, Sao kê, Nhật ký) | Database xử lý **dưới 1 giây** | Workflow "Kiểm tra database thật", phần Đo hiệu năng (`scripts/perf/`), mỗi thứ Hai |
| Báo cáo (Lãi lỗ theo xe, Công nợ, Bảng điều hành) | Database xử lý **dưới 3 giây** | Như trên |
| Thời gian mở trang thật trên trình duyệt | Thêm đường truyền + vẽ trang: chưa đo tự động | Người dùng báo chậm thì đo bằng công cụ trình duyệt (F12 → Network) |
| Người dùng cùng lúc giờ cao điểm | [cần điền — ước tính] | Chủ doanh nghiệp cung cấp |
| Số đơn mỗi ngày / tháng; tháng cao điểm | [cần điền — ước tính, vd. cuối tháng ×3] | Chủ doanh nghiệp cung cấp |
| Giới hạn hạ tầng hiện tại | Supabase Free: database 500 MB, Storage 1 GB, dự án tạm dừng nếu 7 ngày không dùng (kiểm tra lại trên trang Supabase khi cần) | Supabase → Project Settings → Usage |

**Khi một truy vấn chậm hơn mục tiêu** (kết quả ⚠ trong trang tóm tắt):
1. Xem cột "Quét cả bảng lớn": bảng nào bị quét toàn bộ khi có nhiều dòng thì thường thiếu index.
2. Viết file `supabase/<ten>-index.sql` (chạy lại an toàn: `create index if not exists`), thêm vào `schema.sql`, test trên Postgres tạm (trạm 5 tự kiểm tra `schema.sql` nạp được).
3. Chạy file trên Supabase, bấm chạy tay "Kiểm tra database thật" để đo lại; ghi kết quả vào mục 8 (Lịch sử) bên dưới.

**Lần đo đầu tiên trên database thật — 03/12/2026** (lượt "Kiểm tra database thật" 46929346032, quyền Admin, có RLS; dữ liệu còn ít: 8 đơn, 50 dòng sao kê):

| Truy vấn | Thời gian (ms) | Mục tiêu (ms) | Kết quả |
|---|---:|---:|---|
| Đơn hàng: danh sách mọi đơn kèm khách và điểm trả | 42 | 1000 | ✓ |
| Thu tiền: danh sách phiếu Thu kèm phân bổ, đơn, sao kê | 40 | 1000 | ✓ |
| Chi tiền: danh sách phiếu Chi | 20 | 1000 | ✓ |
| Khách hàng: danh sách kèm đơn và tiền đã thu | 5 | 1000 | ✓ |
| Ngân hàng: 1 trang sao kê (50 dòng) | 47 | 1000 | ✓ |
| Ngân hàng: tổng tiền vào / ra (bank_totals) | 3 | 1000 | ✓ |
| Kiểm soát nội bộ: 200 dòng nhật ký | 3 | 1000 | ✓ |
| Lãi lỗ theo xe cả năm (vehicle_profit) | 11 | 3000 | ✓ |
| Công nợ theo tuổi nợ (receivable_aging) | 7 | 3000 | ✓ |
| Bảng điều hành: xe × tháng, 13 tháng | 69 | 3000 | ✓ |
| Bảng điều hành: chi phí chung, 13 tháng | 1 | 3000 | ✓ |

Kết luận: mọi truy vấn nhanh hơn mục tiêu từ 14 lần trở lên; không có bước quét cả bảng lớn. **Không cần thêm index** (REQ-04 giai đoạn 5). Đo lại tự động mỗi thứ Hai; khi dữ liệu tăng (vài nghìn đơn) xem lại bảng này.

## 8. Lịch sử thay đổi tài liệu

| Phiên bản | Ngày | Thay đổi |
|---|---|---|
| 1.0 | 01/12/2026 | Bản đầu tiên (giai đoạn 3 của kế hoạch đáp ứng checklist kiến trúc) |
| 1.1 | 02/12/2026 | Không làm staging (5.3); sao lưu, khôi phục (5.4); mục tiêu hiệu năng (mục 7) |
| 1.2 | 03/12/2026 | Kết quả lần đo hiệu năng đầu tiên (mục 7) |
