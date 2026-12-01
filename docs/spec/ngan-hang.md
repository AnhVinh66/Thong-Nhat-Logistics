# Spec: Giao dịch ngân hàng (`/nhan-vien/ngan-hang/`)

> Viết ngược từ code ngày 01/12/2026, chủ dự án chốt 8 câu hỏi cùng ngày (mục 8). Các REQ ✗ / ◐ do câu chốt sinh ra là việc sửa code, theo dõi ở `TECH_DEBT.md` (TD-19, TD-22 → TD-26).
> Cột **Hiện tại**: ✓ đã đúng · ◐ làm một phần · ✗ chưa làm. Mọi REQ ◐ / ✗ đều có ghi chú lý do.
> Mức rủi ro (CLAUDE.md, "Dùng AI để sửa code"): **mức 2 — chạm tiền**. Đây là nguồn đối chiếu cho Thu tiền và Chi tiền: sai ở đây thì việc "khớp sao kê" mất ý nghĩa.

**File liên quan:** `app/nhan-vien/ngan-hang/page.js` (danh sách tài khoản, thêm / sửa / xoá tài khoản, tổng quan), `app/nhan-vien/ngan-hang/chi-tiet/page.js` (giao dịch của một tài khoản, bộ lọc, gán khách hàng, khớp lại), `components/staff/StatementUpload.js` (tải file sao kê), `components/staff/AllBankTransactions.js` (cửa sổ "Tất cả giao dịch"), `lib/bank.js` (đọc file sao kê, nhận cột, đọc ngày giờ / số tiền, khớp khách theo nội dung; test ở `tests/bank.test.js`), `supabase/bank.sql`, `supabase/bank-all.sql`, `supabase/reconcile.sql` (khớp với phiếu Thu), `supabase/expenses.sql` (khớp với phiếu Chi), `supabase/roles.sql` (quyền), `supabase/quan-tri.sql` (khoá sổ, nhật ký, số dư cho Bảng điều hành).

---

## 1. Phân quyền

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-01 | Ai được vào trang | Chỉ Admin và Kế toán. Kinh doanh, Điều phối, Lái xe không vào được. | ✓ |
| REQ-02 | Ai xem / ghi giao dịch | Chỉ Admin và Kế toán **xem, thêm, gán khách hàng** cho `bank_transactions` (RLS `is_fin()`, tách 3 quyền select / insert / update). **Không ai có quyền xoá.** Vai trò khác gọi API trực tiếp cũng không đọc được. | ✓ *(`supabase/khoa-sao-ke.sql`, đã chạy trên Supabase 01/12/2026.)* |
| REQ-03 | Ai xem / ghi tài khoản ngân hàng | Thêm / sửa tài khoản, đánh dấu "Ngừng dùng": Admin, Kế toán. **Xem** danh sách tài khoản (tên ngân hàng, số tài khoản, tên chủ): mọi vai trò văn phòng — cần để chọn ngân hàng khi lập phiếu Thu / Chi (chủ dự án chấp nhận, spec Chi tiền câu Q3). Xoá: xem REQ-06. | ✓ |

## 2. Tài khoản ngân hàng

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-04 | Thêm / sửa tài khoản | Tên ngân hàng, số tài khoản (chỉ chữ số, 4–25 số, tự bỏ khoảng trắng), tên tài khoản bắt buộc; ghi chú không bắt buộc. Không trùng (cùng ngân hàng + số tài khoản) — database chặn, báo "đã có trong danh sách". | ✓ |
| REQ-05 | Tổng quan | Mỗi tài khoản: số giao dịch, tổng tiền vào, tổng tiền ra, thời điểm giao dịch cuối, số dư cuối (theo dòng sao kê mới nhất có số dư). | ✓ |
| REQ-06 | Xoá / ngừng dùng tài khoản | *(Chốt Q3, Q8.)* Tài khoản **chưa có giao dịch** (tạo nhầm): Admin, Kế toán xoá được, có hỏi xác nhận. Tài khoản **đang có giao dịch**: **không ai xoá được** (kể cả Admin; database chặn, báo "đã có N giao dịch sao kê, không xoá được"; giao diện báo ngay, không hỏi xác nhận). Thay bằng nút **"Ngừng dùng"**: ẩn khỏi danh sách chọn khi lập phiếu Thu / Chi, sao kê cũ vẫn giữ và xem được, bỏ "Ngừng dùng" được. | ◐ *Chặn xoá: xong (`supabase/khoa-sao-ke.sql`, đã chạy trên Supabase 01/12/2026). Nút "Ngừng dùng": chưa làm — TD-24.* |

