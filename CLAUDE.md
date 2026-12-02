# Thống Nhất Logistic

Website công ty vận tải hàng hoá đường bộ nội địa, kèm khu vực quản trị nội bộ "Thống Nhất CMS" (`/nhan-vien/`).
Next.js 15 (App Router) + React 19, JavaScript thuần (không TypeScript, không Tailwind), xuất tĩnh (`output: 'export'`), dữ liệu và đăng nhập dùng Supabase.
Giao diện và nội dung đều bằng tiếng Việt.

## Lệnh

```bash
npm run dev     # http://localhost:3000 (launch.json ở thư mục cha có cấu hình "web")
npm run build   # xuất tĩnh vào out/
node scripts/gen-dark-css.mjs   # chạy lại mỗi khi sửa màu trong app/globals.css
npm test        # chạy test (Vitest) trong tests/
npm run lint        # soát lỗi code (ESLint)
npm run check:arch  # kiểm tra quy tắc an toàn (scripts/check-arch.mjs)
npm run check:deps  # kiểm tra thư viện có lỗ hổng
```

Test (`tests/`, Vitest) gồm 2 loại:
- **Phép tính thuần trong `lib/`** (không gọi Supabase), mỗi file một `tests/<ten>.test.js`: `driver.js` (thưởng lái xe), `bank.js` (đọc sao kê, khớp khách), `period.js` (kỳ báo cáo), `vehicleDue.js` (hạn giấy tờ, bảo dưỡng), `fuelCheck.js` (đối chiếu dầu), `orderForm.js` (form đơn hàng, tìm không dấu), `collectionLines.js` (dòng Thu theo đơn con), `trips.js` (chuyến xe từ GPS), `fuelRefills.js` (lần đổ dầu), `mgmt.js` + `codes.js` (ngày tháng, mã), `expenses.js` (duyệt chi, đối chiếu sao kê, thẻ tổng của trang Chi tiền), `dashboard.js` (Bảng điều hành), `profit.js` (Lãi lỗ theo xe).
- **Database** (`tests/db/`): nạp `supabase/schema.sql` vào Postgres tạm chạy trong Node (PGlite, `tests/db/pg.js`) rồi thử phân quyền theo 5 vai trò (`rls.test.js`) và kiểm tra `schema.sql` nạp được trọn vẹn, mọi bảng có RLS + policy (`schema.test.js`). Không kết nối Supabase thật; test chạy trên **`schema.sql`**, nên đổi database thì phải cập nhật `schema.sql` (như mục Database). Dữ liệu trong test luôn là dữ liệu giả.
- Sửa một hàm trong `lib/` đã có test: chạy `npm test`, và thêm hoặc sửa test nếu đổi cách tính.
- Thêm hàm tính tiền, tính ngày, tính số lượng mới: viết hàm thuần trong `lib/` và thêm test cho nó.
- Phép tính nằm trong trang (`page.js`) thì chuyển sang `lib/` rồi mới viết test, như `lib/expenses.js`, `lib/dashboard.js`, `lib/profit.js`: chỉ chuyển chỗ, không đổi cách tính.
- Thêm hay sửa quyền (RLS, trigger chặn) thì thêm phép thử vào `tests/db/rls.test.js` (đăng nhập giả bằng `as(db, userId, …)`).
- Giao diện không có test tự động: kiểm tra bằng `npm run build` và mở trang trong trình duyệt.

## Kiểm tra trước khi deploy (5 trạm trong `.github/workflows/deploy.yml`)

Trạm nào lỗi thì workflow dừng, không build, không upload. Trước khi push, chạy trên máy: `npm run lint && npm run check:arch && npm run check:deps && npm test`.

