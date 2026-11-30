# Spec: Thu tiền theo từng đơn con

> Chủ dự án duyệt ngày 30/11/2026. Phạm vi: cách gắn tiền Thu vào đơn hàng và cách hiện "đã thu". Phần còn lại của mục Thu tiền (duyệt phiếu, đối soát ngân hàng, ảnh bill…) chưa có spec.
> Cột **Hiện tại**: ✓ đã đúng · ◐ làm một phần · ✗ chưa làm.

**File liên quan:** `supabase/thu-theo-don-con.sql` (database), `lib/collectionLines.js` (dựng dòng, cộng đã thu; test ở `tests/collectionLines.test.js`), `components/staff/CollectionForm.js` (form Tạo / Sửa phiếu Thu), `app/nhan-vien/thu-tien/page.js`, `app/nhan-vien/don-hang/page.js`, `app/nhan-vien/khach-hang/chi-tiet/page.js`.

**Khái niệm:** đơn nhiều điểm (đơn cha `DH0012`) có các điểm trả, mỗi điểm trả là một **đơn con** (`DH0012-1`, `DH0012-2`…) với khách và cước riêng. Một khách có thể có nhiều đơn con trong cùng một đơn cha.

## Yêu cầu

| REQ | Yêu cầu | Điều kiện "xong" | Hiện tại |
|---|---|---|---|
| R1 | Khoản Thu gắn với đơn con | Khoản Thu (`collection_items`) có cột `stop_id` = đơn con. Đơn nhiều điểm: bắt buộc có đơn con, và đơn con phải thuộc đúng đơn và đúng khách của phiếu Thu. Đơn 1 điểm: không có đơn con. Database kiểm tra, không chỉ giao diện. | ✓ |
| R2 | Chặn thu vượt theo đơn con | Database chặn số thu vượt số còn thiếu của **đúng đơn con đó** (đơn 1 điểm: của đơn), báo lỗi kèm mã, ví dụ "vượt quá số còn thiếu của DH0012-3 (còn thiếu 500.000 đ)". | ✓ |
| R3 | Form Tạo / Sửa phiếu Thu | Sau khi chọn khách, mỗi đơn con của khách là **một dòng riêng** (mã đơn con, tuyến tới đúng điểm trả, cước, đã thu, còn thiếu, ô số tiền, nút "Đủ"). Đơn 1 điểm: một dòng. Khách có 2 đơn con trong một đơn thì phải nhập tiền cho từng đơn con. Tổng tiền gắn phải bằng số tiền thu. Sửa phiếu: các dòng đã gắn được chọn sẵn đúng đơn con; "đã thu" không tính tiền của chính phiếu đang sửa. | ✓ |
| R4 | Trang Đơn hàng | Mỗi đơn con hiện "Đã thu … / Còn …" hoặc "Đã thu đủ" của riêng nó, chỉ tính các khoản Thu gắn với đúng đơn con đó. Dòng đơn cha hiện tổng đã thu của cả đơn. | ✓ |
| R5 | Trang Thu tiền | Danh sách phiếu và chi tiết phiếu ghi đúng mã đơn con đã gắn (`DH0012-3: 1.500.000 đ`) và mô tả của đúng điểm trả đó. | ✓ |
| R6 | Dữ liệu cũ | Chạy `thu-theo-don-con.sql`: khoản Thu cũ của khách có đúng 1 đơn con trong đơn thì gắn thẳng vào đơn con đó. Khách có từ 2 đơn con: **tự chia lần lượt theo thứ tự đơn con** (trả đủ `-1` rồi mới sang đơn con sau), theo thứ tự ngày thu của phiếu; một khoản có thể tách thành nhiều dòng; tổng tiền mỗi phiếu không đổi. File in ra danh sách các phiếu đã tự chia để kiểm tra. *(Chốt theo câu A, phương án 1.)* | ✓ |
| R7 | Test | Test cho việc dựng dòng theo đơn con, cộng đã thu, dựng khoản Thu gửi lên, chọn sẵn khi sửa. | ✓ |
| R8 | Khách hàng → Chi tiết | Bảng đơn của khách tách mỗi đơn con một dòng, đã thu / còn nợ tính theo đơn con. *(Chốt theo câu B.)* | ✓ |
| R9 | Không bỏ đơn con đã có tiền Thu | Khi sửa đơn nhiều điểm, bấm "Xoá điểm này" ở đơn con đã có tiền Thu thì báo "DH0012-3 đã có phiếu Thu … Hãy sửa hoặc xoá phiếu Thu trước" và không bỏ. Database cũng chặn xoá. *(Chốt theo câu C.)* | ✓ |
| R10 | Không làm lệch tiền đã thu khi sửa đơn | Đơn / đơn con đã có tiền Thu: không đổi được khách hàng, không hạ cước xuống thấp hơn số đã thu. Báo lỗi trong form. | ◐ *Chỉ chặn trên giao diện, database chưa chặn.* |

## Ghi chú

- Tổng công nợ, tuổi nợ, hạn mức nợ của khách (`receivable_lines`, `receivable_aging`, `customer_credit`) cộng theo khách trong từng đơn, nên không phải sửa và vẫn đúng.
- Trang Khách hàng (danh sách) vẫn tính nợ theo đơn cha của khách: tổng đúng, chưa tách theo đơn con.
- Chưa chạy `thu-theo-don-con.sql` thì form Thu và trang Khách hàng → Chi tiết báo "Chưa bật thu theo đơn con…", trang Đơn hàng không hiện đã thu. Phải chạy file SQL trước khi deploy.
