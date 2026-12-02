# Đối chiếu OWASP ASVS 5.0 — Mức 1 — Thống Nhất Logistic

> Phiên bản 1.0 · Ngày 03/12/2026 · Người đánh giá: Claude Code (theo yêu cầu chủ dự án) · Người duyệt: chủ dự án — *chưa duyệt*
> Checklist kiến trúc mục **B6.11** / điều kiện **K1** (TECH_DEBT TD-35).
> Chuẩn: **OWASP Application Security Verification Standard 5.0.0** (2025), danh sách yêu cầu mức 1 lấy từ kho chính thức `github.com/OWASP/ASVS` (thư mục `5.0/en`, 17 chương, **70 yêu cầu mức 1**). Cột "Yêu cầu" là tóm tắt bằng lời của mình; đọc nguyên văn ở bản gốc khi cần.
> Kết quả: **Đạt** · **Một phần** · **Không đạt** · **KAD** (không áp dụng, có lý do). "Nhà cung cấp" = do Supabase / Hostinger / GitHub đảm nhận, kiểm chứng qua tài liệu hoặc thử thực tế.
> Mức 2 cho các mục chạm tiền (theo checklist B6.11): chưa đối chiếu — làm sau khi đóng hết khoảng trống mức 1.

## Tổng hợp

| Đạt | Một phần | Không đạt | KAD | Tổng |
|---:|---:|---:|---:|---:|
| 44 | 14 | 4 | 8 | 70 |

Tỷ lệ đáp ứng mức 1 (Đạt = 1, Một phần = 0,5, trừ KAD): **82%**. Khoảng trống chính: HSTS, FTP không mã hoá, chính sách mật khẩu, làm sạch HTML tin tức — xem mục "Việc phải làm" cuối tài liệu.

## V1. Mã hoá đầu ra và làm sạch dữ liệu

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V1.2.1 | Mã hoá đầu ra HTML / HTTP theo ngữ cảnh | Đạt | React tự thoát ký tự khi hiển thị; không ghép HTML bằng chuỗi trong CMS |
| V1.2.2 | Mã hoá dữ liệu khi dựng URL, chỉ cho giao thức an toàn | Đạt | `encodeURIComponent` khi gọi Google Maps; liên kết nội bộ dùng `next/link` |
| V1.2.3 | Mã hoá khi dựng JavaScript / JSON động | Đạt | JSON-LD dựng bằng `JSON.stringify` từ dữ liệu cố định (`app/layout.js`) |
| V1.2.4 | Truy vấn có tham số / chống SQL injection | Đạt | Mọi truy vấn qua `supabase-js` (tham số hoá); SQL động trong hàm dùng `format('%I')` / `using`; ESLint bảo mật ở trạm 3 |
| V1.2.5 | Chống chèn lệnh hệ điều hành | KAD | Không có máy chủ ứng dụng chạy lệnh hệ điều hành theo dữ liệu người dùng |
| V1.3.1 | Làm sạch HTML từ trình soạn thảo bằng thư viện chuẩn | Một phần | Không có trình soạn thảo HTML. Nhưng bài tin tức (`content/posts/*.md`, có bài tự lấy từ RSS) được chuyển thành HTML bằng `marked` và hiển thị bằng `dangerouslySetInnerHTML` (`app/tin-tuc/[slug]/page.js`) **mà không qua thư viện làm sạch**. Script lấy tin đã bỏ thẻ HTML (`scripts/fetch-news.mjs`), nhưng Markdown vẫn có thể tạo liên kết `javascript:` — TD-42 |
| V1.3.2 | Không dùng `eval()` / chạy mã động | Đạt | Không có `eval`, `new Function` trong mã ứng dụng (kiểm tra 03/12/2026) |
| V1.5.1 | Cấu hình trình đọc XML an toàn (tắt thực thể ngoài) | Đạt | Không dùng trình đọc XML có thực thể ngoài: RSS đọc bằng biểu thức chính quy (`fetch-news.mjs`), file Excel đọc bằng `read-excel-file` trên trình duyệt |