1. **Khoá bị lộ** (gitleaks, `.gitleaks.toml`): chỉ chạy trên GitHub. Nếu báo lỗi: xoá khoá khỏi code VÀ đổi khoá mới ở dịch vụ đó (khoá đã push coi như đã lộ). Khoá `sb_publishable_` được bỏ qua vì là khoá công khai.
2. **Thư viện có lỗ hổng** (`npm run check:deps`, chỉ thư viện chạy trên web, mức high / critical): nâng bản vá. Không dùng `npm audit fix --force` (có thể nâng bản lớn, hỏng web); nếu bản vá nằm trong thư viện con thì ép bản bằng `overrides` trong `package.json` (như `postcss`).
3. **Lỗi code** (`npm run lint`, `eslint.config.mjs`): chỉ lỗi (error) chặn, góp ý (warning) không chặn. Không tắt luật để cho qua; chỉ tắt luật báo nhầm và ghi lý do trong `eslint.config.mjs`.
4. **Quy tắc an toàn** (`npm run check:arch`): (a) không có khoá `service_role` / `sb_secret_` trong code; (b) bảng tạo trong `supabase/*.sql` phải có `enable row level security` và ít nhất một `create policy`; (c) bảng chạm tiền (danh sách `MONEY_TABLES` trong script) phải có trigger `zz_audit`. Thêm bảng tiền mới thì thêm vào `MONEY_TABLES` và vào danh sách trigger trong `quan-tri.sql`. Script chỉ đọc file SQL trong repo, không biết file đã chạy trong Supabase hay chưa.
5. **Test** (`npm test`): phép tính trong `lib/` và phân quyền database trên Postgres tạm (khoảng 2–3 giây).

## Quy tắc của chủ dự án

- **Chỉ làm và kiểm tra giao diện máy tính (desktop).** Không thêm hay kiểm tra giao diện điện thoại, nhưng cũng không xoá các style mobile đang có. Ngoại lệ: `components/staff/DriverApp.js` là app lái xe chỉ dùng trên điện thoại, cần hỏi trước khi bỏ qua bước kiểm tra trên điện thoại.
- Chữ trên giao diện và thông báo commit viết bằng tiếng Việt.
- Push lên `main` sẽ tự deploy lên Hostinger, nên chỉ commit và push khi được yêu cầu. Workflow deploy chạy 5 trạm kiểm tra trước khi build (xem mục "Kiểm tra trước khi deploy"): có trạm lỗi thì không deploy, nên chạy các lệnh kiểm tra trên máy trước khi push.

## Quy trình làm tính năng

Áp dụng cho tính năng mới hoặc thay đổi lớn (từ khoảng 2 file trở lên, hoặc có đổi database). Sửa nhỏ như đổi chữ, đổi màu, sửa một lỗi rõ ràng thì làm luôn, không cần các bước này.

0. **Spec có sẵn:** `docs/spec/<muc>.md` (hiện có: `don-hang.md`, `thu-tien.md`, `chi-tien.md`, `ngan-hang.md`, `lai-lo.md`) ghi các REQ đã chốt của từng mục. Sửa mục nào có spec thì đọc spec trước, và cập nhật spec sau khi sửa.
1. **Trước khi code:** liệt kê lại yêu cầu thành danh sách `REQ-01`, `REQ-02`…, mỗi dòng kèm điều kiện để coi là "xong". Chỗ nào chưa rõ thì hỏi, không tự đoán. Chờ chủ dự án duyệt danh sách rồi mới code.
2. **Làm từng mục một.** Không gộp nhiều mục CMS vào một lần sửa. Xong và được kiểm tra mục này rồi mới sang mục khác.
3. **Sau khi code:** lập bảng đối chiếu `REQ | Trạng thái (✓ / ✗ / một phần) | File xử lý | Ghi chú`, rồi liệt kê riêng mọi phần chưa làm hoặc làm thiếu. Không bỏ qua phần nào.

### Tiêu chuẩn "xong" cho mọi tính năng

