# Hồ sơ bàn giao — Thống Nhất Logistic

> Phiên bản 1.0 · Ngày 01/12/2026 · Người duyệt: chủ dự án (AnhVinh66) — *chưa duyệt*
> Mục đích: nếu người phụ trách hiện tại không làm nữa, người tiếp quản biết hệ thống dùng những dịch vụ nào, ai giữ quyền, cần nhận lại những gì.
>
> **TUYỆT ĐỐI KHÔNG ghi mật khẩu, khoá API, mã 2 lớp vào file này** (file nằm trong repo GitHub). Mật khẩu giữ trong trình quản lý mật khẩu của công ty và bàn giao trực tiếp.
> Các ô `[cần điền]` do chủ doanh nghiệp điền.

## 1. Danh sách dịch vụ và tài khoản

| Dịch vụ | Dùng để làm gì | Tài khoản / định danh (không ghi mật khẩu) | Người giữ quyền quản trị | Trả phí | Ghi chú |
|---|---|---|---|---|---|
| GitHub | Mã nguồn, kiểm tra và deploy tự động, tin tức tự động | Repo `AnhVinh66/Thong-Nhat-Logistics`; chủ repo: `AnhVinh66` | AnhVinh66 | [cần điền] | Secrets / Variables: Settings → Secrets and variables → Actions |
| Supabase | Database, đăng nhập, lưu ảnh, Edge Function | Dự án `msigzqpnccabtkbuxtvc` (Thống Nhất). Tổ chức / email chủ: [cần điền] | [cần điền] | Gói: [cần điền — Free / Pro] | Dự án Tiên Phong là dự án **riêng**, không dùng chung |
| Hostinger | Lưu và phục vụ website | Tài khoản hPanel: [cần điền]; tài khoản FTP: [cần điền tên, không ghi mật khẩu] | [cần điền] | [cần điền, ngày gia hạn] | Thư mục web: giá trị `FTP_DIR` trong GitHub Secrets |
| Tên miền | Địa chỉ website | [cần điền tên miền]; nơi đăng ký: [cần điền] | [cần điền] | [cần điền ngày hết hạn] | Website đọc tên miền từ biến `NEXT_PUBLIC_SITE_URL` |
| Chứng chỉ HTTPS | Mã hoá đường truyền | Do Hostinger cấp: [cần điền — tự động / tay] | — | — | `public/.htaccess` ép HTTPS |
| Vietmap | GPS xe: vị trí, đổ dầu, qua trạm | Tài khoản quản lý xe: [cần điền] | [cần điền] | [cần điền] | Khoá nằm ở Supabase → Edge Functions → Secrets → `VIETMAP_API_KEY` |
| Google Cloud (Maps) | Tự tính km ở trang Tính cước | Dự án Google Cloud: [cần điền] | [cần điền] | Theo lượt dùng | Khoá: GitHub Variables → `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`; nên giới hạn khoá theo tên miền |
| Formspree | Chuyển form báo giá thành email | Form ID: GitHub Variables → `NEXT_PUBLIC_FORMSPREE_ID`; email nhận: [cần điền] | [cần điền] | [cần điền] | Thiếu ID thì form mở ứng dụng email |
| Claude Code (AI) | Công cụ viết code | [cần điền] | [cần điền] | [cần điền] | Quy định dùng AI: `CLAUDE.md`, mục "Dùng AI để sửa code" |

## 2. Nơi cất các khoá / mật khẩu (chỉ ghi vị trí)

| Khoá / mật khẩu | Nằm ở đâu |
|---|---|
| FTP (`FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`, `FTP_DIR`) | GitHub → Settings → Secrets and variables → Actions → Secrets |
| Biến build (`NEXT_PUBLIC_*`) | GitHub → … → Actions → Variables (đều là giá trị công khai) |
| Khoá Vietmap | Supabase → Edge Functions → Secrets |
| Khoá Supabase công khai (`sb_publishable_…`) | Có sẵn trong `lib/supabase.js` (công khai, an toàn) |
| Khoá quản trị Supabase (`service_role`) | Chỉ trong trang Supabase; **dự án không dùng, không được copy ra** |
| Mật khẩu các tài khoản dịch vụ ở mục 1 | [cần điền: tên trình quản lý mật khẩu của công ty] |

## 3. Người liên hệ và phạm vi trách nhiệm

| Vai trò | Người | Phạm vi | Liên hệ |
|---|---|---|---|
| Chủ doanh nghiệp / duyệt kiến trúc | [cần điền] | Duyệt thay đổi lớn, quyết định chi phí và pháp lý, có quyền chặn triển khai | [cần điền] |
| Người phụ trách hệ thống | AnhVinh66 | Phát triển, deploy, chạy SQL, xử lý sự cố | [cần điền] |
| Admin CMS | [cần điền] | Tạo / khoá tài khoản nhân viên, phân quyền, khoá sổ | [cần điền] |
| Người dự phòng (khi người phụ trách vắng) | [cần điền] | Ít nhất: quay về bản cũ, đặt lại mật khẩu nhân viên (runbook mục 2, 7) | [cần điền] |
| Hỗ trợ Vietmap | [cần điền] | Thiết bị GPS, tài khoản API | [cần điền] |

## 4. Danh sách việc khi bàn giao (tick khi xong)

**Quyền truy cập:**
- [ ] Người nhận được thêm làm chủ / quản trị: GitHub repo, Supabase (tổ chức + dự án), Hostinger, nơi đăng ký tên miền, Vietmap, Google Cloud, Formspree
- [ ] Người bàn giao đã được gỡ khỏi các dịch vụ trên (hoặc hạ quyền), **sau khi** người nhận đăng nhập được
- [ ] Đổi toàn bộ mật khẩu / khoá ở runbook mục 10 (FTP, Vietmap, Google Maps)
- [ ] Tài khoản Admin CMS của người bàn giao đã khoá hoặc hạ quyền
- [ ] Bật xác thực 2 lớp cho GitHub, Supabase, Hostinger của người nhận

**Mã nguồn và tài liệu:**
- [ ] Không còn thay đổi nào chỉ nằm trên máy người bàn giao (`git status` sạch, đã push; không có nhánh quan trọng chưa gộp)
- [ ] Người nhận dựng được môi trường chạy thử từ máy trắng theo README (mục "Chạy trên máy")
- [ ] Người nhận đã đọc: `docs/kien-truc.md`, `docs/c4.md`, `docs/adr/`, `docs/GLOSSARY.md`, `docs/runbook.md`, `CLAUDE.md`
- [ ] Người nhận tự deploy thử một thay đổi nhỏ và quay về bản cũ thành công (runbook mục 1, 2)
- [ ] Người nhận giải thích lại được từng mục CMS chạm tiền (Đơn hàng, Thu tiền, Chi tiền, Ngân hàng, Lãi lỗ) mà không cần mở AI — mục K4 của checklist

**Dữ liệu:**
- [ ] Database đã chạy đủ mọi file SQL trong repo (đối chiếu runbook mục 6)
- [ ] Đã có bản sao lưu mới nhất và người nhận biết cách phục hồi (runbook mục 11 — sau giai đoạn 1)

**Ký nhận:**

| | Người bàn giao | Người nhận | Người duyệt (chủ doanh nghiệp) |
|---|---|---|---|
| Họ tên | | | |
| Ngày | | | |
| Chữ ký | | | |
