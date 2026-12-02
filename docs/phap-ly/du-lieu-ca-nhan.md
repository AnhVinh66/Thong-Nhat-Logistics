# Hồ sơ dữ liệu cá nhân — Thống Nhất Logistic

> Phiên bản 1.0 · Ngày 02/12/2026 · Người soạn: Claude Code (theo yêu cầu chủ dự án) · Người duyệt: chủ doanh nghiệp — *chưa duyệt*
> Mục đích: liệt kê **hệ thống đang lưu dữ liệu cá nhân gì, ở đâu, ai xem được, lưu bao lâu**, để người có chuyên môn pháp lý rà soát (checklist C1.6, C3; TECH_DEBT TD-11, TD-18, TD-34).
>
> **Tài liệu này KHÔNG phải ý kiến pháp lý.** Nó chỉ mô tả hiện trạng kỹ thuật và nêu câu hỏi. Văn bản pháp luật nào áp dụng, nghĩa vụ cụ thể và thời hạn lưu do người tư vấn pháp lý xác định.
> Không ghi dữ liệu thật của ai vào file này.

## 1. Dữ liệu cá nhân đang lưu

Mức nhạy cảm (theo đánh giá kỹ thuật, người tư vấn xác nhận lại): **Cao** = tài chính cá nhân, vị trí, giấy tờ có chữ ký / ảnh mặt; **Trung bình** = thông tin liên lạc; **Thấp** = tên đi kèm công việc.

| Nhóm người | Dữ liệu | Nơi lưu (bảng / kho) | Ai xem được | Mức | Đang lưu bao lâu |
|---|---|---|---|---|---|
| Khách hàng (cá nhân, đại diện doanh nghiệp) | Tên, số điện thoại, email, địa chỉ, công ty, mã số thuế, ghi chú, hạn mức nợ, công nợ | `customers`, `orders` (điểm lấy / trả), `order_stops` (địa chỉ) | Admin, Kế toán, Điều phối: tất cả; Kinh doanh: khách mình phụ trách; Lái xe: khách trong chuyến của mình | Trung bình | Vô thời hạn (chưa có chính sách xoá) |
| Khách hàng | Nội dung chuyển khoản (tên người chuyển, số tài khoản một phần) | `bank_transactions.description` | Admin, Kế toán | Cao | Vô thời hạn, **không xoá được** (sao kê là dữ liệu gốc) |
| Người nhận hàng | Chữ ký, họ tên trên biên bản giao nhận (ảnh) | Kho ảnh `delivery-docs` | Ai xem được đơn đó | Cao | Vô thời hạn; xoá cùng đơn |
| Người gửi yêu cầu báo giá (website) | Họ tên, điện thoại, email, điểm đi / đến, hàng | **Formspree** (dịch vụ nước ngoài chuyển form thành email) và hộp thư nhận | Người đọc hộp thư nhận | Trung bình | Theo Formspree và hộp thư (chưa quy định) |
| Người dùng trang Tính cước | Địa chỉ gõ vào để tính km | Gửi tới **Google Maps** để tính, hệ thống không lưu | — | Thấp | Không lưu |
| Nhân viên (mọi vai trò) | Email đăng nhập, tên đăng nhập, họ tên, mật khẩu (dạng mã hoá một chiều), ảnh đại diện, lần đăng nhập cuối, vai trò | `auth.users`, `staff_roles`, kho ảnh `avatars` (**công khai**: ai có đường dẫn đều xem được) | Văn phòng xem danh sách tài khoản; Admin quản lý | Trung bình | Vô thời hạn; xoá khi Admin xoá tài khoản |
| Nhân viên | Mọi thao tác thêm / sửa / xoá kèm tên người làm và dữ liệu cũ / mới | `audit_log` | Admin | Trung bình | Vô thời hạn, **không ai xoá được** |
| Lái xe | Tên, chấm công từng ngày, lương cơ bản, phụ cấp, tạm ứng, khấu trừ, chuyến đêm | `attendance`, `driver_pay`, `payroll_month`, `night_trips` | Admin, Kế toán | **Cao** (thu nhập) | Vô thời hạn |
| Lái xe | **Vị trí GPS** lúc chụp ảnh chứng từ (bắt buộc với tài khoản lái xe), giờ chụp | `delivery_photos` (lat, lng, taken_at) | Ai xem được đơn đó | **Cao** (vị trí) | Vô thời hạn |
| Lái xe / xe | Hành trình xe theo GPS (giờ đi, đến, km, điểm dừng), lần qua trạm, lần đổ dầu kèm địa chỉ | `order_trips`, `toll_passes`, `fuel_refills`; dữ liệu gốc ở **Vietmap** | Admin, Kế toán, Điều phối | **Cao** (gián tiếp là vị trí của lái xe) | Vô thời hạn trong hệ thống; Vietmap giữ theo hợp đồng của Vietmap |
| Nhân viên lập phiếu | Ảnh hoá đơn, bill (có thể có tên, mã số thuế bên thứ ba) | Kho ảnh `expense-docs`, `collection-bills` | Người xem được phiếu | Trung bình | Vô thời hạn; xoá cùng phiếu |
| Mọi nhóm trên | **Bản sao lưu** toàn bộ database (gồm mọi dữ liệu trên trừ ảnh) | GitHub Actions (file đính kèm của lượt chạy), **đã khoá bằng cụm mật khẩu** | Ai có cụm mật khẩu `BACKUP_PASSPHRASE` | Cao | 90 ngày rồi GitHub tự xoá |

## 2. Dữ liệu nằm ở đâu (bên thứ ba xử lý dữ liệu)

