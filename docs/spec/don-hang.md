# Spec: Đơn hàng (`/nhan-vien/don-hang/`)

> Viết ngược từ code ngày 30/11/2026, chủ dự án đã duyệt và chốt 6 câu hỏi (mục 7).
> Cột **Hiện tại**: ✓ đã đúng · ◐ làm một phần · ✗ chưa làm. Mọi REQ ◐ / ✗ đều có ghi chú lý do.
> Khi sửa mục Đơn hàng: đối chiếu thay đổi với file này và cập nhật lại (xem "Quy trình làm tính năng" trong CLAUDE.md).

**File liên quan:** `app/nhan-vien/don-hang/page.js` (danh sách, tìm kiếm, bộ lọc, xoá đơn), `app/nhan-vien/don-hang/OrderForm.js` (cửa sổ Thêm / Sửa đơn, lưu đơn), `app/nhan-vien/don-hang/OrderRows.js` (dòng đơn và đơn con trong bảng), `components/staff/DeliveryDocs.js` (ảnh chứng từ), `components/staff/Role.js` (quyền trên giao diện), `supabase/roles.sql` (quyền trong database), `supabase/order-status.sql` (trạng thái tự động), `supabase/quan-tri.sql` (khoá sổ, hạn mức nợ).

---

## 1. Phân quyền

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-01 | Ai được vào trang | Admin, Kinh doanh, Kế toán, Điều phối vào được. Lái xe không vào được (chỉ dùng app lái xe). | ✓ |
| REQ-02 | Ai thấy đơn nào | Admin, Kế toán, Điều phối thấy mọi đơn. Kinh doanh chỉ thấy đơn mình tạo, hoặc đơn có khách (của đơn hoặc của bất kỳ điểm trả nào) do mình phụ trách. Lọc trong database (RLS), không chỉ ẩn trên giao diện. | ✓ |
| REQ-03 | Ai được thêm đơn | Admin, Điều phối thêm được đơn cho mọi khách. Kinh doanh chỉ thêm được đơn cho khách mình phụ trách (kể cả từng điểm trả của đơn nhiều điểm). **Kế toán không được thêm đơn** (chỉ xem). Kiểm tra cả ở giao diện và database. *(Chốt theo Q1.)* | ✓ |
| REQ-04 | Ai được sửa, xoá đơn | **Sửa:** Admin và Điều phối, với mọi đơn. Khi sửa đơn nhiều điểm, Điều phối được bỏ điểm trả (xoá đơn con). **Xoá cả đơn:** chỉ Admin. Kế toán, Kinh doanh không sửa, không xoá. Vai trò không có quyền thì không thấy nút, và database cũng chặn. *(Chốt theo Q1.)* | ✓ |

## 2. Danh sách đơn hàng

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-05 | Bảng đơn hàng | Mỗi đơn một dòng: mã `DH0001`, khách + SĐT, tuyến (lấy → trả), hàng + khối lượng, xe + biển số + tài xế, ngày vận chuyển (dd/mm/yyyy), trạng thái, cước. Đơn mới nhất ở trên cùng. | ✓ |
| REQ-06 | Đơn nhiều điểm | Dòng đơn cha có nhãn "Nhiều điểm" và số điểm trả. Bên dưới là từng điểm trả (đơn con) với mã `DH0001-1`, `DH0001-2`…, khách, địa chỉ, hàng, trạng thái, cước riêng. | ✓ |
| REQ-07 | Phí phát sinh | Dưới cước hiện "Cầu đường …" và "Bến bãi …" nếu có (> 0). | ✓ |
| REQ-08 | Đã thu / còn nợ | Đơn đã có phiếu Thu: hiện "Đã thu …" và "Còn …" hoặc "Đã thu đủ". **Mỗi điểm trả (đơn con) tính riêng**, kể cả khi cùng một khách có nhiều điểm trong đơn: đã thu của điểm nào chỉ tính từ các khoản Thu gắn với đúng điểm đó. *(Chốt theo Q4. Chi tiết ở `docs/spec/thu-tien.md`.)* | ✓ |
| REQ-09 | Dòng tổng | Cuối bảng: số đơn đang hiện và tổng cước của các đơn đó (theo bộ lọc). | ✓ |
| REQ-10 | Tìm kiếm | Ô tìm theo mã đơn, mã đơn con, tên khách, điểm lấy, điểm trả, loại hàng, biển số, tài xế. Không phân biệt hoa thường, **không phân biệt dấu**: gõ "ha noi" ra "Hà Nội", gõ "dong" ra "Đông". *(Chốt theo Q5.)* | ✓ |
| REQ-11 | Bộ lọc | Lọc theo: trạng thái (Chưa hoàn thành / Hoàn thành); nhân viên kinh doanh phụ trách khách (hoặc "chưa giao cho ai"); tình trạng thu (Đã thu đủ / Thu một phần / Chưa thu / Còn nợ); khoảng ngày vận chuyển (từ – đến). Có nút "Xoá bộ lọc" và dòng "Đang lọc: x / y đơn". | ✓ |
| REQ-12 | Mở từ trang khác | `?q=DH0012` mở trang với ô tìm điền sẵn. `?new=1` mở sẵn form thêm đơn, chỉ với vai trò được thêm đơn. Nút "+ Tạo đơn hàng" ở trang Tổng quan cũng chỉ hiện với vai trò được thêm đơn. | ✓ |
| REQ-13 | Chưa có khách | Chưa có khách hàng nào: nút "Thêm đơn hàng" bị khoá và có dòng nhắc thêm khách trước. | ✓ |
| REQ-14 | Tải dữ liệu lỗi | Không tải được đơn: hiện thông báo lỗi; thiếu bảng điểm trả thì nhắc chạy `multi-stop.sql`. | ✓ |

