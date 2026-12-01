# Spec: Chi tiền (`/nhan-vien/chi-tien/`)

> Viết ngược từ code ngày 01/12/2026, chủ dự án đã duyệt và chốt 6 câu hỏi cùng ngày (mục 8). Các REQ ✗ / ◐ do câu chốt sinh ra (REQ-09, REQ-14, REQ-28) là việc sửa code, theo dõi ở `TECH_DEBT.md` (TD-19 → TD-21).
> Cột **Hiện tại**: ✓ đã đúng · ◐ làm một phần · ✗ chưa làm. Mọi REQ ◐ / ✗ đều có ghi chú lý do.
> Mức rủi ro (CLAUDE.md, "Dùng AI để sửa code"): **mức 2 — chạm tiền**. Sửa mục này: đọc spec trước, cập nhật spec sau, soát bảo mật riêng.

**File liên quan:** `app/nhan-vien/chi-tien/page.js` (danh sách, bộ lọc, cửa sổ xem / duyệt, lần đổ dầu chờ nhập tiền), `components/staff/ExpenseForm.js` (form Đề xuất / Sửa phiếu), `components/staff/Role.js` (`manageAllExpenses`, `viewRefills`), `lib/supabase.js` (`expenseTypes`, `expenseStatus`, `needsVehicle`, `expenseCode`), `lib/fuelRefills.js`, `supabase/expenses.sql` (bảng, quy trình duyệt, khớp sao kê), `supabase/roles.sql` (quyền, mục Chi tiền), `supabase/va-bao-mat.sql` (quyền ảnh hoá đơn), `supabase/quan-tri.sql` (hạn mức duyệt, khoá sổ, nhật ký), `supabase/do-dau.sql` (phiếu từ lần đổ dầu), `supabase/doi-chieu-dau.sql` (số lít, đơn giá), `supabase/chuyen-xe.sql` (loại Phí cầu đường).

---

## 1. Phân quyền

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-01 | Ai được vào trang | Admin, Kinh doanh, Kế toán, Điều phối. Lái xe không vào. | ✓ |
| REQ-02 | Ai thấy phiếu nào | Admin, Kế toán thấy mọi phiếu. Kinh doanh, Điều phối **chỉ thấy phiếu do chính mình lập**. Lọc trong database (RLS `rbac select`), không chỉ giao diện. | ✓ |
| REQ-03 | Ai được lập phiếu | Admin, Kinh doanh, Kế toán, Điều phối lập được; người lập luôn là chính người đăng nhập (database chặn ghi tên người khác vào `created_by`). | ✓ *(Kinh doanh được lập phiếu: chốt Q1)* |
| REQ-04 | Ai được sửa, xoá phiếu | Chỉ phiếu **Chờ duyệt**. Admin, Kế toán: sửa / xoá phiếu Chờ duyệt của mọi người. Kinh doanh, Điều phối: chỉ phiếu của mình. Database chặn cả hai điều kiện. | ✓ |
| REQ-05 | Ai được duyệt | Admin duyệt mọi phiếu. Kế toán chỉ duyệt phiếu **dưới hạn mức** (`mgmt_settings.approve_limit`, mặc định 2.000.000 đ) và **không phải phiếu mình lập**. Kinh doanh, Điều phối không duyệt. Database chặn (`expenses_e_limit`, RLS). Giao diện hiện nút mờ kèm lý do ("Chờ Admin duyệt" / "Không tự duyệt phiếu của mình"). | ✓ |
| REQ-06 | Ai đánh dấu Đã thanh toán, ai hoàn phiếu | Admin, Kế toán. Hoàn từng bước: Đã thanh toán → Đã duyệt → Chờ duyệt. | ✓ |
| REQ-07 | Ảnh hoá đơn | Ai xem được phiếu thì xem / thêm / xoá được ảnh của phiếu đó (kể cả phiếu đã duyệt). Kho ảnh `expense-docs` riêng tư; policy Storage theo quyền xem phiếu (`can_see_expense_file`). | ✓ |

