# Thống Nhất Logistic – Website

Website công ty vận chuyển hàng hoá nội địa đường bộ. Next.js (xuất tĩnh), tiếng Việt, responsive.

**Trang:** Trang chủ · Dịch vụ · Tính cước · Về chúng tôi · Tin tức (Markdown) · Tuyển dụng · Liên hệ · Yêu cầu báo giá

## Chạy trên máy

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # tạo thư mục out/ (file tĩnh để upload)
```

## Chỉnh nội dung

- **Thông tin công ty, dịch vụ, đội xe, bảng giá tính cước, tuyển dụng:** `lib/site.js`.
  Các mục ghi `[MẪU]` là số liệu giả định, cần thay bằng số liệu thật (đặc biệt: đơn giá `rate`/`min` của từng loại xe, số liệu nổi bật, tên miền).
- **Bài viết:** thêm file `.md` vào `content/posts/` với phần đầu:
  ```
  ---
  title: Tiêu đề
  date: 2025-12-20
  category: Kinh nghiệm
  excerpt: Mô tả ngắn
  ---
  ```
- **Công cụ tính cước** chỉ cho giá ước tính, giá thật do công ty báo.

## Form báo giá (Formspree)

1. Đăng ký tại https://formspree.io, tạo form, nhận email `vinh@tranhoangvietnam.com`.
2. Lấy ID (đoạn sau `/f/` trong URL form) đặt vào biến `NEXT_PUBLIC_FORMSPREE_ID`.
3. Khi chưa có ID, form sẽ mở ứng dụng email có sẵn nội dung.

## Tính km tự động (Google Maps)

Trang **Tính cước** cho khách chọn Tỉnh/Thành, Phường/Xã và nhập địa chỉ cụ thể (danh sách hành chính mới nằm ở `public/data/vn-admin.json`). Bấm **Xác nhận địa chỉ** để tìm vị trí và tính quãng đường lái xe bằng Google Maps, rồi ra cước theo bảng giá.

1. Vào https://console.cloud.google.com, tạo dự án và **bật thanh toán** (Google có hạn mức miễn phí hằng tháng).
2. Bật 3 API: **Maps JavaScript API**, **Geocoding API**, **Routes API**.
3. Tạo API key. **Bắt buộc hạn chế khoá**: *Application restrictions → Websites* chỉ cho tên miền của bạn (và `localhost` khi chạy thử); *API restrictions* chỉ 3 API trên. Khoá nằm trong mã web nên ai cũng xem được, hạn chế khoá để tránh bị dùng trộm.
4. Đặt khoá vào biến `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (file `.env.local` khi chạy thử, GitHub *Variables* khi deploy).

Nếu chưa có khoá, khách vẫn dùng được bằng cách nhập số km thủ công.

## Khu vực nhân viên (đăng nhập, Khách hàng, Đơn hàng)

Địa chỉ: `/nhan-vien/` (link nhỏ "Nhân viên" ở chân trang, không index trên Google). Dữ liệu và đăng nhập dùng **Supabase**.