## V2. Kiểm tra dữ liệu và quy tắc nghiệp vụ

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V2.1.1 | Tài liệu quy định quy tắc kiểm tra dữ liệu nhập | Một phần | "Tiêu chuẩn xong" trong `CLAUDE.md`; quy tắc từng trường trong `docs/spec/` (5 mục chạm tiền); mục khác chưa có spec (TD-13) |
| V2.2.1 | Kiểm tra dữ liệu theo nghiệp vụ (danh sách cho phép, khoảng giá trị) | Đạt | Form kiểm tra (`lib/orderForm.js`, `ExpenseForm.js`…) + ràng buộc `check` trong database (số tiền > 0, trạng thái trong danh sách, số lít 0–2000…) |
| V2.2.2 | Kiểm tra ở tầng tin cậy, không chỉ ở trình duyệt | Một phần | Phần lớn quy tắc có ở database (ràng buộc, trigger); vài quy tắc mới chỉ ở giao diện (vd. spec Thu tiền R10 — đang được sửa ở phiên khác) |
| V2.3.1 | Luồng nghiệp vụ đi đúng thứ tự, không nhảy bước | Đạt | Phiếu Chi: Chờ duyệt → Đã duyệt → Đã thanh toán do trigger `expenses_a_guard` ép; khoá sổ `lock_guard`; có test |

## V3. Bảo mật phía trình duyệt

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V3.2.1 | Trình duyệt không hiển thị phản hồi sai ngữ cảnh (file tải lên, API) | Đạt | Ảnh lưu ở Supabase Storage (tên miền riêng, kho riêng tư trừ ảnh đại diện), chỉ nhận định dạng ảnh (`allowed_mime_types`) |
| V3.2.2 | Hiển thị chữ bằng hàm an toàn, không như HTML | Một phần | CMS hiển thị chữ bằng React (an toàn). Ngoại lệ: nội dung bài tin tức hiển thị như HTML — TD-42 |
| V3.3.1 | Cookie có `Secure`, tiền tố `__Host-` / `__Secure-` | KAD | Hệ thống không dùng cookie cho đăng nhập; phiên Supabase lưu ở `localStorage` và gửi qua header `Authorization` |
| V3.4.1 | Gửi `Strict-Transport-Security` (≥ 1 năm) | Không đạt | Kiểm tra 03/12/2026: web có chuyển HTTP → HTTPS (301) và `upgrade-insecure-requests`, **chưa có header HSTS** — TD-39 |
| V3.4.2 | CORS chỉ cho nguồn cố định / danh sách cho phép | Một phần | Edge Function `vietmap`: danh sách cho phép (TD-05). API dữ liệu của Supabase để CORS mở theo mặc định của nhà cung cấp — an toàn vì xác thực bằng header `Authorization`, không bằng cookie |
| V3.5.1 | Chống giả mạo yêu cầu (CSRF) cho thao tác nhạy cảm | Đạt | Mọi lệnh gọi dữ liệu gửi kèm header `Authorization: Bearer …` (header không nằm trong danh sách an toàn) — trang lạ không tự gửi được |
| V3.5.2 | Thao tác nhạy cảm luôn kích hoạt kiểm tra preflight | Đạt | Như trên: header `Authorization` buộc trình duyệt kiểm tra preflight |
| V3.5.3 | Thao tác nhạy cảm dùng POST / PATCH / DELETE | Đạt | Ghi dữ liệu qua `supabase-js` dùng POST / PATCH / DELETE; Edge Function chỉ nhận POST |

## V4. API và dịch vụ web

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V4.1.1 | Mọi phản hồi có `Content-Type` đúng, kèm bảng mã | Đạt | Trang web: `text/html; charset=utf-8` (kiểm tra 03/12/2026); Edge Function trả `application/json; charset=utf-8`; API Supabase: nhà cung cấp |
| V4.4.1 | WebSocket dùng WSS | KAD | Không dùng WebSocket / Realtime |

## V5. Xử lý file

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V5.2.1 | Giới hạn kích thước file tải lên | Đạt | Kho ảnh chứng từ tối đa 10 MB / ảnh, ảnh đại diện 2 MB (`file_size_limit`); ảnh nén trên trình duyệt trước khi tải |
| V5.2.2 | Đuôi file khớp nội dung | Một phần | Kho chỉ nhận loại ảnh khai báo (`allowed_mime_types`) và ảnh được vẽ lại khi nén (nén thất bại nếu không phải ảnh); chưa kiểm tra "magic bytes" ở máy chủ. File sao kê Excel / CSV chỉ đọc trên trình duyệt, không lưu |
| V5.3.1 | File tải lên không bị chạy như mã máy chủ | Đạt | Ảnh nằm ở Supabase Storage (không chạy mã); website là file tĩnh |
| V5.3.2 | Đường dẫn file dựng từ dữ liệu tin cậy, chặn `../` | Đạt | Đường dẫn dạng `<mã phiếu / đơn>/<tên tự sinh>`; policy Storage kiểm tra phần đầu là mã phiếu người dùng được xem (`path_uuid`, `can_see_*_file`) |

