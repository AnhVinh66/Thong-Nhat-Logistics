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
| 5. Test | Một phép tính cho kết quả khác trước | Chạy `npm test`, xem test nào sai; sửa code hoặc sửa test nếu cách tính đổi có chủ ý |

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
4. Hiện có 3 file mới cần đảm bảo đã chạy: `va-bao-mat.sql`, `quyen-don-hang.sql`, `thu-theo-don-con.sql`.

## 7. Nhân viên không đăng nhập được / quên mật khẩu

1. Admin vào CMS → **Hệ thống → Tài khoản**, tìm người dùng, đặt lại mật khẩu (hoặc Supabase → Authentication → Users).
2. Tên đăng nhập không có `@`: hệ thống tự ghép `@thongnhat.local`; người dùng chỉ gõ phần tên.
3. Đăng nhập được nhưng không thấy mục nào: kiểm tra vai trò của tài khoản trong trang Tài khoản.
4. Nhân viên nghỉ việc: đổi vai trò / xoá tài khoản ngay trong ngày (xem `ban-giao.md`, mục quyền truy cập).

## 8. Lỡ xoá nhầm dữ liệu

Xoá trong CMS là xoá thật, nhưng **nhật ký thao tác** giữ lại toàn bộ dữ liệu cũ của các bảng quan trọng (ADR-0006).

1. Admin vào **Quản trị → Kiểm soát nội bộ**, tìm dòng nhật ký "xoá" của bản ghi (theo mã `DH…`, `PT…`, `PC…`).
2. Chưa có nút khôi phục (`TECH_DEBT.md`). Khôi phục bằng tay trong SQL Editor — **chỉ người hiểu SQL làm**:
   ```sql
   -- Xem dữ liệu cũ
   select at, user_name, tbl, row_label, old_data from public.audit_log
   where action = 'delete' and row_label = 'DH0012' order by at desc;
   -- Chèn lại (thay <tên bảng> và <id nhật ký>)
   insert into public.<tên bảng>
   select * from jsonb_populate_record(null::public.<tên bảng>, (select old_data from public.audit_log where id = <id nhật ký>));
   ```
   Đơn nhiều điểm: khôi phục `orders` trước rồi tới từng `order_stops`, `collection_items`… Ảnh chứng từ đã xoá khỏi Storage **không** khôi phục được từ nhật ký.
3. Tháng đã khoá sổ thì Admin phải mở khoá trước, khôi phục xong khoá lại.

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

> **Làm ở giai đoạn 1** của kế hoạch đáp ứng checklist kiến trúc (bước 1.1 sao lưu tự động, 1.2 diễn tập phục hồi). Mục này sẽ được viết khi làm xong.
>
> Cần quyết định trước: gói Supabase đang dùng (Free / Pro), nơi lưu bản sao lưu. Ghi trong `TECH_DEBT.md`.

Trong lúc chờ: Supabase → **Database → Backups** xem gói hiện tại có bản sao lưu tự động không; trước khi chạy file SQL lớn, có thể xuất dữ liệu bảng quan trọng ra CSV (Table Editor → Export) để phòng.