- [ ] **Báo lỗi:** mọi lệnh gọi Supabase (đọc, thêm, sửa, xoá, upload) đều kiểm tra `error`. Khi lỗi thì hiện thông báo tiếng Việt cho người dùng (`Không lưu được: …`) và không cập nhật giao diện như thể đã thành công. Không để `catch {}` rỗng, trừ khi đọc/ghi `localStorage`.
- [ ] **Kiểm tra dữ liệu nhập:** trường bắt buộc không được trống (dùng `.trim()`), số tiền và số lượng phải là số hợp lệ, ngày phải hợp lệ. Báo lỗi ngay trên form, không gửi lên database.
- [ ] **Phân quyền:** nếu tính năng mới cần quyền, sửa cả `Role.js` và `roles.sql` (xem mục Phân quyền).
- [ ] **Test và build:** `npm test` đạt hết, `npm run build` chạy không lỗi.
- [ ] **Kiểm tra trên trình duyệt:** mở trang trên giao diện máy tính và thử thao tác chính, cả trường hợp lỗi.
- [ ] **Tài liệu:** có đổi database thì làm theo mục Database (file SQL mới, `schema.sql`, README). Có thêm mục CMS mới thì cập nhật mục Cấu trúc trong file này.

## Dùng AI để sửa code

Phân loại trước khi làm, theo phần **rủi ro cao nhất** mà thay đổi chạm tới:

| Mức | Gồm | Bắt buộc thêm |
|---|---|---|
| 1. Thường | Website công khai, chữ, màu, bố cục, trang chỉ xem không có tiền (Định vị, Kế hoạch chạy xe, Hồ sơ xe…) | Tiêu chuẩn "xong" ở trên |
| 2. Chạm tiền | Đơn hàng (cước, phí), Thu tiền, Chi tiền, Ngân hàng, Lãi lỗ, Chấm công & lương, Đối chiếu dầu / cầu đường, Bảng điều hành, khoá sổ, hạn mức | Thêm: đọc spec `docs/spec/<muc>.md` trước và cập nhật sau; mọi phép tính tiền là hàm thuần trong `lib/` **có test**; sau khi code xong, làm **một lượt soát bảo mật riêng** (đóng vai người muốn gian lận / xem trộm: gọi API trực tiếp, đổi `id`, dùng vai trò thấp hơn) và ghi kết quả vào bảng đối chiếu |
| 3. Phân quyền và đăng nhập | `roles.sql`, `Role.js`, policy RLS, Storage policy, hàm `security definer`, `simple-users.sql`, Edge Function | Như mức 2, và: liệt kê bảng "vai trò × thao tác được / không được" trước khi sửa để chủ dự án duyệt; mọi thay đổi policy có file SQL đảo ngược kèm theo (mẫu: `audit/hoan-tac-va-bao-mat.sql`) |

Luôn áp dụng:
- **Không tự viết** cơ chế đăng nhập, cấp / kiểm tra token, mã hoá: dùng Supabase Auth và thư viện có sẵn.
- Kiểm tra quyền ở database (RLS), không chỉ ở giao diện. Mọi truy vấn dữ liệu theo người (Kinh doanh, Lái xe) phải lọc trong policy, không tin `id` gửi từ trình duyệt.
- Không đưa khoá, mật khẩu vào code; không ghép chuỗi để tạo câu SQL trong hàm SQL (dùng `format('%I', …)` / tham số).
- **Không dán dữ liệu thật** (tên, SĐT khách, số tiền, số tài khoản, sao kê, ảnh giấy tờ) vào AI. Cần ví dụ thì dùng dữ liệu giả.
- Người duyệt (chủ dự án) phải giải thích lại được thay đổi làm gì trước khi push. Không hiểu thì hỏi lại, không push.
- Không sinh code "cho đủ" mà không dùng; không sinh nhiều mục cùng lúc vượt quá khả năng đọc lại.
- Quyết định kiến trúc mới (đổi dịch vụ, đổi cách deploy, đổi cách phân quyền, thêm ngôn ngữ / framework) → viết ADR mới trong `docs/adr/`.

## Tài liệu hệ thống (`docs/`)

- `docs/kien-truc.md` — tổng quan: các bên liên quan, ràng buộc, 5 góc nhìn. `docs/c4.md` — sơ đồ hệ thống (Mermaid).
- `docs/adr/` — hồ sơ quyết định kiến trúc (không sửa ADR cũ, viết ADR mới để thay).
- `docs/GLOSSARY.md` — từ điển thuật ngữ. `docs/runbook.md` — sổ tay vận hành và xử lý sự cố. `docs/ban-giao.md` — dịch vụ, tài khoản (không ghi mật khẩu), danh sách bàn giao.
- `docs/spec/<muc>.md` — REQ đã chốt của từng mục CMS. `TECH_DEBT.md` — việc còn nợ, có hạn.
- Sửa code làm thay đổi điều tài liệu đang mô tả (thêm mục CMS, thêm bảng, thêm dịch vụ ngoài, đổi deploy, đổi quyền) → sửa tài liệu tương ứng **trong cùng commit**.