## V6. Xác thực

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V6.1.1 | Tài liệu mô tả chống dò mật khẩu, giới hạn tần suất | Một phần | Mục "Đăng nhập" bên dưới của tài liệu này; giới hạn cụ thể nằm ở Supabase → Authentication → Rate Limits — **chủ dự án cần đối chiếu và ghi số** |
| V6.2.1 | Mật khẩu ít nhất 8 ký tự | Không đạt | Hiện tối thiểu **6** ký tự (`simple-users.sql`, `ChangePassword.js`) — TD-41 |
| V6.2.2 | Người dùng tự đổi được mật khẩu | Đạt | `components/staff/ChangePassword.js` |
| V6.2.3 | Đổi mật khẩu phải nhập mật khẩu hiện tại | Đạt | `ChangePassword.js` kiểm tra mật khẩu hiện tại trước khi đổi |
| V6.2.4 | Chặn mật khẩu phổ biến (danh sách 3000 mật khẩu hay gặp) | Không đạt | Chưa kiểm tra; tính năng chặn mật khẩu bị lộ của Supabase thuộc gói trả phí — TD-41 |
| V6.2.5 | Không bắt buộc kiểu ký tự (chữ hoa, số, ký hiệu) | Đạt | Chỉ kiểm tra độ dài |
| V6.2.6 | Ô mật khẩu che ký tự | Một phần | Ô đăng nhập và đổi mật khẩu dùng `type="password"`. Ô **Admin đặt mật khẩu cho nhân viên** (trang Tài khoản) hiện chữ thường và thông báo hiện lại mật khẩu — TD-41 |
| V6.2.7 | Cho dán, cho dùng trình quản lý mật khẩu | Đạt | Không chặn dán; có `autoComplete` đúng |
| V6.2.8 | Kiểm tra mật khẩu đúng nguyên văn, không cắt / đổi chữ hoa | Một phần | Supabase lưu bằng bcrypt (giới hạn 72 byte) — **cần kiểm tra** Supabase báo lỗi hay cắt khi mật khẩu dài hơn |
| V6.3.1 | Có biện pháp chống thử mật khẩu hàng loạt | Một phần | Giới hạn tần suất mặc định của Supabase Auth (nhà cung cấp); chưa ghi lại cấu hình (xem V6.1.1) |
| V6.3.2 | Không có tài khoản mặc định (admin, root…) | Đạt | Tài khoản do Admin tạo, tắt tự đăng ký; không có tài khoản dựng sẵn trong mã |
| V6.4.1 | Mật khẩu ban đầu ngẫu nhiên, hết hạn sớm | Không đạt | Admin tự đặt mật khẩu ban đầu cho nhân viên, không ngẫu nhiên, không bắt đổi khi đăng nhập lần đầu — TD-41 |
| V6.4.2 | Không dùng gợi ý mật khẩu / câu hỏi bí mật | Đạt | Không có |

## V7. Phiên đăng nhập

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V7.2.1 | Kiểm tra phiên ở dịch vụ tin cậy phía máy chủ | Đạt | Supabase (PostgREST, Storage) kiểm tra JWT ở máy chủ; Edge Function hỏi database bằng chính phiên người gọi |
| V7.2.2 | Phiên sinh động, không dùng khoá API cố định | Đạt | JWT do Supabase Auth cấp theo từng lần đăng nhập |
| V7.2.3 | Mã làm mới phiên ngẫu nhiên đủ mạnh | Đạt | Nhà cung cấp (Supabase Auth) |
| V7.2.4 | Đăng nhập lại thì cấp phiên mới | Đạt | Nhà cung cấp |
| V7.4.1 | Đăng xuất / hết hạn thì phiên không dùng được nữa | Một phần | `signOut()` thu hồi mã làm mới; mã truy cập JWT còn hiệu lực tới khi hết hạn (mặc định 1 giờ) theo cách của Supabase |
| V7.4.2 | Khoá / xoá tài khoản thì mọi phiên bị chặn | Đạt | Quyền được kiểm tra theo bảng `staff_roles` ở **mỗi** truy vấn (RLS): xoá tài khoản / vai trò là mất quyền ngay, kể cả khi JWT còn hạn |