## 3. Tải sao kê

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-07 | Đọc file | Nhận `.xlsx`, `.csv`, `.txt` xuất từ internet banking. Tự đoán dòng tiêu đề và cột (ngày giờ, tiền vào, tiền ra / số tiền, số dư, nội dung); người dùng chỉnh lại được; cách đọc được **nhớ theo tài khoản** cho lần sau. | ✓ |
| REQ-08 | Đọc đúng ngày giờ và số tiền | Hiểu các kiểu ngày giờ Việt Nam phổ biến, số tiền có dấu chấm / phẩy; tiền vào > 0, tiền ra < 0; dòng không đọc được thì bỏ và báo số dòng bỏ. Có test (`tests/bank.test.js`). | ✓ |
| REQ-09 | Chống trùng | Một giao dịch = (tài khoản, thời điểm, số tiền, số thứ tự). Tải lại cùng file hoặc file chồng khoảng thời gian không tạo giao dịch trùng; báo số giao dịch đã có từ trước. File chỉ có ngày (không có giờ): các giao dịch cùng ngày cùng số tiền được đánh số thứ tự để không bị coi là trùng. | ✓ |
| REQ-10 | Lưu theo lô | Lưu từng lô; lô lỗi thì báo, các lô trước vẫn giữ, tải lại an toàn (nhờ chống trùng). Ghi tên file nguồn và người tải **thật** (database tự ghi mã người dùng `uploaded_by` và tên theo tài khoản đang đăng nhập, bỏ qua tên trình duyệt gửi). | ◐ *Người tải thật: xong (`supabase/khoa-sao-ke.sql`, đã chạy trên Supabase 01/12/2026). Chốt Q6 — lưu cả **file sao kê gốc** vào kho riêng tư: chưa làm — TD-26.* |
| REQ-11 | Sao kê bổ sung sau khi tháng đã khoá sổ | *(Chốt Q5.)* Tải file có giao dịch rơi vào tháng đã khoá: (a) giao dịch **đã có** thì bỏ qua như bình thường, không báo lỗi; (b) giao dịch **mới** của tháng đã khoá **không** vào thẳng sao kê mà vào danh sách **chờ duyệt**, các dòng khác của file vẫn lưu bình thường; (c) **cảnh báo** cho Kế toán và Admin (trên trang Ngân hàng và Trung tâm cảnh báo) cho tới khi được duyệt — không duyệt thì cảnh báo **vẫn còn**; (d) *(chốt Q7)* **chỉ Admin** duyệt thủ công từng dòng: dòng được duyệt vào sao kê của tháng đã khoá (vẫn giữ khoá cho các số liệu khác), tự khớp phiếu Thu / Chi như dòng thường, ghi nhật ký người duyệt và thời điểm; (e) Admin **từ chối** được, bắt buộc ghi lý do, ghi nhật ký; dòng bị từ chối hết cảnh báo, không vào sao kê nhưng vẫn lưu để tra cứu. | ✗ *Hiện database chặn thêm dòng vào tháng đã khoá; đọc code thấy có thể cả lô bị từ chối (kể cả dòng đã có) — chưa kiểm chứng. Cần thử trên môi trường thử trước khi sửa — TD-25.* |

## 4. Giao dịch của một tài khoản

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-12 | Danh sách | Mỗi giao dịch: thời gian (có / không có giờ), tiền vào / ra, số dư, nội dung, mã Hash, khách hàng đã gán, phiếu Thu / Chi đã khớp. Phân trang. | ✓ |
| REQ-13 | Mã Hash | Dạng `THU_20261116_21021998_83645000_STT_1`: THU / CHI, ngày (giờ Việt Nam), số tài khoản, số tiền, số thứ tự trong ngày cùng số tiền. Database tính (`bank_transactions_v`), không lưu. | ✓ |
| REQ-14 | Bộ lọc và tổng | Lọc khoảng thời gian, nội dung, trạng thái (đã khớp / chưa khớp với phiếu Thu hoặc Chi). Tổng tiền vào, ra, số giao dịch theo bộ lọc do database tính (`bank_totals`). | ✓ |
| REQ-15 | Tất cả giao dịch | Cửa sổ xem giao dịch của mọi tài khoản cùng lúc, cùng bộ lọc và tổng. | ✓ |