## 2. Lập và sửa phiếu

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-08 | Thông tin phiếu | Loại chi, xe (bắt buộc với Bảo dưỡng, Nhiên liệu, Phí cầu đường), số tiền > 0, hình thức (Tiền mặt / Chuyển khoản), ngân hàng (bắt buộc khi Chuyển khoản), ngày chi, giải trình (≥ 3 ký tự), ảnh hoá đơn (không bắt buộc). Báo lỗi ngay trên form, không gửi lên database. | ✓ |
| REQ-09 | Phiếu nhiên liệu | Bắt buộc nhập số lít (0 < lít < 2000) và đơn giá mỗi lít (theo màn hình cây xăng). Database chặn số lít / đơn giá ở loại chi khác. | ◐ *Chốt Q4: form phải **cảnh báo** (không chặn) khi số tiền lệch số lít × đơn giá quá 1.000 đ. Chưa làm — TD-20.* |
| REQ-10 | Mã phiếu | `PC` + số thứ tự 4 chữ số (`PC0034`), database cấp, không dùng lại. | ✓ |
| REQ-11 | Trạng thái khi tạo | Phiếu mới luôn là Chờ duyệt, xoá mọi thông tin duyệt / thanh toán gửi kèm (database ép, `expenses_a_guard`). | ✓ |
| REQ-12 | Không vừa đổi trạng thái vừa sửa | Database chặn đổi trạng thái cùng lúc với sửa nội dung; chặn sửa nội dung phiếu đã duyệt / đã thanh toán ("Hãy hoàn phiếu về Chờ duyệt trước"). | ✓ |
| REQ-13 | Xoá phiếu | Chỉ phiếu Chờ duyệt; hỏi xác nhận ("Không thể hoàn tác"); xoá cả ảnh hoá đơn. Xoá không được thì báo lỗi và không mất ảnh. Dữ liệu phiếu đã xoá còn trong nhật ký thao tác. | ✓ |
| REQ-14 | Tên người lập / sửa / duyệt / thanh toán | Hiện trên phiếu: người lập, sửa lần cuối, người duyệt, người thanh toán kèm thời điểm. Tên phải đúng người thật đã làm. | ◐ *Thời điểm do database ghi. Nhưng **tên** (`created_by_name`, `updated_by_name`, `approved_by_name`, `paid_by_name`) do trình duyệt gửi lên, người có quyền sửa phiếu có thể ghi tên khác . Chốt Q2: database phải tự điền các tên này từ tài khoản đang đăng nhập, bỏ qua tên trình duyệt gửi. Chưa làm — TD-19. Người thật vẫn được ghi đúng trong nhật ký thao tác.* |

## 3. Danh sách và bộ lọc

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-15 | Bảng phiếu chi | Mỗi phiếu một dòng: ngày chi + mã + giờ tạo, dấu đối chiếu sao kê, mục đích (loại + biển số), nội dung, hình thức + ngân hàng, số tiền, trạng thái (kèm "Cần Admin duyệt" khi ≥ hạn mức), người tạo, thao tác. Mới nhất ở trên. | ✓ |
| REQ-16 | Thẻ tổng | Tổng chi, Chờ duyệt, Đã duyệt, Đã thanh toán: số phiếu và tổng tiền **theo bộ lọc đang chọn**. | ✓ |
| REQ-17 | Bộ lọc | Tìm theo mã, mục đích, nội dung, người tạo; lọc trạng thái (thêm "Chờ tôi duyệt", "Chờ nhập tiền"), loại chi, hình thức, đối chiếu (đã khớp / chưa khớp), khoảng ngày. | ✓ |

## 4. Đối chiếu sao kê ngân hàng

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-18 | Tự khớp | Phiếu Chuyển khoản tự gắn với **một** dòng sao kê **tiền ra** cùng ngân hàng, cùng số tiền, cùng ngày (giờ Việt Nam). Mỗi dòng sao kê chỉ khớp một phiếu (database: chỉ mục duy nhất). Khớp cả khi phiếu tạo trước hay sao kê tải lên trước. Xoá / sửa phiếu thì dòng sao kê được thả ra cho phiếu khác. | ✓ |
| REQ-19 | Hiển thị | ✓ xanh = đã khớp (ghi ngân hàng, ngày giờ, số tiền); ✕ đỏ = chưa khớp kèm lý do cụ thể (chưa chọn ngân hàng / có dòng cùng tiền nhưng khác ngày / dòng đã bị phiếu khác dùng / chưa có dòng nào); – xám = tiền mặt, không đối chiếu. | ✓ |