1. Tạo dự án tại https://supabase.com (gói miễn phí).
2. **SQL Editor → New query**: dán toàn bộ `supabase/schema.sql` rồi Run (tạo bảng `customers`, `orders` và bật Row Level Security: chỉ người đã đăng nhập mới truy cập được).
3. **Authentication → Sign In / Providers → tắt "Allow new users to sign up"** (bắt buộc, nếu không ai cũng tự đăng ký được và xem dữ liệu).
3b. Nếu đã chạy `schema.sql` từ trước và cần thêm bảng **Danh sách xe**: chạy riêng file `supabase/vehicles.sql` trong SQL Editor (đã kèm 3 xe mẫu).
3c. Để dùng **đơn hàng trả hàng nhiều điểm**, chạy thêm file `supabase/multi-stop.sql` (nếu dựng mới bằng `schema.sql` bản hiện tại thì đã có sẵn).
3d. Để lưu và gợi ý **điểm lấy hàng**, chạy thêm file `supabase/pickup-points.sql` (đã có trong `schema.sql` bản hiện tại).
3e. Để tải **ảnh biên bản giao nhận và bill** cho từng điểm giao, chạy thêm file `supabase/delivery-photos.sql` (tạo kho ảnh riêng tư `delivery-docs`; đã có trong `schema.sql` bản hiện tại).
3f. **Vai trò Lái xe**: chạy `supabase/driver-role.sql` (chạy SAU tất cả các file trên). Từ đây phân quyền ở **Nhân viên → Tài khoản**: lái xe chỉ thấy chuyến của mình và chụp ảnh chứng từ. Nếu sau này chạy lại bất kỳ file SQL nào khác, phải chạy lại `driver-role.sql`.
3g. **Tạo tài khoản ngay trên website**: chạy `supabase/simple-users.sql` (sau `driver-role.sql`). Từ đó vào **Nhân viên → Tài khoản** nhập Họ tên, Tên đăng nhập, Mật khẩu, Vai trò là xong; không cần email. Đăng nhập bằng tên đăng nhập (VD `trang`).
3h. **Thu tiền** (nút Đề xuất Thu ở góc trên bên phải trang Thu tiền, bảng Thu, mã khách hàng KH0001...): chạy `supabase/collections.sql` (đã có trong `schema.sql` bản hiện tại). File này tự nhận vai trò nếu đã chạy `driver-role.sql`.
3i. **Giao dịch ngân hàng** (thêm tài khoản, tải sao kê .xlsx/.csv, chống trùng, mã Hash): chạy `supabase/bank.sql` (đã có trong `schema.sql` bản hiện tại). File này tự nhận vai trò nếu đã chạy `driver-role.sql`.
3j. **Đối soát lệnh Thu với sao kê** (chọn ngân hàng trong Đề xuất Thu, tích xanh / X đỏ, trạng thái Đã khớp của sao kê): chạy `supabase/reconcile.sql` SAU `collections.sql` và `bank.sql` (đã có trong `schema.sql` bản hiện tại).
3k. **Chi tiền** (Đề xuất Chi, duyệt Chờ duyệt → Đã duyệt → Đã thanh toán, ảnh hoá đơn, đối chiếu sao kê tiền ra): chạy `supabase/expenses.sql` SAU `vehicles.sql`, `bank.sql`, `reconcile.sql` (đã có trong `schema.sql` bản hiện tại). Nếu sau này chạy lại `reconcile.sql` thì phải chạy lại `expenses.sql`.
3l. **Mã đơn con cho điểm trả** (DH0004-1, DH0004-2...): chạy `supabase/stop-codes.sql` SAU `multi-stop.sql` (đã có trong `schema.sql` bản hiện tại). Số hiệu do database cấp, cố định và không bao giờ dùng lại.
3m. **Thống kê theo xe** (số đơn, doanh thu, chi phí nhiên liệu / bảo dưỡng theo ngày, tuần, tháng, năm ở trang Danh sách xe): chạy `supabase/vehicle-stats.sql` SAU `expenses.sql` (đã có trong `schema.sql` bản hiện tại).
3n. **Phí cầu đường và phí bến bãi** tại điểm trả hàng (Đơn hàng): chạy `supabase/order-fees.sql` SAU `multi-stop.sql` (đã có trong `schema.sql` bản hiện tại). Hai khoản phí được ghi nhận riêng, không cộng vào cước phí.
3o. **Phân quyền theo 5 vai trò** (Admin, Nhân viên kinh doanh, Kế toán, Điều phối xe, Lái xe — theo bảng phân quyền của công ty): chạy `supabase/simple-users.sql` rồi `supabase/roles.sql` — luôn chạy `roles.sql` CUỐI CÙNG (đã có ở cuối `schema.sql` bản hiện tại). Tài khoản cũ loại "Văn phòng" tự thành **Admin**. Chọn vai trò ở trang Tài khoản; Admin giao khách hàng cho nhân viên kinh doanh ở form Sửa khách hàng.
3p. **Kế hoạch chạy xe** (lịch xe theo tuần, thứ tự các chuyến trong ngày): chạy `supabase/plan.sql` (đã có trong `schema.sql` bản hiện tại), rồi chạy lại `supabase/roles.sql` nếu cần. Chỉ Admin và Điều phối xe được sửa kế hoạch; Kế toán chỉ xem.
3q. **Trạng thái đơn hàng** (Chưa hoàn thành / Hoàn thành) tự động theo chứng từ: đơn 1 điểm có biên bản giao nhận hoặc bill thì Hoàn thành; đơn nhiều điểm thì từng điểm trả (đơn con) có chứng từ là điểm đó Hoàn thành, đơn cha Hoàn thành khi mọi điểm đều xong. Chạy `supabase/order-status.sql` (đã có trong `schema.sql` bản hiện tại); đơn cũ đã có chứng từ sẽ tự chuyển Hoàn thành.
3r. **Tin nóng tự động** (2 ngày 1 tin về logistics / vận tải đường bộ, ưu tiên miền Bắc): workflow `.github/workflows/news.yml` chạy mỗi ngày và tạo bài trong `content/posts` từ RSS các báo (chỉ tóm lược + link nguồn, không chép toàn văn), rồi tự deploy. Chạy ngay: GitHub → Actions → "Tin nóng tự động" → Run workflow. Cần bật Settings → Actions → General → Workflow permissions = Read and write. Danh sách nguồn và từ khoá lọc nằm trong `scripts/fetch-news.mjs`.
3s. **Giao diện Sáng / Tối** của Thống Nhất CMS: người dùng bấm nút ở cuối menu trái, lựa chọn được nhớ trên máy. Bộ màu tối `app/theme-dark.css` được SINH từ `app/globals.css` bằng `node scripts/gen-dark-css.mjs` — chạy lại lệnh này mỗi khi sửa màu trong globals.css.
3t. **Thông tin cá nhân & ảnh đại diện** (bấm vào tên người dùng ở cuối menu trái): chạy `supabase/profile.sql` (đã có trong `schema.sql` bản hiện tại).
3u. **Vá bảo mật** (ảnh bill / hoá đơn chi theo đúng quyền xem phiếu, chặn kinh doanh gắn điểm trả vào đơn người khác, chặn người chưa đăng nhập gọi hàm quyền cao): chạy `supabase/va-bao-mat.sql` SAU `roles.sql` (đã có trong `roles.sql` và `schema.sql` bản hiện tại). Cần quay lại: `audit/hoan-tac-va-bao-mat.sql`.
3ua. **Chấm công & lương lái xe** (menu Dữ liệu → Chấm công & lương; chỉ Admin và Kế toán): bảng chấm công theo tháng (ngày có chạy đơn tự tính đi làm, bấm ô để đổi ✓ / ½ / P / ✕), tự tính lương theo công + thưởng doanh số + phụ cấp − tạm ứng − khấu trừ = thực lãnh. Chạy `supabase/cham-cong.sql` (tự tạo hàm `is_fin()` nếu thiếu; đã có ở cuối `schema.sql` bản hiện tại).
3v. **Định vị xe Vietmap** (menu Điều phối → Định vị xe; Admin, Kế toán, Điều phối xe): vị trí hiện tại, hành trình & điểm dừng, nhiên liệu. Không cần chạy SQL mới, nhưng cần đã chạy `roles.sql` (hàm `sees_all()`). Cách bật: Supabase → **Edge Functions → Secrets** thêm `VIETMAP_API_KEY`; rồi **Deploy a new function → Via Editor**, đặt tên `vietmap`, dán toàn bộ `supabase/functions/vietmap/index.ts`, Deploy; sau đó vào Settings của function **tắt "Verify JWT with legacy secret"** (function tự kiểm tra đăng nhập và vai trò). Sửa file này thì phải dán và Deploy lại. Tài liệu API: https://doc-api.quanlyxe.vn. Bản đồ nền dùng OpenStreetMap HOT (`tile.openstreetmap.fr`), ô nào lỗi thì tự tải lại từ OpenStreetMap gốc rồi Esri (thư viện `leaflet`, xem `components/staff/FleetMap.js`).
3w. **Lần đổ dầu và phiếu chi chờ nhập tiền**: chạy `supabase/do-dau.sql` SAU `expenses.sql` và `roles.sql` (đã có ở cuối `schema.sql` bản hiện tại), và deploy lại function `vietmap` (cần bản có mức dầu trong hành trình). Mở trang Chi tiền hoặc Định vị xe → Nhiên liệu thì web tự tìm lần đổ dầu mới từ cảm biến; mỗi lần đổ hiện thành một dòng "Chờ nhập tiền" ở Chi tiền, nhập số tiền xong mới thành phiếu chi Chờ duyệt. Ngày bắt đầu sinh phiếu nằm trong hàm `fuel_voucher_from()` của file này.
3x. **Lãi lỗ theo xe** (menu Tài chính → Lãi lỗ theo xe; Admin và Kế toán): chạy `supabase/lai-lo.sql` SAU `order-fees.sql` và `roles.sql` (đã có ở cuối `schema.sql` bản hiện tại). Lãi lỗ = Doanh thu − (Nhiên liệu + Cầu đường BOT của đơn hàng + Bảo dưỡng + Khấu hao + Lãi ngân hàng). Khấu hao và lãi ngân hàng nhập theo từng tháng ở hai tab riêng (bảng `vehicle_depreciation`, `vehicle_loan_interest`); lãi ngân hàng còn import được từ file Excel lịch trả nợ (.xlsx/.csv).
3y. **Đối chiếu dầu** (menu Tài chính → Đối chiếu dầu; Admin, Kế toán sửa được, Điều phối chỉ xem): chạy `supabase/doi-chieu-dau.sql` SAU `do-dau.sql` và `roles.sql` (đã có ở cuối `schema.sql` bản hiện tại). File thêm cột Số lít / Đơn giá cho phiếu chi nhiên liệu (bắt buộc nhập khi lập phiếu), và bảng `fuel_checks` (dòng đã kiểm tra). Ngưỡng: lệch 3% số lít, dầu tụt từ 5 lít trong 30 phút khi xe đứng yên (sửa trong `lib/fuelCheck.js`).
3z. **Hồ sơ xe** (menu Điều phối → Hồ sơ xe: giấy tờ và bảo dưỡng; Admin, Kế toán, Điều phối xem và nhập): chạy `supabase/han-xe.sql` SAU `expenses.sql` và `roles.sql` (đã có ở cuối `schema.sql` bản hiện tại). File tạo bảng `vehicle_docs` (hạn đăng kiểm, bảo hiểm, phù hiệu, phí đường bộ, giấy phép vào phố; mỗi lần gia hạn một dòng), `maint_items` (hạng mục bảo dưỡng và chu kỳ km / tháng, có sẵn 6 hạng mục thông dụng) và `maint_logs` (các lần đã bảo dưỡng). Số km đã chạy lấy từ báo cáo quãng đường Vietmap. Báo trước 30 ngày hoặc 1.000 km (sửa trong `lib/vehicleDue.js`).
3za. **Vận hành chuyến xe** (menu Điều phối → Chuyến xe; menu Tài chính → Đối chiếu cầu đường; Admin, Kế toán, Điều phối): chạy `supabase/chuyen-xe.sql` SAU `order-status.sql`, `expenses.sql` và `roles.sql` (đã có ở cuối `schema.sql` bản hiện tại), rồi deploy lại function `vietmap` (thêm báo cáo trạm thu phí). File làm 4 việc: (1) ảnh chứng từ lưu vị trí GPS lúc chụp, tài khoản Lái xe phải bật vị trí mới lưu được ảnh; (2) đơn / điểm trả chỉ **Hoàn thành khi có ảnh biên bản** giao nhận (đơn cũ chỉ có ảnh bill sẽ về Chưa hoàn thành); (3) bảng `order_trips` lưu giờ bắt đầu / kết thúc, km có hàng, km rỗng, km về bãi, thời gian chờ ở kho của từng chuyến (ghép đơn với GPS Vietmap và vị trí lúc chụp biên bản); (4) loại phiếu chi mới **Phí cầu đường** (bắt buộc chọn xe). Điểm lấy hàng là các lần xe dừng trên 15 phút sau khi xong chuyến trước (hoặc rời bãi) và trước điểm trả đầu, 1 hoặc nhiều điểm (cột `pickups`); chuyến đầu ngày không có lần dừng như vậy thì coi là hàng xếp từ đêm (chỗ xe đỗ qua đêm); dừng vào giờ trưa hoặc hơn 2 điểm thì báo Cần kiểm tra để văn phòng bấm nút sửa ở cột Lấy hàng chọn lại (lưu ở cột `pickup_manual`, không bị ghi đè khi tính lại); không thấy thì đơn báo Thiếu điểm lấy hàng. Toạ độ bãi xe và các ngưỡng nằm trong `lib/trips.js`.
3zb. **Quản trị điều hành — giai đoạn 3** (menu **Quản trị**: Bảng điều hành, Kế hoạch & ngân sách, Kiểm soát nội bộ chỉ Admin; Trung tâm cảnh báo mọi vai trò văn phòng): chạy `supabase/quan-tri.sql` SAU `expenses.sql`, `collections.sql`, `cham-cong.sql`, `lai-lo.sql`, `roles.sql` (và `chuyen-xe.sql` nếu có; đã có ở cuối `schema.sql` bản hiện tại). File tạo: `mgmt_settings` (ngưỡng duyệt chi, mặc định 2.000.000 đ — từ ngưỡng trở lên chỉ Admin duyệt; trừ Admin, không ai tự duyệt phiếu do mình lập; database chặn); `audit_log` (nhật ký thêm / sửa / xoá do trigger tự ghi, chỉ Admin xem, không ai sửa được); `period_locks` (khoá sổ tháng: trigger chặn thêm / sửa / xoá số liệu tiền của tháng đã khoá trên phiếu chi, phiếu thu, đơn hàng, sao kê, lương, chấm công, khấu hao, lãi vay; Admin mở khoá được, có ghi nhật ký); cột `customers.credit_limit` (hạn mức nợ, chỉ Admin đặt, cảnh báo khi tạo đơn) và hàm tuổi nợ `receivable_aging` (dưới 30 / 30–60 / trên 60 ngày, tab Tuổi nợ ở trang Khách hàng); `plan_targets` và cột `vehicles.fuel_norm` (kế hoạch doanh thu, ngân sách chi phí, định mức dầu); `tasks` (giao việc từ Trung tâm cảnh báo); các hàm `mgmt_vehicle_month`, `mgmt_overhead_month`, `mgmt_bank_balances` cho Bảng điều hành (chi phí chung chia cho xe theo km chạy). Nếu sau này chạy lại `expenses.sql`, `collections.sql` hay `cham-cong.sql` thì chạy lại `quan-tri.sql` rồi `roles.sql`.
3zc. **Tiền thực tế qua trạm thu phí** (menu Tài chính → Đối chiếu cầu đường, bấm "Chi tiết" của từng đơn; Admin, Kế toán nhập, Điều phối xem): chạy `supabase/qua-tram.sql` SAU `roles.sql` (và sau `quan-tri.sql` nếu có, để được ghi nhật ký; đã có ở cuối `schema.sql` bản hiện tại), rồi deploy lại function `vietmap`. File tạo bảng `toll_passes`: mỗi lần qua trạm Vietmap ghi nhận (khoá "<mã xe Vietmap>|<giờ vào trạm>") kèm số tiền thực tế bị trừ do người dùng nhập và đơn hàng người dùng chọn (bỏ trống thì hệ thống tự gán theo giờ chạy chuyến ở trang Chuyến xe, hoặc theo đơn duy nhất của xe trong ngày). Giá Vietmap báo về chỉ để tham khảo. Đơn có lần qua trạm mà không nhập phí cầu đường bị báo "chưa khớp Vietmap".
3zd. **Quyền đơn hàng** (12/2026, xem `docs/spec/don-hang.md`): Kế toán chỉ xem đơn (không thêm, không sửa); Điều phối được thêm và sửa đơn; xoá đơn vẫn chỉ Admin. Chạy `supabase/quyen-don-hang.sql` SAU `roles.sql` (đã có trong `roles.sql` và `schema.sql` bản hiện tại).
3ze. **Thu tiền theo từng đơn con** (12/2026, xem `docs/spec/thu-tien.md`): phiếu Thu gắn tiền vào từng đơn con (điểm trả) của đơn nhiều điểm; trang Đơn hàng, Thu tiền, Khách hàng → Chi tiết hiện đã thu theo đơn con. Chạy `supabase/thu-theo-don-con.sql` SAU `collections.sql`, `multi-stop.sql`, `reconcile.sql` (đã có ở cuối `schema.sql` bản hiện tại). File tự gắn đơn con cho các khoản Thu cũ và in ra danh sách phiếu đã tự chia để kiểm tra. **Phải chạy trước khi deploy** code bản này. Chạy lại `collections.sql` hoặc `reconcile.sql` thì phải chạy lại file này.
3zg. **Khoá cứng sao kê ngân hàng** (12/2026, `docs/spec/ngan-hang.md` REQ-20, REQ-25, REQ-06): không ai (kể cả Admin) sửa hay xoá được dòng sao kê, chỉ được gán / bỏ khách hàng; tài khoản ngân hàng đã có giao dịch không xoá được; người tải sao kê do database tự ghi. Chạy `supabase/khoa-sao-ke.sql` SAU `bank.sql` và `roles.sql` (đã có ở cuối `schema.sql` bản hiện tại; `roles.sql` bản hiện tại không còn quyền xoá sao kê). Tải nhầm file: `docs/runbook.md` mục 12. Bỏ khoá: `audit/hoan-tac-khoa-sao-ke.sql`.
3zh. **Nhật ký cho lần đổ dầu** (12/2026, TECH_DEBT TD-03): chạy `supabase/nhat-ky-do-dau.sql` SAU `do-dau.sql` và `quan-tri.sql` (đã có trong `quan-tri.sql` và `schema.sql` bản hiện tại).
3zi. **Khôi phục bản ghi xoá nhầm** (12/2026, TD-04, `docs/runbook.md` mục 8): Admin bấm "Khôi phục" ở dòng nhật ký "Xoá" (Quản trị → Kiểm soát nội bộ → Nhật ký thao tác). Chạy `supabase/khoi-phuc-ban-ghi.sql` SAU `quan-tri.sql` và `roles.sql` (đã có ở cuối `schema.sql` bản hiện tại).
3zj. **Sao lưu database mỗi đêm và diễn tập khôi phục mỗi tuần** (12/2026, `docs/runbook.md` mục 11): workflow `.github/workflows/backup.yml` và `restore-test.yml`, cần 2 GitHub Secrets `SUPABASE_DB_URL` (chuỗi kết nối Session pooler, có mật khẩu database) và `BACKUP_PASSPHRASE` (cụm mật khẩu khoá file sao lưu — cất ở nơi khác ngoài GitHub).
3zk. **Kiểm tra database thật mỗi tuần** (12/2026, `docs/runbook.md` mục 6, `docs/kien-truc.md` mục 7): workflow `.github/workflows/db-check.yml` CHỈ ĐỌC database thật để (1) đối chiếu với `supabase/schema.sql` — báo đỏ nếu quên chạy file SQL, (2) đo thời gian các truy vấn nặng. Dùng chung Secret `SUPABASE_DB_URL`. Nên bấm chạy tay sau mỗi lần chạy file SQL trên Supabase.
4. **Tạo tài khoản nhân viên:** sau khi chạy `simple-users.sql` và `roles.sql` (mục 3g, 3o), Admin tạo tài khoản ngay trên website ở **Nhân viên → Tài khoản** (họ tên, tên đăng nhập, mật khẩu, **vai trò**). Có 5 vai trò, quyền khác nhau — xem `supabase/roles.sql` (đầu file) và `docs/GLOSSARY.md` mục 1. Không cần tạo ở Supabase → Authentication.
5. **Project Settings → API**: copy *Project URL* và *anon public key* vào `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`.env.local` khi chạy thử, GitHub *Variables* khi deploy).

**Mặc định đã có sẵn trong mã** (`lib/supabase.js`): website luôn kết nối được dù GitHub Variables thiếu `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Hai biến này chỉ cần đặt khi muốn đổi sang dự án Supabase khác.