## 5. Gán khách hàng và khớp phiếu

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-16 | Tự gán khách theo nội dung | Khi tải sao kê và khi bấm "Khớp lại": đọc nội dung chuyển khoản, tìm mã khách (`KH0003`), mã số thuế, hoặc tên khách → gán `customer_id`. Có test. | ✓ |
| REQ-17 | Gán tay | Admin, Kế toán chọn / bỏ khách hàng cho một giao dịch (nhập mã KH hoặc chọn trong danh sách). | ✓ |
| REQ-18 | Khớp phiếu Thu | Dòng tiền vào khớp **một** phiếu Thu: đúng tài khoản, đúng tổng tiền, đúng ngày (giờ Việt Nam); mỗi dòng chỉ một phiếu; tự khớp lại khi tạo / sửa / xoá phiếu hoặc thêm sao kê. | ✓ |
| REQ-19 | Khớp phiếu Chi | Như REQ-18 cho dòng tiền ra và phiếu Chi Chuyển khoản (chi tiết: `docs/spec/chi-tien.md` REQ-18). | ✓ |

## 6. Kiểm soát

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-20 | Sao kê là dữ liệu gốc, không bị sửa | *(Chốt Q1.)* Thời gian, số tiền, số dư, nội dung, tài khoản, tên file, người tải của giao dịch **không sửa được** sau khi tải lên — kể cả Admin, kể cả sửa trong SQL Editor (trigger `a1_guard`); chỉ được gán / bỏ khách hàng. Dòng sai: không sửa, không xoá; xem `docs/runbook.md` mục 12. | ✓ *(`supabase/khoa-sao-ke.sql`, đã chạy trên Supabase 01/12/2026.)* |
| REQ-21 | Khoá sổ | Tháng đã khoá: không thêm, xoá, đổi thời gian / số tiền / tài khoản / số dư của giao dịch (database `lock_guard`). | ✓ |
| REQ-22 | Nhật ký thao tác | Gán / bỏ khách hàng trên giao dịch, thêm / sửa / xoá tài khoản được ghi vào `audit_log`. Thêm giao dịch (tải sao kê) **không** ghi từng dòng (mỗi dòng có tên file và người tải thật). | ✓ |
| REQ-23 | Báo lỗi | Mọi lệnh gọi database kiểm tra lỗi, báo tiếng Việt; xoá không được thì báo, không cập nhật giao diện như đã xoá. | ✓ |
| REQ-24 | Test | Đọc file sao kê và khớp khách có test. | ✓ *(`tests/bank.test.js`)* |
| REQ-25 | Không xoá, không chèn tay sao kê | *(Chốt Q2.)* **Không ai** (kể cả Admin, kể cả SQL Editor) xoá được dòng sao kê. Thêm dòng chỉ qua chức năng tải file: database bắt buộc có tên file nguồn và tự ghi người tải thật. | ✓ *(`supabase/khoa-sao-ke.sql`, đã chạy trên Supabase 01/12/2026.)* *Giới hạn: database không phân biệt được tên file "thật" với tên tự đặt khi chèn qua API; chứng cứ đầy đủ cần lưu file gốc (TD-26).* |

## 7. Threat model

| Dữ liệu nhạy cảm | Vì sao |
|---|---|
| Toàn bộ giao dịch và số dư tài khoản công ty | Thông tin tài chính mật nhất của công ty |
| Nội dung chuyển khoản | Chứa tên, số tài khoản của khách và nhà cung cấp |
| Số tài khoản công ty | Lộ ra có thể bị dùng để giả mạo yêu cầu chuyển tiền |