## 5. Lần đổ dầu chờ nhập tiền

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-20 | Hiện lần đổ dầu | Admin, Kế toán, Điều phối thấy các lần đổ dầu (từ cảm biến Vietmap) chưa có phiếu chi, ở đầu danh sách, nhãn "Chờ nhập tiền". Mở trang thì tự lấy lần đổ mới từ Vietmap; lỗi Vietmap thì báo, phần còn lại của trang vẫn dùng được. | ✓ |
| REQ-21 | Nhập số tiền | Bấm "Nhập số tiền" mở form đã điền sẵn loại Nhiên liệu, xe, ngày, nội dung. Database chặn: lần đổ đã có phiếu, sai xe, sai loại chi, người không có quyền; mỗi lần đổ chỉ một phiếu; không đổi liên kết về sau. Xoá phiếu thì lần đổ quay lại "Chờ nhập tiền". | ✓ |
| REQ-22 | Bỏ qua | Admin, Kế toán bỏ qua được một lần đổ (khi đã có phiếu nhập tay), có hỏi xác nhận. | ✓ |

## 6. Kiểm soát

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-23 | Khoá sổ | Tháng đã khoá: không sửa được ngày, số tiền, hình thức, loại, xe, ngân hàng, nội dung, số lít, đơn giá; phiếu chỉ được đi tiếp (Chờ duyệt → Đã duyệt → Đã thanh toán), không hoàn lại. Database chặn (`quan-tri.sql` mục 4). | ✓ |
| REQ-24 | Nhật ký thao tác | Mọi thêm / sửa / xoá phiếu chi được ghi vào `audit_log` (mã `PC…`). | ✓ |
| REQ-25 | Báo lỗi | Mọi lệnh gọi database kiểm tra lỗi; lỗi nghiệp vụ từ database (`P0001`) hiện nguyên câu tiếng Việt; lỗi khác hiện "Không … được. Vui lòng thử lại." và không cập nhật giao diện như đã thành công. | ✓ |
| REQ-26 | Dùng cho báo cáo | Lãi lỗ theo xe, Bảng điều hành chỉ tính phiếu **Đã duyệt** và **Đã thanh toán**; loại **Tạm ứng** không tính là chi phí. | ✓ |
| REQ-27 | Test | Phép tính trong mục này có test tự động; quyền của mục có test trên database tạm. | ✓ *`lib/expenses.js` (`canApprove`, `reconOf`, `expenseSums`) — `tests/expenses.test.js`; quyền xem / lập / duyệt / hạn mức / khoá sổ — `tests/db/rls.test.js` (01/12/2026).* |
| REQ-28 | Không duyệt phiếu mình vừa sửa | Không ai trừ Admin được duyệt phiếu mà chính mình là **người sửa lần cuối** (chốt Q5), giống quy tắc không tự duyệt phiếu mình lập. Database chặn; giao diện hiện nút mờ kèm lý do. | ✗ *Chưa làm — TD-21. Hiện Kế toán sửa được số tiền phiếu người khác xuống dưới hạn mức rồi duyệt.* |

## 7. Threat model (ai có thể làm gì sai, và cái gì chặn)

| Dữ liệu nhạy cảm | Vì sao |
|---|---|
| Số tiền, nội dung chi, người nhận tiền trong giải trình | Thông tin tài chính nội bộ |
| Ảnh hoá đơn | Có thể chứa tên, số tài khoản, mã số thuế của bên thứ ba |
| Số tài khoản ngân hàng công ty (`bank_accounts`) | Hiện cho mọi vai trò văn phòng khi chọn ngân hàng — chủ dự án chấp nhận (chốt Q3) |