## Cấu trúc

- `app/` — website công khai: `page.js` (trang chủ), `dich-vu`, `tinh-cuoc`, `bao-gia`, `ve-chung-toi`, `tin-tuc`, `tuyen-dung`, `lien-he`, `cai-app`.
- `app/nhan-vien/` — CMS nội bộ, mỗi mục là một thư mục (`page.js` có `'use client'` và `layout.js` đặt tiêu đề):
  `don-hang` (đơn hàng), `khach-hang`, `thu-tien`, `chi-tien`, `ngan-hang` (sao kê), `xe`, `ke-hoach` (lịch chạy xe), `lai-xe`, `tai-khoan`, `ca-nhan`.
- `components/staff/` — thành phần của CMS. Khung chung và menu trái nằm trong `StaffShell.js`; phân quyền (`roleLabel`, `canView`, `useRole`) nằm trong `Role.js`. Các thành phần dùng lại nhiều: `Modal`, `RowActions` (nút ⋯ / thùng rác), `MoneyInput`, `DropZone` (riêng `DateInput` nằm ở `components/`).
- `components/` — thành phần của website công khai (`Header`, `Footer`, `PageHero`, `FareCalculator`, `QuoteForm`, `TripTicket`…).
- `lib/site.js` — thông tin công ty, dịch vụ, đội xe, bảng giá cước. `lib/supabase.js` — client Supabase (khoá công khai mặc định) và các nhãn danh mục.
- `content/posts/*.md` — bài tin tức (frontmatter: title, date, category, excerpt). Workflow `news.yml` tự thêm tin từ RSS (`scripts/fetch-news.mjs`).
- `supabase/*.sql` — các bước thay đổi database. Người dùng tự chạy chúng trong Supabase SQL Editor; thứ tự chạy ghi trong README.md, mục 3b–3t.

## Phân quyền

5 vai trò: `staff` = Admin, `sales` = Nhân viên kinh doanh, `accountant` = Kế toán, `dispatcher` = Điều phối xe, `driver` = Lái xe.
Quyền đơn hàng: xem `docs/spec/don-hang.md` (REQ-01 đến REQ-04). Trong SQL, ai được thêm / sửa đơn nằm ở hàm `can_edit_order()`.
Quyền được kiểm tra ở 2 nơi: giao diện (`components/staff/Role.js`) và RLS trong database (`supabase/roles.sql`). Khi thêm hay sửa quyền, sửa cả hai nơi.

## Database

- Bảng mới luôn phải bật RLS và có policy. Không bao giờ dùng khoá `service_role` / `sb_secret_`.
- Khi đổi schema: tạo một file `supabase/<ten>.sql` mới, viết sao cho chạy lại nhiều lần vẫn an toàn (`if not exists`…). Cập nhật cả `schema.sql`, thêm một mục vào README, rồi báo người dùng tự chạy file đó.
- Nếu chạy lại file SQL cũ, `roles.sql` phải được chạy lại cuối cùng.
- **Sao lưu:** `.github/workflows/backup.yml` (mỗi đêm, khoá file bằng `BACKUP_PASSPHRASE`) và `restore-test.yml` (diễn tập khôi phục mỗi tuần vào Postgres tạm), script ở `scripts/backup/`. Thêm schema mới ngoài `public` hoặc bảng cần sao lưu ngoài `public` / `auth.users` thì sửa `scripts/backup/dump.sh` và `counts.sql`. Cách khôi phục thật: `docs/runbook.md` mục 11.
- **Kiểm tra database thật:** `.github/workflows/db-check.yml` (mỗi thứ Hai, chỉ đọc): đối chiếu database thật với `schema.sql` (`scripts/db-check/`) và đo hiệu năng (`scripts/perf/queries.mjs` — thêm trang / báo cáo nặng mới thì thêm truy vấn vào đây; `tests/db/perf.test.js` kiểm tra cú pháp). Vì đối chiếu dựa trên `schema.sql`, mọi thay đổi database phải có trong `schema.sql`.