| Bên | Dữ liệu | Vị trí máy chủ | Ghi chú |
|---|---|---|---|
| Supabase | Toàn bộ database, tài khoản, ảnh | **ap-northeast-2 — Seoul, Hàn Quốc** (theo chuỗi kết nối, 02/12/2026) | Máy chủ ngoài Việt Nam: có thể là **chuyển dữ liệu ra nước ngoài** — câu hỏi Q4 |
| GitHub | Mã nguồn (không có dữ liệu cá nhân), bản sao lưu đã khoá | Hoa Kỳ | Repo đang **công khai**; file sao lưu tải được nhưng không mở được nếu không có cụm mật khẩu |
| Hostinger | Chỉ file website (không có dữ liệu cá nhân) | [cần điền] | |
| Vietmap | Vị trí, hành trình xe | Việt Nam (theo nhà cung cấp, cần xác nhận) | Có hợp đồng dịch vụ GPS — cần xem điều khoản dữ liệu |
| Formspree | Form báo giá của khách | Hoa Kỳ | Có thể thay bằng lưu trong Supabase nếu cần |
| Google Maps | Địa chỉ tính km | Nước ngoài | Không lưu ở hệ thống |

## 3. Biện pháp bảo vệ đang có

- Phân quyền theo 5 vai trò ngay trong database (RLS), có test tự động mỗi lần deploy (`tests/db/rls.test.js`).
- Đường truyền HTTPS; mật khẩu do Supabase lưu dạng mã hoá một chiều; tắt tự đăng ký tài khoản.
- Nhật ký thao tác không xoá được (ai xem / sửa / xoá gì đều có dấu vết, trừ thao tác **xem** — chưa ghi).
- Sao lưu đã khoá bằng cụm mật khẩu; không có khoá quản trị trong mã nguồn (trạm kiểm tra 1, 4).
- Quy định không dán dữ liệu thật vào công cụ AI (`CLAUDE.md`).

## 4. Khoảng trống đã biết

| # | Khoảng trống | Liên quan |
|---|---|---|
| G1 | Chưa có **thời hạn lưu / huỷ** cho bất kỳ loại dữ liệu nào; mọi thứ lưu vô thời hạn | TD-18 |
| G2 | Chưa có văn bản thông báo / **sự đồng ý** của lái xe về việc thu vị trí GPS lúc chụp ảnh và hành trình xe | Q2 |
| G3 | Chưa có thông báo xử lý dữ liệu trên form báo giá của website | Q3 |
| G4 | Kho ảnh đại diện nhân viên đang **công khai** | Q6 |
| G5 | Nhật ký thao tác giữ **cả dữ liệu cũ** của bản ghi đã xoá (để khôi phục) — mâu thuẫn tiềm ẩn với yêu cầu xoá dữ liệu cá nhân | Q5 |
| G6 | Bản sao lưu chỉ giữ 90 ngày — có thể ngắn hơn thời hạn lưu chứng từ kế toán | TD-34, Q1 |
| G7 | Chưa có quy trình khi **lộ dữ liệu** (ai báo ai, trong bao lâu) | Q7 |

## 5. Câu hỏi cho người tư vấn pháp lý

| # | Câu hỏi |
|---|---|
| Q1 | Chứng từ thu chi (phiếu thu, phiếu chi, sao kê, hoá đơn) và dữ liệu đơn vận chuyển phải lưu **tối thiểu bao lâu**? Sau thời hạn đó có **phải** huỷ không? Bản điện tử có cần lưu ở dạng / nơi riêng không? |
| Q2 | Thu **vị trí GPS** của lái xe lúc chụp chứng từ và hành trình xe (qua thiết bị Vietmap): cần **sự đồng ý** dạng gì (hợp đồng lao động, phụ lục, văn bản riêng)? Có giới hạn mục đích / thời hạn lưu không? |
| Q3 | Form báo giá trên website và trang tính cước: cần **thông báo xử lý dữ liệu** gì cho khách? Dùng Formspree (nước ngoài) có được không? |
| Q4 | Dữ liệu lưu trên máy chủ Supabase ở Seoul (Hàn Quốc): có thuộc trường hợp **chuyển dữ liệu cá nhân ra nước ngoài** không, cần hồ sơ / thủ tục gì? |
| Q5 | Khi một người yêu cầu **xoá** dữ liệu của mình: những gì phải xoá, những gì được giữ (vì nghĩa vụ kế toán, thuế)? Nhật ký thao tác và sao kê ngân hàng (đang không xoá được) xử lý thế nào? |
| Q6 | Dữ liệu lương, chấm công của lái xe: yêu cầu bảo mật, quyền của người lao động được xem / khiếu nại dữ liệu của mình? |
| Q7 | Khi **lộ dữ liệu** (ví dụ lộ mật khẩu database): nghĩa vụ thông báo cho ai, trong bao lâu? |
| Q8 | Công ty có cần chỉ định người / bộ phận phụ trách bảo vệ dữ liệu cá nhân, hay lập hồ sơ đánh giá tác động xử lý dữ liệu không? |

## 6. Sau khi có ý kiến pháp lý

1. Ghi thời hạn lưu từng loại dữ liệu vào bảng mục 1 (cột "Đang lưu bao lâu" → "Phải lưu / được lưu").
2. Việc kỹ thuật phát sinh (xoá dữ liệu quá hạn, thông báo trên form, đổi kho ảnh đại diện sang riêng tư, lưu sao lưu lâu hơn…) ghi vào `TECH_DEBT.md`, làm theo quy trình REQ trong `CLAUDE.md`.
3. Cập nhật `docs/kien-truc.md` mục 3 (Ràng buộc → Pháp lý) và đóng TD-11, TD-18.