| Mối đe doạ | Ai | Cái gì chặn | Còn hở |
|---|---|---|---|
| Xem phiếu chi của người khác (đổi `id` khi gọi API) | Kinh doanh, Điều phối | RLS `rbac select` lọc theo `created_by` | — |
| Xem / tải ảnh hoá đơn của phiếu người khác (đoán đường dẫn) | Kinh doanh, Điều phối | Storage policy `can_see_expense_file` (vá 30/11/2026) | — |
| Tự duyệt phiếu mình lập | Kế toán | Trigger `expenses_e_limit` | — |
| Duyệt phiếu lớn vượt hạn mức | Kế toán | Trigger `expenses_e_limit` | Kế toán có thể sửa phiếu Chờ duyệt của người khác cho **dưới** hạn mức rồi duyệt (được ghi nhật ký) — sẽ chặn theo REQ-28 (TD-21) |
| Sửa số tiền sau khi duyệt | Mọi vai trò | Trigger `expenses_a_guard` (phải hoàn về Chờ duyệt — chỉ Admin, Kế toán làm được, và lại phải duyệt lại) | — |
| Ghi tên người duyệt giả | Admin, Kế toán; người lập (tên người lập) | Nhật ký thao tác ghi người thật | Tên hiện trên phiếu có thể sai — sẽ sửa theo REQ-14 (TD-19) |
| Lập phiếu ghi người lập là người khác | Mọi vai trò | RLS `with check (created_by = auth.uid())` | Tên hiển thị `created_by_name` vẫn sửa được — sẽ sửa theo REQ-14 (TD-19) |
| Sửa số liệu tháng đã quyết toán | Mọi vai trò trừ Admin mở khoá | Khoá sổ (`lock_guard`) | — |
| Một dòng sao kê dùng cho 2 phiếu (khai khống) | Mọi vai trò | Chỉ mục duy nhất `expenses_bank_txn_key` | — |
| Xoá phiếu để xoá dấu vết | Người có quyền xoá | Chỉ xoá được phiếu Chờ duyệt; nhật ký giữ dữ liệu cũ | Ảnh hoá đơn bị xoá theo, không còn trong nhật ký |
| Người chưa đăng nhập gọi API | Bất kỳ ai | RLS chỉ cho `authenticated`; tắt đăng ký công khai | — |

## 8. Câu hỏi đã chốt (01/12/2026)

| # | Câu hỏi | Code lúc viết spec | Chốt |
|---|---|---|---|
| Q1 | Nhân viên kinh doanh có được lập phiếu Chi không? | Được (chỉ thấy / sửa phiếu của mình) | **Giữ như hiện tại**: Kinh doanh lập được phiếu Chi của mình (REQ-02, REQ-03). |
| Q2 | Tên người lập / sửa / duyệt / thanh toán có cần chống ghi giả không? | Trình duyệt gửi tên lên, sửa được | **Có**: database tự điền các tên từ tài khoản đang đăng nhập, bỏ qua tên trình duyệt gửi → REQ-14, TD-19. |
| Q3 | Kinh doanh, Điều phối có nên thấy đầy đủ số tài khoản ngân hàng công ty không? | Thấy đủ tên ngân hàng, số tài khoản, tên chủ tài khoản | **Giữ như hiện tại**: Kinh doanh và Điều phối được thấy đầy đủ số tài khoản khi chọn ngân hàng (cần để chuyển khoản đúng tài khoản). |
| Q4 | Phiếu nhiên liệu: số tiền có phải bằng số lít × đơn giá không? | Không kiểm tra | **Cảnh báo** trong form khi lệch quá 1.000 đ, không chặn → REQ-09, TD-20. |
| Q5 | Kế toán có được sửa phiếu Chờ duyệt của người khác rồi tự duyệt không? | Được | **Chặn**: không ai trừ Admin được duyệt phiếu mà chính mình là người sửa lần cuối → REQ-28, TD-21. |
| Q6 | Ảnh hoá đơn của phiếu đã xoá có cần giữ lại không? | Xoá phiếu thì xoá luôn ảnh | **Giữ như hiện tại** (chỉ xoá được phiếu Chờ duyệt) (REQ-13). |