## 3. Thêm / sửa đơn

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-15 | Kiểu đơn | Chọn "Trả hàng 1 điểm" hoặc "Trả hàng nhiều điểm" khi tạo. Sau khi tạo thì không đổi kiểu được (chỉ hiện nhãn). | ✓ |
| REQ-16 | Đơn 1 điểm — trường nhập | Bắt buộc: khách hàng, điểm lấy hàng, điểm đến, **ngày vận chuyển**, **cước phí** (phải gõ số, được gõ 0). Không bắt buộc: loại hàng, khối lượng (chữ tự do, VD "3 tấn"), xe, tài xế, phí cầu đường, phí bến bãi. *(Chốt theo Q2, Q3.)* | ✓ |
| REQ-17 | Đơn nhiều điểm — trường nhập | Bắt buộc cho cả đơn: điểm lấy hàng, **ngày vận chuyển**. Mỗi điểm trả: khách hàng, địa chỉ và **cước phí** (phải gõ số, được gõ 0) bắt buộc; loại hàng, khối lượng, phí cầu đường, phí bến bãi không bắt buộc. Mặc định có 2 điểm trả; thêm điểm bằng "+ Thêm điểm"; xoá điểm khi còn từ 2 điểm. Cước cả đơn = tổng cước các điểm, hiện ngay khi nhập. *(Chốt theo Q2, Q3.)* | ✓ |
| REQ-18 | Kiểm tra dữ liệu nhập | Thiếu trường bắt buộc, cước bỏ trống, cước âm / không phải số: báo lỗi ngay trong form, nói rõ trường nào (với điểm trả: "Điểm trả #2: …"), không gửi lên database. Đơn cũ thiếu ngày vận chuyển: khi sửa phải nhập ngày mới lưu được. | ✓ |
| REQ-19 | Điểm lấy hàng đã lưu | Chọn từ danh sách điểm đã lưu, hoặc chọn "Nhập điểm lấy hàng mới" để gõ. Nút "+" lưu điểm đang gõ vào danh sách; điểm đã có (không phân biệt hoa thường) thì báo "đã có". | ✓ |
| REQ-20 | Xe và tài xế | Xe chọn từ Danh sách xe (hiện biển số, tải trọng, CBM); lưu kèm chữ "Xe x tấn". Tài xế chọn từ tài khoản vai trò Lái xe cộng danh sách mặc định trong `lib/site.js`. Đơn cũ có xe / tài xế không còn trong danh sách vẫn giữ và hiện được. **Bổ sung 01/12/2026 (spec Lãi lỗ, chốt Q1):** mọi đơn bắt buộc gắn với một xe của công ty, database cũng chặn. | ◐ *Chọn từ danh sách đã đúng; nhưng vẫn lưu được khi để "Chưa chọn", database không bắt buộc và không ràng buộc với bảng xe. Chốt thời điểm (spec Lãi lỗ Q7): tạo đơn được để trống xe, database chặn khi đã qua ngày vận chuyển hoặc khi Hoàn thành. Chưa làm — TD-27.* |
| REQ-21 | Cảnh báo hạn mức nợ | Khi **tạo** đơn: nếu nợ hiện tại của khách + cước đơn này vượt hạn mức nợ Admin đặt, hiện cảnh báo (nợ hiện tại, nợ quá 60 ngày, nợ sau khi thêm, hạn mức) và hỏi "Vẫn tạo đơn hàng?". Đơn nhiều điểm: cộng cước theo từng khách. **Không kiểm tra được hạn mức** (lỗi mạng, thiếu `quan-tri.sql`): vẫn tạo đơn, sau khi tạo hiện cảnh báo đỏ "chưa kiểm tra được hạn mức nợ". *(Chốt theo Q6.)* | ✓ |
| REQ-22 | Mã đơn | Database tự cấp số đơn tăng dần (`DH0001`) và số điểm trả theo đúng thứ tự nhập (`DH0001-1`, `-2`…). Sau khi lưu, báo "Đã tạo DH0012 gồm DH0012-1, DH0012-2." | ✓ |
| REQ-23 | Sửa đơn nhiều điểm giữ mã cũ | Khi sửa: điểm trả cũ giữ nguyên mã và ảnh chứng từ; điểm mới được cấp mã mới; điểm bị bỏ thì xoá cả ảnh của nó. Bỏ điểm đã có ảnh: hỏi xác nhận trước. Điểm đã có tiền Thu: không cho bỏ, không cho đổi khách, không hạ cước dưới số đã thu (`thu-tien.md` R9, R10). Không xoá được điểm đã bỏ: báo cảnh báo đỏ. | ✓ |
| REQ-24 | Không để đơn dở dang | Tạo đơn nhiều điểm mà lưu điểm trả lỗi: tự xoá đơn cha vừa tạo, báo lỗi. | ✓ |
| REQ-25 | Báo lỗi khi lưu | Lưu lỗi: hiện lỗi trong form và không đóng form. Thông báo phải nói đúng lý do: tháng đã khoá sổ (hiện đúng câu từ database), không có quyền, hoặc thiếu file SQL (chỉ khi lỗi là thiếu bảng / cột). | ✓ |