## V8. Phân quyền

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V8.1.1 | Tài liệu quy định quyền theo chức năng và theo dữ liệu | Đạt | `supabase/roles.sql` (đầu file), `docs/spec/*` mục Phân quyền, `docs/c4.md` 3b |
| V8.2.1 | Quyền theo chức năng chỉ cho người có quyền | Đạt | RLS + hàm quyền; `tests/db/rls.test.js` |
| V8.2.2 | Quyền theo dữ liệu (chống IDOR / BOLA) | Đạt | Kinh doanh chỉ khách mình, Lái xe chỉ chuyến mình, phiếu Chi theo người lập; có test truy cập chéo |
| V8.3.1 | Phân quyền ở tầng tin cậy, không ở trình duyệt | Đạt | RLS trong database (ADR-0004); `Role.js` chỉ ẩn / hiện |

## V9. Token tự chứa (JWT)

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V9.1.1 | Kiểm tra chữ ký trước khi tin nội dung token | Đạt | Nhà cung cấp (Supabase kiểm tra JWT); hệ thống không tự đọc token |
| V9.1.2 | Chỉ thuật toán trong danh sách, cấm `none` | Đạt | Nhà cung cấp |
| V9.1.3 | Khoá kiểm tra token từ nguồn tin cậy cấu hình sẵn | Đạt | Nhà cung cấp |
| V9.2.1 | Kiểm tra thời hạn token | Đạt | Nhà cung cấp |

## V10. OAuth và OIDC

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V10.4.1 – V10.4.5 | Yêu cầu cho máy chủ cấp quyền OAuth | KAD | Không dùng đăng nhập OAuth / OIDC (chỉ tên đăng nhập + mật khẩu qua Supabase Auth) |

## V11. Mã hoá

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V11.3.1 | Không dùng chế độ mã hoá yếu (ECB…) | Đạt | Mã hoá duy nhất do hệ thống tự làm là khoá file sao lưu bằng GnuPG AES-256 (chuẩn OpenPGP, có kiểm tra toàn vẹn) |
| V11.3.2 | Chỉ dùng thuật toán đã được công nhận | Đạt | Như trên; TLS do nhà cung cấp |
| V11.4.1 | Chỉ dùng hàm băm được công nhận, cấm MD5 | Đạt | Không dùng MD5 / SHA-1 (kiểm tra 03/12/2026); "mã Hash" của sao kê chỉ là mã ghép để đọc, không phải băm mật mã |

## V12. Truyền thông an toàn

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V12.1.1 | Chỉ bật TLS 1.2 / 1.3 | Đạt | Nhà cung cấp (Hostinger, Supabase, GitHub); có thể kiểm tra lại bằng SSL Labs |
| V12.2.1 | Mọi kết nối HTTP ra ngoài dùng TLS | Một phần | Trình duyệt → web, Supabase, Vietmap, Google, Formspree: HTTPS. Nhưng **deploy từ GitHub lên Hostinger dùng FTP không mã hoá** (mật khẩu FTP đi dạng rõ) — TD-40 |
| V12.2.2 | Chứng chỉ TLS công khai, tin cậy | Đạt | Nhà cung cấp |

## V13. Cấu hình

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V13.4.1 | Không lộ `.git` / siêu dữ liệu mã nguồn khi triển khai | Đạt | Chỉ tải thư mục `out/` lên Hostinger; `https://thongnhatlogistics.online/.git/config` trả 403 (kiểm tra 03/12/2026) |

## V14. Bảo vệ dữ liệu

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V14.2.1 | Dữ liệu nhạy cảm không nằm trong URL | Một phần | Không có mật khẩu / token trong URL. Nhưng truy vấn đọc của Supabase đặt điều kiện lọc trên URL (vd. tìm theo tên khách, mã đơn) — qua HTTPS, không ghi vào địa chỉ trang |
| V14.3.1 | Xoá dữ liệu đăng nhập ở trình duyệt khi hết phiên | Đạt | `supabase.auth.signOut()` xoá phiên khỏi trình duyệt; `localStorage` còn lại chỉ là cài đặt giao diện, mốc đồng bộ |

