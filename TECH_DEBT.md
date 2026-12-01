# Việc còn nợ (nợ kỹ thuật được chấp nhận)

> Danh sách những thứ **biết là chưa làm hoặc chưa đúng**, được chấp nhận tạm thời. Mỗi dòng có lý do, hạn xử lý và người chịu trách nhiệm.
> Mục C2.3 của checklist kiến trúc (01/2026/CL-CNTT). Cập nhật khi xử lý xong (chuyển xuống mục "Đã xử lý") hoặc khi phát hiện nợ mới.
>
> **Mức:** Rất cao = chặn đưa lên production · Cao = xử lý trong 30 ngày · Trung bình = xử lý theo kỳ.

| # | Việc | Vì sao còn nợ | Rủi ro nếu để lâu | Mức | Hạn | Người chịu trách nhiệm | Mục checklist |
|---|---|---|---|---|---|---|---|
| TD-01 | **Sao lưu tự động** database và ảnh, lưu ra ngoài Supabase | Chờ biết gói Supabase (Free / Pro) và nơi lưu | Mất dữ liệu khi Supabase lỗi hoặc xoá nhầm diện rộng | Cao | Giai đoạn 1 — [cần điền ngày] | AnhVinh66 | B5.2, R10 |
| TD-02 | **Diễn tập phục hồi** từ bản sao lưu, có biên bản | Phụ thuộc TD-01 | Có sao lưu nhưng đến lúc cần không dùng được | Cao | Giai đoạn 1 | AnhVinh66 | B5.2, K6 |
| TD-03 | Bảng `fuel_refills` (lần đổ dầu) chưa có nhật ký thao tác | Bảng ghi tự động từ Vietmap, chưa ưu tiên | Không biết ai sửa / bỏ qua lần đổ dầu | Trung bình | Giai đoạn 1 (bước 1.3) | AnhVinh66 | B6.7 |
| TD-04 | Chưa có **chức năng khôi phục** bản ghi đã xoá từ nhật ký (đang làm tay bằng SQL, runbook mục 8) | Cần thiết kế cẩn thận (đơn nhiều điểm, ảnh) | Xoá nhầm phải nhờ người biết SQL | Trung bình | Giai đoạn 1 (bước 1.4) | AnhVinh66 | B9.2 |
| TD-05 | Edge Function `vietmap` để CORS `*` (cho mọi trang web gọi) | Chưa giới hạn theo tên miền | Trang web lạ có thể gửi yêu cầu kèm phiên đăng nhập của người dùng (vẫn bị kiểm tra quyền) | Trung bình | Giai đoạn 1 (bước 1.5) | AnhVinh66 | B6.10 |
| TD-06 | **Chỉ có một môi trường** (production), chưa có staging | Cần tạo dự án Supabase thứ hai + tên miền phụ | Mọi thay đổi lên thẳng web thật; không thử được trên dữ liệu giả | Cao | Giai đoạn 5 | AnhVinh66 | J1.6 |
| TD-07 | Chưa có **test phân quyền tự động** (đăng nhập từng vai trò, thử đọc / ghi) | Cần staging (TD-06) để không tạo dữ liệu rác trên database thật | Một thay đổi SQL làm hỏng phân quyền mà không ai biết | Cao | Giai đoạn 4–5 | AnhVinh66 | B6.2, B7.4, R01, R02 |
| TD-08 | Thay đổi database chạy tay trong SQL Editor, chưa dùng Supabase CLI migrations | Quy trình hiện tại đủ dùng cho một người | Database thật lệch với file trong repo; quên chạy file | Trung bình | Giai đoạn 5 | AnhVinh66 | A3.5 |
| TD-09 | Chưa có **giám sát** web còn chạy và cảnh báo khi chết | Chưa chọn dịch vụ | Web chết mà không ai biết đến khi nhân viên báo | Trung bình | Giai đoạn 5 | AnhVinh66 | B5.5 |
| TD-10 | Chưa đo **hiệu năng** (thời gian phản hồi mục tiêu, truy vấn nặng, index) | Dữ liệu còn ít | Chậm dần khi dữ liệu tăng | Trung bình | Giai đoạn 5 | AnhVinh66 | B2.1–B2.3, R15 |
| TD-11 | **Chưa rà soát pháp lý**: dữ liệu cá nhân (nhân viên, lái xe, khách, vị trí GPS, ảnh giấy tờ), thời hạn lưu chứng từ thu chi, chính sách huỷ dữ liệu | Cần người có chuyên môn pháp lý | Vi phạm quy định bảo vệ dữ liệu cá nhân / lưu trữ chứng từ | Cao | Giai đoạn 5 — [cần điền] | Chủ doanh nghiệp | C1.6, C3, K8, R13 |
| TD-12 | **Chưa bật bảo vệ nhánh `main`** (thay đổi không bắt buộc qua Pull Request có người duyệt) | Chủ dự án quyết định 01/12/2026: làm một mình, bật lên chỉ thêm thao tác tự duyệt. 5 trạm kiểm tra đã chặn phần lớn lỗi | Thay đổi sai lên web không qua người thứ hai xem | Trung bình | Xem lại khi có thêm người phát triển | AnhVinh66 | I1.7, J1.8 |
| TD-13 | Thiếu spec cho các mục CMS còn lại (Chi tiền, Ngân hàng, Lãi lỗ đã xong 01/12/2026 — giai đoạn 3) và các mục còn lại | Spec viết ngược từ code, cần chủ dự án chốt câu hỏi | Người tiếp quản không biết quy tắc nghiệp vụ nào là chủ ý | Trung bình | Theo kỳ | AnhVinh66 | B7.5, K3 |
| TD-14 | Thiếu test cho `lib/trips.js`, `lib/fuelRefills.js`, `lib/mgmt.js`; logic tính tiền còn nằm trong `chi-tien/page.js`, `dieu-hanh/page.js` | Giai đoạn 4 | Sai số tiền mà không có gì báo | Cao | Giai đoạn 4 | AnhVinh66 | B1.2, B7.3, R11 |
| TD-15 | Chưa vẽ sơ đồ C4 mức 3 (thành phần bên trong) cho module rủi ro cao (thu chi, phân quyền) | Không bắt buộc | Người mới khó hiểu luồng bên trong | Trung bình | Theo kỳ | AnhVinh66 | D3.1 |
| TD-16 | App lái xe chưa có chế độ dùng khi mất mạng | Chưa có yêu cầu cụ thể | Lái xe ở vùng sóng yếu không lưu được ảnh ngay | Trung bình | Theo kỳ | AnhVinh66 | B4.4 |
| TD-17 | README mục "Khu vực nhân viên": bước 4 còn ghi "mọi nhân viên có quyền như nhau" (đã cũ, nay có 5 vai trò), có 2 mục cùng số `3u` | Tài liệu cũ chưa dọn | Người dựng lại hệ thống làm sai bước | Trung bình | Theo kỳ | AnhVinh66 | F1.1 |
| TD-18 | Chưa có quy định phân loại dữ liệu theo mức nhạy cảm và thời hạn lưu / huỷ (bảng mức nhạy cảm đã có trong `docs/kien-truc.md` mục 5.2, chưa có thời hạn) | Phụ thuộc TD-11 | Lưu dữ liệu cá nhân quá lâu | Trung bình | Sau TD-11 | Chủ doanh nghiệp | C1.6 |
| TD-19 | Chi tiền + Ngân hàng: tên người lập / sửa / duyệt / thanh toán (phiếu Chi) , người tải sao kê, người nhập khấu hao / lãi vay do trình duyệt gửi lên, có thể ghi giả. Chốt: database tự điền từ tài khoản đang đăng nhập | Spec Chi tiền (Q2), Ngân hàng (Q4), Lãi lỗ (Q5) chốt 01/12/2026, chưa sửa code | Tên hiển thị trên phiếu sai người (nhật ký vẫn đúng) | Cao | [cần điền] | AnhVinh66 | B6.7 |
| TD-20 | Chi tiền: form phiếu nhiên liệu cảnh báo khi số tiền lệch số lít × đơn giá quá 1.000 đ (không chặn) | Spec Chi tiền chốt 01/12/2026 (Q4), chưa sửa code | Nhập sai số tiền dầu mà không ai thấy ngay | Trung bình | [cần điền] | AnhVinh66 | B1.2, B9.3 |
| TD-21 | Chi tiền: không ai trừ Admin được duyệt phiếu mà chính mình là người sửa lần cuối (database chặn) | Spec Chi tiền chốt 01/12/2026 (Q5), chưa sửa code | Kế toán sửa phiếu người khác xuống dưới hạn mức rồi tự duyệt | Cao | [cần điền] | AnhVinh66 | B9.1 |
| TD-22 | Ngân hàng: khoá cứng sao kê, database chỉ cho sửa cột khách hàng của dòng sao kê | Spec Ngân hàng chốt 01/12/2026 (Q1), chưa sửa code | Kế toán sửa số tiền / ngày một dòng sao kê cho khớp phiếu khai khống (tháng chưa khoá) | **Rất cao** | [cần điền] | AnhVinh66 | B6.7, B9.1 |
| TD-23 | Ngân hàng: không ai được xoá dòng sao kê (kể cả Admin); thêm dòng chỉ qua tải file (bắt buộc tên file nguồn) | Spec Ngân hàng chốt 01/12/2026 (Q2), chưa sửa code | Xoá dòng tiền ra để che khoản chi; chèn dòng giả để khớp phiếu | **Rất cao** | [cần điền] | AnhVinh66 | B6.7, B9.1 |
| TD-24 | Ngân hàng: tài khoản đang có giao dịch thì không ai xoá được (kể cả Admin, database chặn), thay bằng nút "Ngừng dùng" (ẩn khỏi danh sách chọn, giữ sao kê); tài khoản chưa có giao dịch Admin, Kế toán xoá được | Spec Ngân hàng chốt 01/12/2026 (Q3, Q8), chưa sửa code | Xoá một tài khoản = mất toàn bộ sao kê của nó | Cao | [cần điền] | AnhVinh66 | B9.2 |
| TD-25 | Ngân hàng: sao kê bổ sung cho tháng đã khoá — dòng đã có bỏ qua; dòng mới vào danh sách chờ duyệt, cảnh báo Kế toán + Admin tới khi xử lý; chỉ Admin duyệt hoặc từ chối (bắt buộc lý do). Kiểm chứng trước trên môi trường thử | Spec Ngân hàng chốt 01/12/2026 (Q5, Q7), chưa sửa code | Không tải được sao kê bổ sung, hoặc dòng mới lặng lẽ bị bỏ | Cao | Sau TD-06 (staging) | AnhVinh66 | B5.4, B9.1 |
| TD-26 | Ngân hàng: lưu file sao kê gốc vào kho riêng tư (chỉ Admin, Kế toán xem) | Spec Ngân hàng chốt 01/12/2026 (Q6), chưa sửa code | Không có chứng cứ gốc khi tranh chấp / kiểm toán | Trung bình | [cần điền] | AnhVinh66 | C3.2 |
| TD-27 | Đơn hàng: bắt buộc gắn với một xe của công ty (chọn từ Danh sách xe); database chặn đơn không có xe hoặc xe không có trong danh sách; gắn bằng mã xe thay cho chữ biển số (xe đổi biển không mất liên kết). Tạo đơn được để trống xe; database chặn khi đã qua ngày vận chuyển hoặc khi Hoàn thành; cảnh báo đơn chưa có xe; Lãi lỗ có dòng "Đơn chưa gắn xe" | Spec Lãi lỗ chốt 01/12/2026 (Q1, Q7) | Đơn để "Chưa chọn" xe → doanh thu không vào Lãi lỗ theo xe | Cao | [cần điền] | AnhVinh66 | B1.1, B9.1 |
| TD-28 | Lãi lỗ: tính lương lái xe vào chi phí xe (chia theo số ngày lái xe chạy từng xe; khó chia thì cột ước tính riêng) | Spec Lãi lỗ chốt 01/12/2026 (Q2) | Lãi theo xe cao hơn thực tế | Trung bình | [cần điền] | AnhVinh66 | B1.1 |
| TD-29 | Lãi lỗ: khấu hao tự tính từ giá mua, ngày bắt đầu, số năm khấu hao trong hồ sơ xe; sửa tay được | Spec Lãi lỗ chốt 01/12/2026 (Q4) | Khấu hao nhập tay không thống nhất | Trung bình | [cần điền] | AnhVinh66 | B8.2 |
| TD-30 | Lãi lỗ: chặn hàm `vehicle_profit` cho vai trò không phải Admin / Kế toán | Spec Lãi lỗ chốt 01/12/2026 (Q6) | Điều phối xem doanh thu theo xe qua API | Trung bình | [cần điền] | AnhVinh66 | B6.2 |
| TD-31 | Lãi lỗ: cộng phí bến bãi trên đơn (`orders.parking_fee`) vào chi phí xe, cột "Bến bãi" | Spec Lãi lỗ chốt 01/12/2026 (Q8) | Lãi theo xe cao hơn thực tế | Trung bình | [cần điền] | AnhVinh66 | B1.1 |

## Đã xử lý

| # | Việc | Ngày xử lý | Cách xử lý |
|---|---|---|---|
| — | Lỗ hổng thư viện `postcss` mức high | 01/12/2026 | `overrides` trong `package.json`; trạm 2 kiểm tra mỗi lần push |
| — | Chưa có cổng kiểm tra tự động trước deploy | 01/12/2026 | 5 trạm trong `deploy.yml` (giai đoạn 2) |