## 4. Xoá đơn

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-26 | Xác nhận | Hỏi "Xoá đơn hàng DH… và toàn bộ ảnh chứng từ? Không thể hoàn tác." trước khi xoá. | ✓ |
| REQ-27 | Đơn đã có phiếu Thu | Không cho xoá; báo xoá phiếu Thu ở mục Thu tiền trước. | ✓ |
| REQ-28 | Không mất ảnh khi xoá lỗi | Chỉ xoá file ảnh chứng từ sau khi đã xoá đơn thành công. Xoá lỗi (kể cả bị chặn vì thiếu quyền) thì báo lỗi, đơn và ảnh còn nguyên. | ✓ |
| REQ-29 | Báo đúng lý do | Đơn thuộc tháng đã khoá sổ: báo "Tháng … đã khoá sổ" (đúng câu từ database). | ✓ |

## 5. Trạng thái và chứng từ giao hàng

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| REQ-30 | Trạng thái tự động | Không ai đổi tay được. Đơn 1 điểm: có ít nhất 1 ảnh chứng từ → Hoàn thành; xoá hết ảnh → Chưa hoàn thành. Đơn nhiều điểm: mỗi điểm trả có ảnh → điểm đó Hoàn thành; đơn cha Hoàn thành khi mọi điểm đều Hoàn thành. Database tự tính và ghi thời điểm hoàn thành. | ✓ |
| REQ-31 | Nút chứng từ | Đơn 1 điểm: nút "Chứng từ (n)" trên dòng đơn. Đơn nhiều điểm: nút trên từng điểm trả. Nút đổi màu khi đã có ảnh. | ✓ |
| REQ-32 | Hai loại chứng từ | "Biên bản giao nhận" và "Ảnh bill khách hàng". Văn phòng tải ảnh không cần vị trí GPS; app lái xe bắt buộc có GPS và ảnh hiện link "Vị trí lúc chụp". Ảnh được nén trước khi tải lên. | ✓ |
| REQ-33 | Ai xem / xoá ảnh | Ai thấy đơn thì xem, tải, xoá được ảnh của đơn đó. Lái xe chỉ xoá được ảnh do chính mình tải. | ✓ |

## 6. Việc còn thiếu

| # | Việc | REQ | Trạng thái |
|---|---|---|---|
| T1 | Lưu đơn lỗi luôn báo "hãy chạy file SQL" | REQ-25 | ✓ Đã sửa |
| T2 | Xoá đơn tháng đã khoá báo sai lý do | REQ-29 | ✓ Đã sửa |
| T3 | Kiểm tra hạn mức nợ lỗi thì bỏ qua im lặng | REQ-21 | ✓ Đã sửa |
| T4 | Thu tiền theo từng điểm trả | REQ-08 | ✓ Đã làm, spec ở `docs/spec/thu-tien.md` |

## 7. Quyết định của chủ dự án (30/11/2026)

- **Q1.** Kế toán không được thêm, không được sửa đơn. Điều phối được thêm và sửa đơn. → REQ-03, REQ-04
- **Q2.** Cước phí bắt buộc phải nhập số, kể cả 0 đ. → REQ-16, REQ-17
- **Q3.** Ngày vận chuyển bắt buộc. → REQ-16, REQ-17
- **Q4.** Mỗi điểm trả tính đã thu riêng, kể cả cùng một khách; đã thu chỉ tính từ khoản Thu gắn với đúng điểm đó. → REQ-08, việc T4
- **Q5.** Tìm kiếm không phân biệt dấu. → REQ-10
- **Q6.** Không kiểm tra được hạn mức nợ thì vẫn cho tạo đơn, kèm cảnh báo. → REQ-21