Lưu ý: anon key là khoá công khai theo thiết kế của Supabase, an toàn nhờ bước 2 và 3. **Không** dùng `service_role` key trong dự án này. Nên bật sao lưu dữ liệu trong Supabase khi dùng thật.

## Đẩy lên GitHub

```bash
git init
git add .
git commit -m "Khởi tạo website Thống Nhất Logistic"
git branch -M main
git remote add origin https://github.com/<tai-khoan>/thongnhat-logistic.git
git push -u origin main
```

## Deploy lên Hostinger (tự động qua GitHub Actions + FTP)

1. Trong hPanel Hostinger: **Websites → Files → FTP Accounts**, lấy `host`, `username`, đặt/ghi nhớ `password`.
2. Trên GitHub: **Settings → Secrets and variables → Actions**
   - *Secrets:* `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`, `FTP_DIR` (thường là `/public_html/`)
   - *Variables:* `NEXT_PUBLIC_SITE_URL` (ví dụ `https://tenmien.vn`), `NEXT_PUBLIC_FORMSPREE_ID`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. Mỗi lần push lên nhánh `main`, workflow `.github/workflows/deploy.yml` chạy 5 trạm kiểm tra, rồi build và upload thư mục `out/`. Trạm nào báo lỗi thì dừng, website giữ nguyên bản đang chạy:

   | Trạm | Kiểm tra gì | Chạy thử trên máy |
   |---|---|---|
   | 1 | Mật khẩu, khoá bị lộ trong code (gitleaks, cấu hình `.gitleaks.toml`) | — (chỉ chạy trên GitHub) |
   | 2 | Thư viện có lỗ hổng bảo mật mức nghiêm trọng | `npm run check:deps` |
   | 3 | Lỗi viết code (ESLint, `eslint.config.mjs`). Chỉ lỗi mới chặn, góp ý thì không | `npm run lint` |
   | 4 | Quy tắc an toàn: không có khoá quản trị Supabase, mọi bảng có RLS + policy, bảng tiền có nhật ký (`scripts/check-arch.mjs`) | `npm run check:arch` |
   | 5 | Test phép tính và phân quyền database trên Postgres tạm (`tests/`) | `npm test` |

   Bị dừng thì GitHub gửi email "workflow failed"; mở tab **Actions** trên GitHub, bấm lượt chạy màu đỏ để xem trạm nào lỗi và lý do.

**Deploy thủ công:** chạy `npm run build`, rồi upload toàn bộ nội dung thư mục `out/` vào `public_html` bằng File Manager.

File `public/.htaccess` đã bật ép HTTPS, nén và cache. Nếu dùng bản Hostinger không chạy Apache (LiteSpeed vẫn đọc được `.htaccess`) thì không cần chỉnh thêm.