| Mối đe doạ | Ai | Cái gì chặn | Còn hở |
|---|---|---|---|
| Xem giao dịch, số dư | Kinh doanh, Điều phối, Lái xe | RLS `is_fin()` trên `bank_transactions`; trang chỉ mở cho Admin, Kế toán | — |
| **Sửa sao kê cho khớp với phiếu khai khống** (đổi số tiền / ngày một dòng tiền ra để khớp phiếu Chi giả) | Kế toán, Admin | Trigger `a1_guard` chặn sửa mọi cột trừ khách hàng; nhật ký; khoá sổ | — |
| **Thêm dòng sao kê giả** qua API (không qua file) để khớp phiếu Thu / Chi | Kế toán, Admin | Bắt buộc tên file nguồn; người tải thật do database ghi (không chối được) | Vẫn chèn được bằng tên file tự đặt — người làm bị ghi lại; lưu file gốc (TD-26) để đối chiếu |
| Xoá dòng sao kê để che một khoản tiền ra | Kế toán, Admin | Không có quyền xoá (RLS) + trigger `a1_guard` chặn cả khi bỏ qua RLS | — |
| Xoá cả tài khoản kèm toàn bộ giao dịch | Kế toán, Admin | Trigger `bank_account_guard` chặn xoá tài khoản đang có giao dịch | — |
| Ghi tên người tải giả | Admin, Kế toán | Database tự ghi người tải theo tài khoản đang đăng nhập | — |
| Một dòng sao kê dùng cho 2 phiếu | Mọi vai trò | Chỉ mục duy nhất trên `collections.bank_transaction_id`, `expenses.bank_transaction_id` | — |
| Người chưa đăng nhập gọi hàm tổng | Bất kỳ ai | `revoke execute … from anon`; RLS | — |

## 8. Câu hỏi đã chốt (01/12/2026)

| # | Câu hỏi | Code lúc viết spec | Chốt |
|---|---|---|---|
| Q1 | Có khoá cứng nội dung sao kê sau khi tải lên không? | Admin, Kế toán sửa được mọi cột qua API ở tháng chưa khoá | **Khoá cứng**: chỉ sửa được cột khách hàng → REQ-20, TD-22. |
| Q2 | Ai được xoá dòng sao kê, có chặn thêm dòng bằng tay không? | Admin, Kế toán xoá và thêm được qua API | **Không ai được xoá** dòng sao kê (kể cả Admin); thêm dòng chỉ qua chức năng tải file → REQ-25, TD-23. |
| Q3 | Kế toán có được xoá tài khoản ngân hàng đang có giao dịch không? | Được, xoá luôn toàn bộ giao dịch | **Chỉ Admin** xoá được tài khoản đang có giao dịch; Kế toán chỉ xoá tài khoản chưa có giao dịch → REQ-06, TD-24. *(Sau đó sửa theo Q8.)* |
| Q4 | Tên người tải sao kê có để database tự điền không? | Trình duyệt gửi tên | **Có**, gộp vào TD-19. |
| Q5 | Tải sao kê có giao dịch của tháng đã khoá sổ thì xử lý thế nào? | Có thể từ chối cả lô (chưa kiểm chứng) | Dòng **đã có** thì bỏ qua; dòng **mới** vào danh sách chờ duyệt, **cảnh báo** cho Kế toán và Admin, **duyệt thủ công** được; không duyệt thì vẫn cảnh báo → REQ-11, TD-25. |
| Q6 | Có lưu lại file sao kê gốc không? | Chỉ lưu tên file | **Có**: lưu file gốc vào kho riêng tư chỉ Admin, Kế toán xem → REQ-10, TD-26. |
| Q7 | Dòng sao kê mới của tháng đã khoá: ai duyệt, có cho từ chối không? | — | **Chỉ Admin duyệt**; có nút **từ chối** (bắt buộc lý do, ghi nhật ký); dòng bị từ chối hết cảnh báo nhưng vẫn lưu để tra cứu → REQ-11, TD-25. |
| Q8 | Q2 (không ai xoá sao kê) mâu thuẫn Q3 (Admin xoá tài khoản có giao dịch → xoá luôn sao kê) | — | **Không ai xoá được tài khoản đang có giao dịch**; thay bằng **"Ngừng dùng"**. Tài khoản chưa có giao dịch thì Admin, Kế toán xoá được → REQ-06, TD-24. |