## CSS

- Toàn bộ style nằm trong `app/globals.css` (~96 KB). Dùng Grep tìm đúng selector rồi đọc theo khoảng dòng, không đọc cả file.
- Khu vực CMS nằm trong `.admin`. `app/theme-dark.css` là file được SINH ra, không sửa tay.

## Giao diện CMS: dùng cái có sẵn, không tự chế

- **Ưu tiên thành phần có sẵn:** `Modal`, `RowActions`, `MoneyInput`, `DropZone`, `TypePicker` (trong `components/staff/`), `DateInput` (trong `components/`). Không viết lại hộp thoại, ô nhập tiền, ô chọn ngày… theo kiểu riêng.
- **Dùng class có sẵn trong `globals.css`**, ví dụ:
  - nút: `btn`, `btn-primary`, `btn-outline`, `sm`, `link-btn`
  - bảng: `table-wrap` + `staff-table`, ô số `num`, `nowrap`
  - form: `form`, `field`, `grid-2`, `modal-actions`, chữ lỗi `err`
  - thẻ số liệu: `kpis` > `kpi` (`kpi-icon`, `kpi-label`, `kpi-value`, `kpi-sub`)
  - chữ phụ: `muted`, `small`; nhãn: `pill`; đầu trang: `staff-head`; chọn kỳ: `period-bar`, `seg`
- **Làm theo trang mẫu:** trước khi làm trang hay form mới, tìm một trang CMS đã có cùng kiểu (danh sách + form sửa, trang chi tiết, trang báo cáo) và làm theo cấu trúc, class của trang đó.
- **Class tiện ích** (cuối `globals.css`, có `!important` để thay đúng style viết trực tiếp): tiêu đề trang `page-title`; cỡ chữ `fs-18`, `fs-14`; khoảng cách `m0`, `mt0`, `mt16`, `mt18`, `mb4`, `mb10`, `mb14`, `mb16`, `m-t6`, `m-t8`, `m-x12` (3 class cuối đặt cả 4 phía), `ml-auto`, `mr-auto`, `p24`; căn `ta-c`, `ta-r`, `jc-start`; hiển thị `d-block`, `d-flex`, `d-grid`, `gap8`, `gap12`, `gap18`, `cols-4` (lưới 4 cột), `ws-nowrap`; màu chữ `c-ok`, `c-err`, `c-muted`, `c-gold`.
- **Không viết style trực tiếp** (`style={{…}}`) và không đặt class mới khi đã có class tương đương. Giá trị thay đổi theo dữ liệu thì đổi class theo điều kiện (`className={x ? 'c-gold' : 'c-muted'}`); chỉ dùng `style` khi giá trị là số tính ra (độ rộng thanh %, toạ độ). Còn khoảng 60 chỗ `style={{…}}` cũ chỉ dùng một lần: sửa tới file nào thì đổi sang class. Nếu thật sự cần kiểu mới, hỏi chủ dự án trước. Khi được đồng ý thì thêm vào `globals.css` (trong `.admin`) rồi chạy lại `gen-dark-css.mjs`.
- **Khi sửa một file đã có `style={{…}}`:** nếu tiện thì chuyển các style đó sang class trong `globals.css`.

## Tiết kiệm token

- Không đọc hay tìm trong `node_modules/`, `.next/`, `out/`, `package-lock.json` (file build rất lớn).
- Các file lớn (`globals.css` ~116 KB, `chi-tien/page.js`, `dieu-hanh/page.js` ~28 KB, `don-hang/OrderForm.js` ~24 KB): dùng Grep trước rồi đọc theo khoảng dòng.
- Một trang vượt khoảng 30 KB thì tách phần lớn (form, dòng bảng) ra file riêng cùng thư mục, như `app/nhan-vien/don-hang/` (`page.js` + `OrderForm.js` + `OrderRows.js`).