## V15. Mã nguồn và kiến trúc an toàn

| ID | Yêu cầu | KQ | Bằng chứng / khoảng trống |
|---|---|---|---|
| V15.1.1 | Tài liệu quy định thời hạn vá thư viện có lỗ hổng | Đạt | Mục "Thời hạn vá" bên dưới; trạm 2 chặn deploy khi có lỗ hổng mức high / critical |
| V15.2.1 | Không có thư viện quá hạn vá | Đạt | `npm audit` 0 lỗ hổng (trạm 2 mỗi lần push) |
| V15.3.1 | Chỉ trả các trường cần thiết | Một phần | Edge Function `vietmap` chỉ trả trường cần (bỏ số GPLX, ảnh camera…); nhiều trang CMS đọc `select('*')` — dữ liệu vẫn trong phạm vi RLS cho phép — TD-43 |

## V16, V17

Không có yêu cầu mức 1 (chỉ có mức 2, 3).

---

## Đăng nhập — chống dò mật khẩu (V6.1.1, V6.3.1)

- Đăng nhập do **Supabase Auth** xử lý; hệ thống không tự kiểm tra mật khẩu.
- **Tắt tự đăng ký** (README bước 3): chỉ Admin tạo tài khoản.
- Giới hạn tần suất đăng nhập / đổi mật khẩu theo **Supabase → Authentication → Rate Limits** (cấu hình của nhà cung cấp). Số cụ thể: [cần điền — chủ dự án xem trang đó và ghi lại].
- Đăng nhập sai không tiết lộ tên đăng nhập có tồn tại hay không (thông báo chung của Supabase).
- Mật khẩu lưu dạng băm bcrypt ở Supabase, hệ thống không đọc được.

## Thời hạn vá thư viện và lỗ hổng (V15.1.1)

| Mức | Thời hạn | Cách thực hiện |
|---|---|---|
| Critical / High (thư viện chạy trên web) | **Ngay** — không deploy được cho tới khi vá | Trạm 2 (`npm run check:deps`) chặn |
| Moderate / Low | Trong **30 ngày** | Xem `npm audit` khi làm việc với dự án; ghi vào `TECH_DEBT.md` nếu chưa vá được |
| Thư viện chỉ dùng khi phát triển (test, lint) | Trong 30 ngày | `npm audit` (không có `--omit=dev`) |
| Lỗ hổng tự phát hiện trong mã của dự án | Theo mức rủi ro của `TECH_DEBT.md`: Rất cao — chặn deploy; Cao — 30 ngày | Quy trình REQ trong `CLAUDE.md` |

## Việc phải làm để đạt trọn mức 1

| TD | Việc | Yêu cầu ASVS |
|---|---|---|
| TD-39 | Thêm header `Strict-Transport-Security` (khuyến nghị bắt đầu `max-age` ngắn rồi tăng lên 1 năm) | V3.4.1 |
| TD-40 | Deploy bằng **FTPS** (FTP có mã hoá) thay cho FTP thường, nếu Hostinger hỗ trợ; đổi mật khẩu FTP sau khi chuyển | V12.2.1 |
| TD-41 | Mật khẩu tối thiểu 8 ký tự (khuyến nghị 15); chặn mật khẩu phổ biến (danh sách trong code); ô Admin đặt mật khẩu che ký tự, không hiện lại mật khẩu; bắt đổi mật khẩu ở lần đăng nhập đầu | V6.2.1, V6.2.4, V6.2.6, V6.4.1 |
| TD-42 | Làm sạch HTML của bài tin tức (thư viện làm sạch, hoặc tắt HTML và liên kết `javascript:` trong `marked`) | V1.3.1, V3.2.2 |
| TD-43 | Trang CMS chọn đúng cột cần dùng thay cho `select('*')` ở các bảng nhạy cảm | V15.3.1 |
| — | Chủ dự án ghi số giới hạn tần suất của Supabase Auth; kiểm tra mật khẩu dài hơn 72 ký tự | V6.1.1, V6.3.1, V6.2.8 |
