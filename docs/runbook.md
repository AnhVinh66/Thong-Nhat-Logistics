# Sổ tay vận hành — Thống Nhất Logistic

> Phiên bản 1.0 · Ngày 01/12/2026 · Người duyệt: chủ dự án (AnhVinh66) — *chưa duyệt*
> Hướng dẫn từng bước cho việc thường gặp và khi có sự cố. Làm theo đúng thứ tự; không chắc thì dừng lại hỏi người phụ trách (xem `ban-giao.md`).
> **Không ghi mật khẩu, khoá vào file này.** Chỉ ghi chúng nằm ở đâu.

## Mục lục

1. [Deploy (đưa thay đổi lên web)](#1-deploy-đưa-thay-đổi-lên-web)
2. [Quay về bản cũ khi web lỗi](#2-quay-về-bản-cũ-khi-web-lỗi)
3. [Chạy file SQL (đổi database)](#3-chạy-file-sql-đổi-database)
4. [Một trạm kiểm tra báo đỏ](#4-một-trạm-kiểm-tra-báo-đỏ)
5. [Upload FTP lỗi](#5-upload-ftp-lỗi)
6. [Web mới deploy nhưng tính năng mới báo lỗi (quên chạy SQL)](#6-web-mới-deploy-nhưng-tính-năng-mới-báo-lỗi-quên-chạy-sql)
7. [Nhân viên không đăng nhập được / quên mật khẩu](#7-nhân-viên-không-đăng-nhập-được--quên-mật-khẩu)
8. [Lỡ xoá nhầm dữ liệu](#8-lỡ-xoá-nhầm-dữ-liệu)
9. [Định vị xe / đổ dầu / qua trạm không có dữ liệu mới](#9-định-vị-xe--đổ-dầu--qua-trạm-không-có-dữ-liệu-mới)
10. [Nghi lộ khoá hoặc mật khẩu](#10-nghi-lộ-khoá-hoặc-mật-khẩu)
11. [Sao lưu và phục hồi dữ liệu](#11-sao-lưu-và-phục-hồi-dữ-liệu)
12. [Sao kê ngân hàng bị tải sai](#12-sao-kê-ngân-hàng-bị-tải-sai)
13. [Web không truy cập được (giám sát)](#13-web-không-truy-cập-được-giám-sát-bằng-uptimerobot)
14. [Tự kiểm tra phân quyền sau khi đổi quyền](#14-tự-kiểm-tra-phân-quyền-sau-khi-đổi-quyền)

---

## 1. Deploy (đưa thay đổi lên web)

Push lên nhánh `main` = tự động deploy (`.github/workflows/deploy.yml`, ADR-0003).

1. Trên máy, chạy đủ các kiểm tra (giống 5 trạm trên GitHub, trừ trạm 1):
   ```bash
   npm run lint && npm run check:arch && npm run check:deps && npm test && npm run build
   ```
2. Có đổi database? Chạy file SQL **trước** khi push (mục 3). Nếu push trước, web mới sẽ gọi bảng / cột chưa có.
3. Commit (thông báo bằng tiếng Việt) rồi `git push`.
4. Mở GitHub → tab **Actions** → lượt chạy mới nhất. Chờ tất cả các bước xanh (thường 3–5 phút; FTP lỗi có thể tới ~15 phút).
5. Mở web, tải lại trang (Ctrl + F5), thử thao tác vừa sửa.

## 2. Quay về bản cũ khi web lỗi

Web đang chạy chỉ là file tĩnh; quay về = deploy lại code cũ.

1. Tìm commit gây lỗi: `git log --oneline -10`.
2. Tạo commit đảo ngược (không xoá lịch sử):
   ```bash
   git revert <mã-commit>        # commit gộp nhánh (merge) thì thêm: -m 1
   git push
   ```
3. Chờ deploy xong (mục 1, bước 4–5).
4. **Nếu commit lỗi có đổi database:** `git revert` **không** đảo database. Phải viết file SQL đảo ngược riêng (ví dụ `audit/hoan-tac-va-bao-mat.sql` là mẫu đảo bản vá bảo mật) và chạy trong SQL Editor, rồi chạy lại `roles.sql`.
5. Gấp mà GitHub Actions không chạy được: build trên máy (`npm run build`) từ code cũ (`git checkout <mã-commit-tốt>`), upload toàn bộ thư mục `out/` vào thư mục web trên Hostinger bằng File Manager; xong thì `git checkout main`.

## 3. Chạy file SQL (đổi database)

Database **không** tự cập nhật khi deploy. Người phụ trách tự chạy file SQL.

1. Supabase → dự án Thống Nhất → **SQL Editor → New query**.
2. Mở file `supabase/<ten>.sql` trong repo, copy **toàn bộ**, dán, bấm **Run**.
3. Đọc phần đầu file: dòng `CẦN CHẠY SAU …` cho biết file nào phải chạy trước.
4. **Luôn chạy lại `supabase/roles.sql` cuối cùng** sau khi chạy bất kỳ file nào khác (file khác có thể ghi đè phân quyền). Nếu file vừa chạy ghi "chạy SAU `roles.sql`" (như `va-bao-mat.sql`, `quyen-don-hang.sql`) thì chạy `roles.sql` rồi chạy lại file đó.
5. Kết quả "Success" là xong. Báo lỗi → **dừng**, chụp lại lỗi, không chạy tiếp file khác.
6. Các file đều viết để chạy lại nhiều lần vẫn an toàn.

**Dựng database mới từ đầu** (ví dụ khi phục hồi hoặc làm môi trường thử): chạy `supabase/schema.sql` (đã gộp các file), rồi `roles.sql`, rồi các file có ghi "chạy SAU `roles.sql`" trong README (mục 3u trở đi), cuối cùng tắt **Authentication → Allow new users to sign up**. Thứ tự đầy đủ: README, mục "Khu vực nhân viên".

## 4. Một trạm kiểm tra báo đỏ

GitHub gửi email "workflow failed". Web đang chạy **không** bị ảnh hưởng.

1. GitHub → **Actions** → lượt chạy màu đỏ → bấm vào bước đỏ, đọc dòng báo lỗi (tiếng Việt với trạm 4).
2. Xử lý theo trạm (chi tiết: `CLAUDE.md`, mục "Kiểm tra trước khi deploy"):

| Trạm | Ý nghĩa | Việc cần làm |
|---|---|---|
| 1. Khoá bị lộ | Có mật khẩu / khoá trong code | Xoá khỏi code **và đổi khoá mới** ở dịch vụ đó (mục 10). Khoá đã push coi như đã lộ |
| 2. Thư viện có lỗ hổng | Một thư viện vừa bị công bố lỗ hổng nghiêm trọng | Nâng bản vá; nếu là thư viện con thì dùng `overrides` trong `package.json`. **Không** dùng `npm audit fix --force` |
| 3. Lỗi code | Code có lỗi thật (biến chưa khai báo, gọi hook sai chỗ…) | Chạy `npm run lint` trên máy, sửa đúng dòng báo lỗi |
| 4. Quy tắc an toàn | Bảng thiếu RLS / policy, bảng tiền thiếu nhật ký, có khoá quản trị | Làm theo câu hướng dẫn in ra; thêm vào file SQL rồi chạy file đó trong Supabase |
| 5. Test | Một phép tính cho kết quả khác trước, hoặc phân quyền database khác bảng quyền trong spec | Chạy `npm test`, xem test nào sai; sửa code hoặc sửa test nếu cách tính / cách phân quyền đổi có chủ ý (và cập nhật spec) |

3. Sửa xong thì commit, push lại.

## 5. Upload FTP lỗi

Workflow đã tự thử lại 5 lần (nghỉ 1, 2, 3, 5 phút). Nếu cả 5 lần đều lỗi:

1. Đợi 15–30 phút (máy chủ FTP Hostinger thường tự hồi phục).
2. GitHub → Actions → lượt chạy lỗi → **Re-run all jobs**.
3. Vẫn lỗi: vào hPanel Hostinger kiểm tra tài khoản FTP còn hoạt động, mật khẩu có bị đổi không. Đổi mật khẩu FTP thì cập nhật `FTP_PASSWORD` trong GitHub → Settings → Secrets and variables → Actions.
4. Gấp: upload tay (mục 2, bước 5).

## 6. Web mới deploy nhưng tính năng mới báo lỗi (quên chạy SQL)

Dấu hiệu: thông báo lỗi kiểu "column … does not exist", "function … does not exist", "relation … does not exist", hoặc "Không lưu được: …" ngay sau khi deploy.

1. Xem commit vừa deploy có file `supabase/*.sql` mới không (`git show --stat HEAD`).
2. Chạy file đó theo mục 3 (nhớ chạy `roles.sql` đúng thứ tự).
3. Tải lại trang, thử lại.
4. Bấm chạy tay workflow **"Kiểm tra database thật"** (GitHub → Actions): phần Đối chiếu liệt kê mọi đối tượng database thật còn thiếu và file SQL nên chạy.
5. Các file mới cần đảm bảo đã chạy: `va-bao-mat.sql`, `quyen-don-hang.sql`, `thu-theo-don-con.sql`, `khoa-sao-ke.sql`, `nhat-ky-do-dau.sql`, `khoi-phuc-ban-ghi.sql`.

## 7. Nhân viên không đăng nhập được / quên mật khẩu

1. Admin vào CMS → **Hệ thống → Tài khoản**, tìm người dùng, đặt lại mật khẩu (hoặc Supabase → Authentication → Users).
2. Tên đăng nhập không có `@`: hệ thống tự ghép `@thongnhat.local`; người dùng chỉ gõ phần tên.
3. Đăng nhập được nhưng không thấy mục nào: kiểm tra vai trò của tài khoản trong trang Tài khoản.
4. Nhân viên nghỉ việc: đổi vai trò / xoá tài khoản ngay trong ngày (xem `ban-giao.md`, mục quyền truy cập).

## 8. Lỡ xoá nhầm dữ liệu

Xoá trong CMS là xoá thật (riêng **sao kê ngân hàng không xoá được** — xem mục 12), nhưng **nhật ký thao tác** giữ lại toàn bộ dữ liệu cũ của các bảng quan trọng (ADR-0006).

1. Admin vào **Quản trị → Kiểm soát nội bộ → Nhật ký thao tác**, lọc "Xoá", tìm dòng của bản ghi (theo mã `DH…`, `PT…`, `PC…`, tên khách…).
2. Bấm **Khôi phục** ở dòng đó (`supabase/khoi-phuc-ban-ghi.sql`). Database chèn lại đúng bản ghi cũ (giữ id, mã, số liệu) và ghi nhật ký "Thêm" với tên Admin.
   - Khôi phục được: khách hàng, đơn hàng, điểm trả, phiếu Thu, phân bổ Thu, phiếu Chi, xe, tài khoản ngân hàng, lần đổ dầu.
   - **Phiếu chi** khôi phục về **Chờ duyệt**, phải duyệt lại.
   - Bản ghi phụ thuộc bản ghi khác thì khôi phục **bản ghi cha trước**: khách → đơn → điểm trả → phiếu Thu → phân bổ Thu. Thiếu cha thì hệ thống báo, không chèn.
   - Đã khôi phục rồi thì hệ thống báo, không chèn trùng.
   - Ảnh chứng từ đã xoá **không** khôi phục được.
3. Tháng đã khoá sổ thì hệ thống chặn: Admin mở khoá tháng đó, khôi phục, rồi khoá lại.
4. Loại dữ liệu không có nút Khôi phục (lương, khấu hao, kế hoạch…): khôi phục bằng tay trong SQL Editor — **chỉ người hiểu SQL làm** — theo dữ liệu cũ ở cột `old_data` của dòng nhật ký.
5. Xoá nhầm diện rộng hoặc database hỏng: dùng bản sao lưu (mục 11).

## 9. Định vị xe / đổ dầu / qua trạm không có dữ liệu mới

1. Mở trang **Định vị xe**. Báo lỗi quyền → tài khoản không phải Admin / Kế toán / Điều phối.
2. Báo lỗi kết nối Vietmap → Supabase → **Edge Functions → vietmap → Logs** xem lỗi.
3. Lỗi khoá (401 / 403 từ Vietmap): khoá Vietmap hết hạn hoặc bị đổi → cập nhật `VIETMAP_API_KEY` trong Supabase → Edge Functions → Secrets.
4. Mới deploy lại function mà mọi người đều bị từ chối: kiểm tra đã **tắt** "Verify JWT with legacy secret" (ghi ở đầu `supabase/functions/vietmap/index.ts`).
5. Vietmap ngừng dịch vụ: các mục khác của CMS vẫn chạy bình thường; nhập phiếu chi dầu và tiền qua trạm bằng tay.

## 10. Nghi lộ khoá hoặc mật khẩu

Làm ngay, theo thứ tự:

| Khoá / mật khẩu | Đổi ở đâu | Sau khi đổi |
|---|---|---|
| Mật khẩu FTP Hostinger | hPanel → FTP Accounts | Cập nhật `FTP_PASSWORD` trong GitHub Secrets |
| Khoá Vietmap | Trang quản trị Vietmap | Cập nhật `VIETMAP_API_KEY` trong Supabase Edge Functions → Secrets |
| Khoá Google Maps | Google Cloud Console → Credentials (giới hạn theo tên miền) | Cập nhật `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` trong GitHub Variables, deploy lại |
| Khoá quản trị Supabase (`service_role` / `sb_secret_`) — dự án không dùng, nếu lỡ lộ | Supabase → Project Settings → API → tạo khoá mới, thu hồi khoá cũ | Không cần sửa code |
| Mật khẩu tài khoản Supabase / GitHub / Hostinger của người phụ trách | Trang cài đặt tài khoản từng dịch vụ | Bật xác thực 2 lớp nếu chưa bật |
| Mật khẩu nhân viên | CMS → Tài khoản | Báo nhân viên đăng nhập lại |

Khoá công khai `sb_publishable_…` **không** cần đổi (vốn công khai). Xong thì kiểm tra nhật ký thao tác xem có thao tác lạ không.

## 11. Sao lưu và phục hồi dữ liệu

### 11.1. Sao lưu tự động (đã có)

- Workflow **"Sao lưu database"** (`.github/workflows/backup.yml`) chạy **mỗi đêm 02:00** (giờ Việt Nam): xuất toàn bộ bảng dữ liệu (`public`) và tài khoản đăng nhập (`auth.users`, `auth.identities`), ghi số dòng từng bảng, **khoá file bằng cụm mật khẩu**, cất làm file đính kèm của lượt chạy, **giữ 90 ngày**. Gói Supabase Free không có bản sao lưu tải về được, nên đây là bản sao lưu duy nhất.
- Workflow **"Diễn tập khôi phục"** (`.github/workflows/restore-test.yml`) chạy **mỗi Chủ nhật 03:00**: lấy bản mới nhất, mở khoá, khôi phục vào một database Postgres trống tạm trên máy GitHub, đối chiếu số dòng từng bảng. Đỏ = bản sao lưu có vấn đề, xem ngay.
- **Không có trong bản sao lưu:** ảnh chứng từ (Supabase Storage — TECH_DEBT TD-33), cài đặt dự án Supabase (tắt đăng ký, Edge Function `vietmap` và khoá của nó), cài đặt GitHub / Hostinger.
- Cần 2 GitHub Secrets: `SUPABASE_DB_URL` (chuỗi kết nối **Session pooler** có mật khẩu database: Supabase → Connect → Session pooler), `BACKUP_PASSPHRASE` (cụm mật khẩu khoá file). **Cụm mật khẩu phải được cất ở nơi khác ngoài GitHub** (trình quản lý mật khẩu của công ty): mất là không mở được bản sao lưu nào. Đổi mật khẩu database thì cập nhật `SUPABASE_DB_URL`.

### 11.2. Sao lưu ngay (trước việc lớn)

Trước khi chạy file SQL lớn, xoá / sửa hàng loạt, hoặc nâng cấp: GitHub → **Actions → Sao lưu database → Run workflow**, chờ xanh (2–5 phút).

### 11.3. Khi bản sao lưu báo đỏ

| Báo đỏ ở | Nguyên nhân thường gặp | Làm gì |
|---|---|---|
| Sao lưu → "Kiểm tra Secrets" | Chưa tạo / tạo sai tên Secrets | Tạo đúng 2 Secrets ở 11.1 |
| Sao lưu → "Xuất database" | Sai mật khẩu database, sai chuỗi kết nối, Supabase bị tạm dừng | Kiểm tra lại `SUPABASE_DB_URL` (phải là Session pooler, cổng 5432); Supabase Free tạm dừng dự án không dùng 7 ngày — mở dashboard để bật lại |
| Diễn tập → "Mở khoá" | `BACKUP_PASSPHRASE` đã đổi so với lúc sao lưu | Dùng đúng cụm mật khẩu cũ cho các bản cũ |
| Diễn tập → "Đối chiếu số dòng" | Bảng lệch số dòng | Xem bảng kết quả ở trang tóm tắt lượt chạy. Lệch vài dòng ở bảng nhật ký / đổ dầu có thể do có người thao tác đúng lúc sao lưu: chạy lại sao lưu rồi diễn tập. Thiếu hẳn bảng hoặc lệch nhiều: báo người phụ trách ngay |

### 11.4. Khôi phục thật (database hỏng / mất dữ liệu diện rộng)

> Ước tính: 1–2 giờ, trong đó khôi phục dữ liệu vài phút. Chủ doanh nghiệp quyết định trước khi làm. Trong lúc khôi phục, báo nhân viên **ngừng nhập liệu**.

1. **Chọn bản sao lưu:** GitHub → Actions → Sao lưu database → chọn lượt chạy (thường là bản gần nhất **trước** sự cố) → phần **Artifacts** → tải file `tn-db-YYYYMMDD-HHMM` (file `.zip` chứa `.tar.gz.gpg`).
2. **Mở khoá** trên máy có cài GnuPG và Postgres 17 (hoặc nhờ người phụ trách):
   ```bash
   unzip tn-db-*.zip
   gpg -d tn-db-*.tar.gz.gpg | tar -xzf - -C ./khoi-phuc     # hỏi cụm mật khẩu BACKUP_PASSPHRASE
   cat ./khoi-phuc/info.txt ./khoi-phuc/counts.txt
   ```
3. **Chuẩn bị database đích** — chọn MỘT:
   - (khuyến nghị) **Dự án Supabase mới** (gói Free cho phép 2 dự án; nếu đã đủ 2 thì tạm dừng dự án hỏng hoặc dùng tài khoản khác). Lấy chuỗi kết nối Session pooler của dự án mới.
   - Hoặc dự án hiện tại sau khi đã chắc chắn dữ liệu hiện có hỏng hết (xoá schema `public` cũ: chỉ người phụ trách làm).
4. **Khôi phục dữ liệu** (KHÔNG dùng `--stubs` trên Supabase — Supabase đã có sẵn auth, storage…):
   ```bash
   bash scripts/backup/restore.sh "<chuỗi kết nối database đích>" ./khoi-phuc
   bash scripts/backup/verify.sh "<chuỗi kết nối database đích>" ./khoi-phuc    # phải ra "ĐẠT"
   ```
   Lỗi kiểu "already exists" ở phần tài khoản (`auth`) trên Supabase là bình thường; kết quả thật xem ở bước `verify.sh`.
5. **Hoàn thiện dự án Supabase mới** (nếu dùng dự án mới):
   - Chạy lại `supabase/roles.sql`, rồi các file có ghi "chạy SAU roles.sql" trong README (để có lại quyền trên Storage — kho ảnh — và các hàm).
   - Tạo lại các bucket ảnh nếu chưa có (`delivery-docs`, `collection-bills`, `expense-docs`, `avatars` — chạy lại các file SQL tạo bucket theo README); ảnh cũ không có trong bản sao lưu.
   - Authentication → **tắt "Allow new users to sign up"**.
   - Edge Functions → tạo lại hàm `vietmap` (dán `supabase/functions/vietmap/index.ts`), Secrets `VIETMAP_API_KEY`, tắt "Verify JWT with legacy secret".
   - Đổi khoá công khai mặc định trong `lib/supabase.js` (hoặc GitHub Variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) sang dự án mới, deploy lại; cập nhật `SUPABASE_DB_URL`.
6. **Kiểm tra:** đăng nhập bằng 1 tài khoản mỗi vai trò, mở Đơn hàng, Thu tiền, Chi tiền, Ngân hàng, đối chiếu vài số liệu với `counts.txt` và với giấy tờ gần nhất. Báo nhân viên nhập lại phần phát sinh sau thời điểm sao lưu.
7. Ghi biên bản sự cố (thời điểm hỏng, bản sao lưu dùng, dữ liệu mất bao lâu) và cập nhật mục này nếu có bước sai.

### 11.5. Diễn tập có biên bản

Mỗi quý (hoặc sau khi đổi cách sao lưu): chạy tay "Sao lưu database" rồi "Diễn tập khôi phục", chép kết quả trang tóm tắt vào `docs/bien-ban-dien-tap-phuc-hoi.md`, người phụ trách và chủ doanh nghiệp ký.

## 12. Sao kê ngân hàng bị tải sai

Từ `supabase/khoa-sao-ke.sql`, dòng sao kê là **dữ liệu gốc**: không ai (kể cả Admin, kể cả trong SQL Editor) sửa hay xoá được, chỉ được gán / bỏ khách hàng. Tài khoản ngân hàng đã có giao dịch cũng không xoá được.

1. **Gán nhầm khách hàng:** sửa bình thường trên trang Ngân hàng → giao dịch → gán lại khách.
2. **Tải trùng file / tải lại:** không sao, hệ thống tự bỏ dòng đã có.
3. **Tải nhầm file sang tài khoản khác, hoặc file sai số liệu:** đây là trường hợp duy nhất cần mở khoá.
   1. Báo chủ doanh nghiệp, ghi lại: file nào, tài khoản nào, ngày giờ tải, ai tải (cột người tải trên dòng sao kê).
   2. Người có quyền chủ dự án Supabase vào **SQL Editor**, chạy **trong một lần** (mở khoá → xử lý → khoá lại), ví dụ:
      ```sql
      begin;
      alter table public.bank_transactions disable trigger a1_guard;
      -- Xem trước các dòng sẽ xoá (sửa điều kiện cho đúng file / tài khoản / thời điểm tải):
      -- select * from public.bank_transactions where source_file = '<tên file>' and bank_account_id = '<id tài khoản>' and created_at > '<thời điểm tải>';
      delete from public.bank_transactions
      where source_file = '<tên file>' and bank_account_id = '<id tài khoản>' and created_at > '<thời điểm tải>';
      alter table public.bank_transactions enable trigger a1_guard;
      commit;
      ```
      Dòng bị xoá vẫn còn trong nhật ký thao tác. Không dùng `audit/hoan-tac-khoa-sao-ke.sql` cho việc này trừ khi bắt buộc (file đó mở khoá cho mọi người cho tới khi chạy lại `khoa-sao-ke.sql`).
   3. Tải lại file đúng.
   4. Dòng nằm trong tháng **đã khoá sổ** thì Admin phải mở khoá tháng trước, xong khoá lại.

## 13. Web không truy cập được (giám sát bằng UptimeRobot)

### 13.1. Cài giám sát (làm một lần, ~10 phút)

Dịch vụ miễn phí UptimeRobot kiểm tra web mỗi 5 phút và gửi email khi web không mở được (TECH_DEBT TD-09).

1. Vào **uptimerobot.com** → **Register** (gói Free), đăng ký bằng email nhận cảnh báo, xác nhận email.
2. **+ New monitor** (hoặc *Add New Monitor*):
   - Monitor type: **HTTP(s)**
   - Friendly name: `Thống Nhất – trang chủ`
   - URL: `https://thongnhatlogistics.online/`
   - Monitoring interval: **5 minutes**
   - Alert contacts: tick email của bạn → **Create monitor**.
3. Tạo thêm monitor thứ hai cho CMS:
   - Friendly name: `Thống Nhất – CMS`
   - URL: `https://thongnhatlogistics.online/nhan-vien/`
   - Interval 5 phút, cùng email.
4. **Nhiều người cùng nhận cảnh báo** (ví dụ thêm Admin): menu **Integrations & Team** (hoặc *My Settings → Alert Contacts*) → **Add alert contact** → loại **E-mail** → nhập email người đó → họ xác nhận email → quay lại từng monitor → **Edit** → tick thêm liên hệ đó → **Save**.
5. Ghi tên tài khoản UptimeRobot (không ghi mật khẩu) vào `docs/ban-giao.md`, mục 1.

UptimeRobot chỉ kiểm tra trang **mở được hay không**; CMS mở được nhưng Supabase lỗi thì xem 13.2 bước 3. Sao lưu / deploy / kiểm tra database báo đỏ thì GitHub tự gửi email cho chủ repo.

### 13.2. Khi nhận email "Monitor is DOWN"

1. Tự mở thử `https://thongnhatlogistics.online/` bằng điện thoại (4G) và máy tính. Mở được → có thể chỉ chập chờn; chờ email "Monitor is UP".
2. Không mở được cả hai:
   - Vào **hPanel Hostinger** xem tên miền / hosting có hết hạn, bị tạm khoá, hay Hostinger đang báo sự cố.
   - Vừa deploy xong mà hỏng → quay về bản cũ (mục 2).
   - Tên miền hết hạn → gia hạn ngay ở nơi đăng ký (xem `docs/ban-giao.md`).
3. Trang mở được nhưng CMS báo lỗi tải dữ liệu / không đăng nhập được → Supabase: vào dashboard xem dự án có bị **tạm dừng (Paused)** không (gói Free tạm dừng dự án không dùng 7 ngày) → **Restore project**; xem trang trạng thái Supabase.
4. Ghi lại sự cố (giờ bắt đầu, giờ hết, nguyên nhân) để rút kinh nghiệm.

## 14. Tự kiểm tra phân quyền sau khi đổi quyền

Test tự động (`tests/db/rls.test.js`, chạy ở trạm 5) đã thử phân quyền trong database trên Postgres tạm. Những phần dưới đây **chỉ thử được trên Supabase thật** (TECH_DEBT TD-07) — làm sau mỗi lần chạy file SQL có đổi quyền (`roles.sql`, `va-bao-mat.sql`, `quyen-*.sql`, `khoa-sao-ke.sql`…) hoặc đổi Edge Function. Cần 1 tài khoản mỗi vai trò để thử (Admin tạo ở trang Tài khoản; có thể dùng tài khoản thật của nhân viên với sự đồng ý, hoặc tạo tài khoản thử rồi khoá sau).

| # | Đăng nhập bằng | Thử | Kết quả đúng |
|---|---|---|---|
| 1 | Kinh doanh | Mở Khách hàng, Đơn hàng, Thu tiền | Chỉ thấy khách và đơn của mình; không thấy menu Ngân hàng |
| 2 | Kinh doanh | Mở một phiếu Thu có ảnh bill của khách mình / của khách người khác (dán đường dẫn ảnh nếu có) | Xem được ảnh của khách mình; ảnh của người khác không mở được |
| 3 | Kế toán | Đơn hàng | Xem được mọi đơn; không có nút Thêm / Sửa đơn |
| 4 | Kế toán | Chi tiền: duyệt một phiếu dưới hạn mức của người khác; thử duyệt phiếu mình lập | Duyệt được phiếu người khác; phiếu mình lập: nút mờ "Không tự duyệt phiếu của mình" |
| 5 | Kế toán | Ngân hàng: tải lại một file sao kê cũ; gán khách cho một dòng | Báo "đã có từ trước"; gán khách được |
| 6 | Điều phối | Định vị xe, Chuyến xe | Xem được vị trí xe (hàm `vietmap` chạy) |
| 7 | Điều phối | Gõ thẳng địa chỉ `/nhan-vien/ngan-hang/` | Không vào được |
| 8 | Lái xe | App lái xe trên điện thoại: chụp biên bản một chuyến của mình | Lưu được ảnh, có vị trí GPS; không thấy chuyến của lái xe khác |
| 9 | Admin | Kiểm soát nội bộ → Nhật ký: lọc "Xoá", bấm Khôi phục một bản ghi thử (tạo một khách thử, xoá, rồi khôi phục) | Khôi phục được; nhật ký có dòng "Thêm" tên Admin |
| 10 | Admin | Ngân hàng: thử xoá một tài khoản đang có giao dịch | Báo "đã có N giao dịch sao kê, không xoá được" |
| 11 | (không đăng nhập) | Mở `/nhan-vien/` | Chỉ thấy màn hình đăng nhập |

Kết quả nào sai → dừng, chạy file đảo ngược tương ứng nếu có (`audit/hoan-tac-*.sql`) và báo người phụ trách. Ghi lại ngày thử và kết quả vào ghi chú commit hoặc `TECH_DEBT.md`.
