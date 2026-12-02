# Nghiệm thu kiến trúc — Thống Nhất Logistic

> Theo **Checklist kiểm tra kiến trúc hệ thống số 01/2026/CL-CNTT** (ban hành 22-08-2026).
> Phiên bản 1.0 · Ngày đánh giá 02/12/2026 · Người đánh giá: Claude Code (theo yêu cầu chủ dự án) · **Chưa ký**
> Phạm vi: toàn bộ hệ thống Thống Nhất (website công khai + Thống Nhất CMS + app lái xe), mã nguồn tại commit hiện tại của nhánh `main`.
> Kết quả: **Đạt** = có bằng chứng kiểm chứng được · **Một phần** = có nhưng thiếu / chưa xong · **Không đạt** = chưa có · **KAD** = không áp dụng (ghi lý do).
> Mức: **B** = bắt buộc · **K** = khuyến nghị. Hạng mục còn thiếu đều có số TD trong `TECH_DEBT.md`.

---

## Phần I — Chuẩn quốc tế

### A. ISO/IEC/IEEE 42010 — Mô tả kiến trúc

| # | Hạng mục | Mức | KQ | Bằng chứng / ghi chú |
|---|---|---|---|---|
| A1.1 | Liệt kê bên liên quan | B | Đạt | `docs/kien-truc.md` mục 2 |
| A1.2 | Mối quan tâm cụ thể từng bên | B | Đạt | như trên |
| A1.3 | Mối quan tâm xung đột và cách xử lý | K | Đạt | `kien-truc.md` mục 2 (4 xung đột) |
| A1.4 | Ràng buộc bên ngoài | B | Đạt | `kien-truc.md` mục 3 |
| A2.1 | Góc nhìn chức năng (C4 Container) | B | Đạt | `docs/c4.md` mức 2 |
| A2.2 | Góc nhìn dữ liệu: ERD + quyền sở hữu dữ liệu | B | Một phần | Bảng sở hữu dữ liệu theo module (`kien-truc.md` 5.2), `schema.sql`; **chưa có sơ đồ ERD** (TD-37) |
| A2.3 | Góc nhìn triển khai | B | Đạt | `kien-truc.md` 5.3, `c4.md` mức 2 |
| A2.4 | Góc nhìn vận hành (runbook) | B | Đạt | `docs/runbook.md` (14 mục) |
| A2.5 | Góc nhìn bảo mật: threat model + luồng xác thực | B | Một phần | `kien-truc.md` 5.5, `c4.md` 3b; threat model mới có cho 3 mục tiền (`docs/spec/`), chưa có cho các mục khác (TD-13) |
| A2.6 | Mỗi góc nhìn trả lời mối quan tâm | K | Đạt | `kien-truc.md` mục 6 |
| A3.1 | Các góc nhìn không mâu thuẫn | B | Một phần | Viết cùng lúc, dùng chung thuật ngữ `GLOSSARY.md`; **chưa có biên bản rà soát nhất quán** (làm cùng lúc ký biên bản này) |
| A3.2 | Danh mục quyết định kiến trúc | B | Đạt | `docs/adr/` (6 ADR) |
| A3.3 | Từ điển thuật ngữ | B | Đạt | `docs/GLOSSARY.md` |
| A3.4 | Tài liệu có phiên bản, ngày, người duyệt | B | Đạt | Đầu mỗi tài liệu trong `docs/` (người duyệt: chờ ký) |
| A3.5 | Tài liệu cập nhật cùng code | K | Đạt | Tài liệu trong repo, quy định trong `CLAUDE.md` mục "Tài liệu hệ thống" |

### B. ISO/IEC 25010 — Chất lượng

| # | Hạng mục | Mức | KQ | Bằng chứng / ghi chú |
|---|---|---|---|---|
| B1.1 | Đủ chức năng theo đặc tả, có test nghiệm thu | B | Một phần | Spec + test cho Đơn hàng, Thu tiền, Chi tiền, Ngân hàng, Lãi lỗ; mục khác chưa có spec (TD-13) |
| B1.2 | Tính đúng: tiền, thuế, tỷ giá, khối lượng | B | Một phần | Test phép tính tiền trong `lib/` (`tests/`), quy tắc tiền trong database có test (`tests/db/`); còn việc đã chốt chưa làm (TD-19 → TD-31) |
| B1.3 | Không có chức năng thừa | K | Một phần | Chưa rà soát toàn bộ |
| B2.1 | Thời gian phản hồi mục tiêu | B | Đạt | `kien-truc.md` mục 7 (danh sách < 1 s, báo cáo < 3 s) |
| B2.2 | Thông lượng đỉnh theo số liệu thật | B | Một phần | Bảng có trong `kien-truc.md` mục 7, **số liệu thật chờ chủ doanh nghiệp điền** |
| B2.3 | Kiểm tra N+1, thiếu index (EXPLAIN ANALYZE) | B | Đạt | Đo mỗi thứ Hai trên database thật (`scripts/perf/`); lần đầu 03/12/2026: 11/11 truy vấn đạt, chậm nhất 69 ms, không có quét cả bảng lớn, không cần index (`kien-truc.md` mục 7) |
| B2.4 | Báo cáo nặng tách khỏi giao dịch | K | KAD | Quy mô hiện tại báo cáo chạy bằng hàm SQL trong vài ms; xem lại nếu đo thấy chậm |
| B3.1 | Hợp đồng giao tiếp (API contract) có phiên bản | B | Một phần | API do Supabase sinh từ cấu trúc database; `schema.sql` là hợp đồng, có test và đối chiếu với database thật; không có OpenAPI / số phiên bản riêng |
| B3.2 | Thay đổi API không phá bên gọi | B | Một phần | Web và database cùng một chủ, quy trình "chạy SQL trước rồi deploy" (runbook 1, 6) + đối chiếu database thật; không có test hợp đồng riêng |
| B3.3 | Tích hợp bên thứ ba sau lớp adapter | B | Đạt | Vietmap: Edge Function + `lib/vietmap.js`; Google Maps chỉ trong `FareCalculator.js`; Formspree chỉ trong `QuoteForm.js` (ADR-0002, `c4.md` mức 1) |
| B3.4 | Múi giờ, mã hoá ký tự, đơn vị | B | Đạt | `timestamptz` + giờ Việt Nam khi hiển thị, UTF-8, quy ước trong `GLOSSARY.md` mục 8 |
| B4.1 | Kiểm thử với người dùng thật ≥ 3 người / vai trò | B | Không đạt | Chưa có biên bản (TD-38) |
| B4.2 | Thông báo lỗi tiếng Việt, nói rõ phải làm gì | B | Đạt | "Tiêu chuẩn xong" trong `CLAUDE.md`; lỗi nghiệp vụ từ database bằng tiếng Việt (spec REQ-25) |
| B4.3 | Thao tác nguy hiểm có xác nhận và ghi vết | B | Đạt | Hỏi xác nhận trước xoá / duyệt / khoá sổ; `audit_log` (ADR-0006) |
| B4.4 | Dùng được trên thiết bị, đường truyền thực tế | K | Không đạt | App lái xe chưa có chế độ mất mạng (TD-16) |
| B5.1 | Cam kết mức sẵn sàng và khung giờ bảo trì | B | Không đạt | Chưa có cam kết (TD-36); phụ thuộc Supabase Free, Hostinger |
| B5.2 | Sao lưu tự động và đã diễn tập phục hồi | B | Đạt | Sao lưu mỗi đêm (`backup.yml`), diễn tập 02/12/2026 đạt 35/35 bảng (`docs/bien-ban-dien-tap-phuc-hoi.md`), diễn tập tự động mỗi Chủ nhật; biên bản chờ ký |
| B5.3 | Chịu lỗi khi thành phần phụ hỏng | B | Một phần | Deploy thử lại 5 lần; Vietmap hỏng không ảnh hưởng mục khác; không có hàng đợi / circuit breaker (không cần ở kiến trúc hiện tại) |
| B5.4 | Thao tác lặp không tạo dữ liệu trùng | B | Một phần | Sao kê chống trùng, mỗi lần đổ dầu một phiếu, khôi phục không chèn trùng; tạo đơn / phiếu bấm 2 lần chưa có khoá chống trùng |
| B5.5 | Giám sát và cảnh báo | B | Một phần | GitHub gửi email khi sao lưu / deploy / kiểm tra báo đỏ; giám sát web: hướng dẫn xong (runbook 13), **chờ tạo UptimeRobot** (TD-09) |
| B6.1 | Xác thực tập trung, không tự phát hành JWT | B | Đạt | Supabase Auth (ADR-0001), không có code tự chế token |
| B6.2 | Phân quyền phía server cho mọi endpoint | B | Đạt | RLS trên mọi bảng (trạm 4), `tests/db/rls.test.js` |
| B6.3 | Chống IDOR / BOLA | B | Đạt | Lọc theo chủ sở hữu trong policy; test truy cập chéo (Kinh doanh, Lái xe, phiếu Chi) |
| B6.4 | Không có secret trong mã nguồn | B | Đạt | Trạm 1 (gitleaks) + trạm 4 |
| B6.5 | TLS và mã hoá dữ liệu nhạy cảm khi lưu | B | Một phần | HTTPS toàn hệ thống; Supabase mã hoá ổ đĩa; sao lưu mã hoá AES-256; chưa mã hoá theo cột |
| B6.6 | Chống SQL injection | B | Đạt | Truy vấn qua `supabase-js` (tham số hoá); SQL động dùng `format('%I')` / tham số; ESLint bảo mật 0 lỗi |
| B6.7 | Ghi vết không chối bỏ được | B | Đạt | `audit_log` không ai sửa / xoá; sao kê ghi người tải thật |
| B6.8 | Log không chứa dữ liệu nhạy cảm | B | Một phần | Edge Function chỉ log tên lỗi; `audit_log` chứa dữ liệu cá nhân theo thiết kế (để khôi phục) — nêu trong `docs/phap-ly/du-lieu-ca-nhan.md` G5 |
| B6.9 | Thư viện phụ thuộc không có lỗ hổng cao | B | Đạt | Trạm 2 (`npm audit` mức high) |
| B6.10 | Rate limit, CORS không để `*` | B | Một phần | CORS Edge Function giới hạn tên miền (TD-05); rate limit theo mặc định của Supabase Auth, chưa cấu hình riêng |
| B6.11 | Đối chiếu OWASP ASVS L1 (L2 cho mục tiền) | B | Một phần | `docs/asvs.md`: ASVS 5.0 mức 1 ≈ 82% (44 Đạt / 14 Một phần / 4 Không đạt); còn HSTS, FTP, chính sách mật khẩu, làm sạch HTML tin tức (TD-39 → TD-42); mức 2 chưa làm |
| B7.1 | Có người trong công ty hiểu và ký bàn giao | B | Không đạt | Chờ ký (điều kiện K4) |
| B7.2 | Module phân tách, phụ thuộc một chiều | B | Một phần | Module theo nghiệp vụ (`app/nhan-vien/<muc>/`), phép tính trong `lib/`; chưa có công cụ kiểm tra phụ thuộc giữa module |
| B7.3 | Test tự động, độ phủ logic cốt lõi | B | Một phần | 200+ test; phép tính tiền trong `lib/` và quyền database có test; chưa đo % độ phủ |
| B7.4 | Test cho đường thất bại | B | Đạt | Test vai trò sai bị chặn, dữ liệu nhập sai, tháng khoá sổ, vượt hạn mức (`tests/db/`, `tests/orderForm.test.js`) |
| B7.5 | Đặc tả là nguồn sự thật | B | Một phần | Spec cho 5 mục chạm tiền; mục khác chưa có (TD-13) |
| B7.6 | Linter / formatter trong CI | K | Đạt | Trạm 3 (ESLint) |
| B7.7 | Không có code chết | K | Một phần | Chưa rà soát toàn bộ |
| B8.1 | Cấu hình tách khỏi mã nguồn | B | Đạt | Biến môi trường, GitHub Variables / Secrets, `mgmt_settings` |
| B8.2 | Quy tắc biến động không phải sửa code | B | Một phần | Hạn mức duyệt, kế hoạch, khấu hao, lãi vay là dữ liệu; bảng giá cước website nằm trong `lib/site.js` |
| B8.3 | Không khoá chặt vào một nhà cung cấp | K | Một phần | Postgres chuẩn, web tĩnh chuyển hosting được; Auth / Storage gắn Supabase |
| B8.4 | Có đường mở rộng quy mô | K | Một phần | Ghi "khi nào xem lại" trong ADR-0002, 0003 |
| B8.5 | Đa ngôn ngữ | K | KAD | Người dùng chỉ dùng tiếng Việt |
| B9.1 | Chốt chặn nghiệp vụ ở tầng database | B | Một phần | Khoá sổ, hạn mức duyệt, chặn thu vượt, chặn sửa phiếu đã duyệt, sao kê bất biến; còn TD-21 (duyệt phiếu mình vừa sửa), TD-27 (đơn bắt buộc gắn xe) |
| B9.2 | Sai sót phục hồi được | B | Một phần | Khôi phục bản ghi xoá từ nhật ký (TD-04), phiếu Chi hoàn trạng thái; xoá vẫn là xoá thật, ảnh xoá không phục hồi được |
| B9.3 | Cảnh báo dữ liệu bất thường | K | Một phần | Trung tâm cảnh báo, Đối chiếu dầu / cầu đường; TD-20 chưa làm |
| B9.4 | Hàng có điều kiện: chặn khi thiếu chứng từ | B | KAD | Hệ thống không quản lý loại hàng có điều kiện — **chủ doanh nghiệp xác nhận** khi ký |

### C. TOGAF — Kiến trúc doanh nghiệp

| # | Hạng mục | Mức | KQ | Bằng chứng / ghi chú |
|---|---|---|---|---|
| C1.1 | Sơ đồ quy trình nghiệp vụ hiện tại | B | Không đạt | Chưa có (TD-37) |
| C1.2 | Chức năng ánh xạ bước quy trình / phòng ban | B | Một phần | Nhóm chức năng ↔ vai trò (`kien-truc.md` 5.1); chưa có sơ đồ quy trình |
| C1.3 | Năng lực nghiệp vụ và chỉ số hiệu quả | K | Một phần | Bảng điều hành (doanh thu, lãi lỗ, km, công nợ) |
| C1.4 | Danh mục dữ liệu chủ, hệ thống nguồn | B | Một phần | `kien-truc.md` 5.2; Thống Nhất là nguồn duy nhất của dữ liệu của mình |
| C1.5 | Dữ liệu chủ không nhân bản | B | Đạt | Một database; Tiên Phong là hệ thống riêng, dữ liệu riêng |
| C1.6 | Phân loại mức nhạy cảm, quy định lưu / huỷ | B | Một phần | `docs/phap-ly/du-lieu-ca-nhan.md`; thời hạn lưu chờ ý kiến pháp lý (TD-18) |
| C1.7 | Bản đồ ứng dụng toàn công ty | B | Một phần | `c4.md` mức 1 (dịch vụ ngoài); chưa có phần mềm khác của công ty (kế toán, email…) — chủ doanh nghiệp bổ sung |
| C1.8 | Không trùng chức năng giữa các ứng dụng | B | Một phần | Như C1.7 |
| C1.9 | Danh mục công nghệ chuẩn | B | Một phần | ADR-0001 → 0005, `CLAUDE.md`; chưa có quy trình xin ngoại lệ |
| C1.10 | Vòng đời hỗ trợ của thành phần | B | Đạt | Next.js 15, React 19, Node 22, Postgres 15/17 đều còn hỗ trợ; trạm 2 cảnh báo lỗ hổng |
| C2.1 | Người phê duyệt kiến trúc có quyền chặn | B | Một phần | Ô ký trong biên bản này; chưa có quyết định phân công |
| C2.2 | Cổng kiểm soát trước production theo checklist | B | Một phần | 5 trạm CI tự động + biên bản này; hiệu lực khi được ký |
| C2.3 | Danh mục nợ kỹ thuật có hạn, người chịu trách nhiệm | B | Đạt | `TECH_DEBT.md` |
| C2.4 | Quy định dùng AI sinh code | B | Đạt | `CLAUDE.md` mục "Dùng AI để sửa code" |
| C2.5 | Phân tích chênh lệch và lộ trình | K | Một phần | `TECH_DEBT.md` + biên bản này; hạn xử lý nhiều mục còn `[cần điền]` |
| C2.6 | Rủi ro phụ thuộc cá nhân, kế hoạch kế thừa | B | Một phần | `docs/ban-giao.md`, runbook; chưa chỉ định người dự phòng |
| C3.1 | Dữ liệu cá nhân tuân thủ pháp luật | B | Một phần | Hồ sơ + câu hỏi pháp lý (`docs/phap-ly/`); chưa có ý kiến pháp lý (K8, TD-11) |
| C3.2 | Chứng từ điện tử có giá trị pháp lý, lưu trữ | B | Một phần | Như C3.1; chưa lưu file sao kê gốc (TD-26) |
| C3.3 | Dữ liệu thuế lưu đủ hạn, không sửa sau phát sinh | B | Một phần | Khoá sổ, sao kê bất biến; thời hạn lưu chờ pháp lý; sao lưu chỉ 90 ngày (TD-34) |
| C3.4 | Chuyển dữ liệu qua biên giới | B | Một phần | Câu hỏi Q4 (Supabase ở nước ngoài) |
| C3.5 | Chấm công / lương minh bạch | B | Một phần | Câu hỏi Q6 |

## Phần II — Mô hình mô tả

| # | Hạng mục | Mức | KQ | Bằng chứng / ghi chú |
|---|---|---|---|---|
| D1.1 | C4 L1 Context | B | Đạt | `c4.md` mức 1 |
| D1.2 | L1 người không kỹ thuật đọc hiểu | B | Đạt | Chữ tiếng Việt, kèm bảng "dịch vụ ngừng thì sao" — chủ doanh nghiệp xác nhận khi ký |
| D2.1 | C4 L2 Container | B | Đạt | `c4.md` mức 2 |
| D2.2 | Mũi tên ghi giao thức và mục đích | B | Đạt | như trên |
| D2.3 | Sơ đồ khớp thực tế | B | Đạt | Đối chiếu với code, workflow, cấu hình 02/12/2026 |
| D3.1 | L3 cho module rủi ro cao | K | Đạt | `c4.md` 3a (thu chi, sao kê), 3b (phân quyền) |
| D4.1 | L4 Code | — | KAD | Không bắt buộc |
| D5.1 | Sơ đồ trong repo dạng văn bản | B | Đạt | Mermaid trong `docs/c4.md` |
| D5.2 | Chú giải ký hiệu | K | Đạt | `c4.md` đầu file |
| E1.1 | Thư mục `docs/adr/`, đánh số | B | Đạt | 0001 → 0006 |
| E1.2 | Đủ 4 phần mỗi ADR | B | Đạt | |
| E1.3 | Ghi các quyết định lớn đã có | B | Đạt | Supabase, xuất tĩnh, deploy, RLS, JavaScript, nhật ký (microservice: KAD — không dùng) |
| E1.4 | Không sửa ADR cũ | B | Đạt | Quy tắc trong `docs/adr/README.md` |
| E1.5 | Ghi ngày, người quyết định | B | Đạt | |
| E1.6 | Quyết định chi phí / pháp lý được CEO duyệt | B | Một phần | Chờ ký biên bản này (ADR-0001 chọn dịch vụ, TD-06 chấp nhận không staging) |
| F1.1 | README dựng môi trường từ máy trắng | B | Một phần | README đã dọn (TD-17); chưa có người khác thử dựng từ máy trắng |
| F1.2 | Runbook vận hành | B | Đạt | `docs/runbook.md` |
| F1.3 | Sơ đồ luồng dữ liệu nghiệp vụ chính | B | Đạt | `c4.md` 3a |
| F1.4 | Glossary thống nhất thuật ngữ | B | Đạt | `GLOSSARY.md` (không có đối tác tiếng Trung) |
| F1.5 | Danh sách người liên hệ | B | Một phần | `ban-giao.md` mục 3, còn `[cần điền]` |
| F1.6 | Hồ sơ bàn giao | B | Một phần | `ban-giao.md`, còn `[cần điền]` |

## Phần III — Kiểu kiến trúc và thực thi

| # | Hạng mục | Mức | KQ | Bằng chứng / ghi chú |
|---|---|---|---|---|
| G1.1 | Kiểu kiến trúc có lý do gắn yêu cầu phi chức năng | B | Đạt | ADR-0001, 0002, 0004; `kien-truc.md` mục 4 |
| G1.2 | Microservice: đánh giá chi phí vận hành | B | KAD | Không dùng microservice |
| G1.3 | Ranh giới module cưỡng chế bằng công cụ | B | Một phần | Trạm 4 cưỡng chế RLS / nhật ký; chưa kiểm tra phụ thuộc giữa module |
| G1.4 | Module chia theo nghiệp vụ | B | Đạt | `app/nhan-vien/<muc>/` |
| G1.5 | Số module trong năng lực bảo trì | B | Một phần | Một người phụ trách mọi module (rủi ro R05 — xem K4) |
| H1.1 | Phụ thuộc hướng vào trong | B | KAD | Kiến trúc web tĩnh + Supabase, không có tầng Domain kiểu .NET (`kien-truc.md` mục 4); thay bằng trạm 4 |
| H1.2 | Domain không chứa kiểu dữ liệu framework | B | KAD | như trên |
| H1.3 | Quy tắc nghiệp vụ ở Domain, không ở giao diện | B | Đạt | Quy tắc trong database (trigger, hàm) và `lib/` có test; trang chỉ gọi |
| H1.4 | Truy cập dữ liệu qua abstraction | B | Một phần | Trang gọi `supabase-js` trực tiếp; phép tính tách vào `lib/` |
| H1.5 | Kiểm tra ràng buộc kiến trúc tự động trong CI | B | Đạt | Trạm 4 (`scripts/check-arch.mjs`), test database ở trạm 5 |
| H1.6 | Không rò rỉ tầng (DTO / entity) | K | KAD | Không có tầng API riêng |
| I1.1 | Phân loại module theo mức rủi ro | B | Đạt | `CLAUDE.md` (3 mức) |
| I1.2 | Cấm AI tự viết xác thực, token, mã hoá | B | Đạt | `CLAUDE.md`; dùng Supabase Auth, GnuPG cho sao lưu |
| I1.3 | `CLAUDE.md` ghi ràng buộc bắt buộc | B | Đạt | |
| I1.4 | SPEC có threat model | B | Một phần | 3 mục tiền có; mục khác chưa (TD-13) |
| I1.5 | Rà soát bảo mật riêng sau khi code | B | Đạt | Quy định cho mức 2, 3; đã làm cho khoá sao kê (01/12/2026) |
| I1.6 | Không dán dữ liệu thật vào AI | B | Một phần | Có quy định; test và spec chỉ dùng dữ liệu giả; không kiểm chứng được việc đã làm trước đây |
| I1.7 | Mọi thay đổi qua Pull Request có người duyệt | B | Không đạt | Chủ dự án chấp nhận tạm (TD-12); bù bằng 5 trạm CI |
| I1.8 | Tốc độ tạo module trong năng lực review | B | Một phần | Quy định "làm từng mục một" trong `CLAUDE.md` |
| I1.9 | Người nghiệm thu giải thích được module | B | Không đạt | Chờ K4 |
| J1.1 | Quét secret, chặn merge | B | Đạt | Trạm 1 |
| J1.2 | Quét lỗ hổng thư viện, chặn | B | Đạt | Trạm 2 |
| J1.3 | SAST, chặn cảnh báo cao | B | Đạt | Trạm 3 (ESLint + eslint-plugin-security) |
| J1.4 | Chạy test, chặn khi lỗi | B | Đạt | Trạm 5 |
| J1.5 | Kiểm tra ràng buộc kiến trúc, chặn | B | Đạt | Trạm 4 |
| J1.6 | Môi trường staging | B | Không đạt | **Chủ dự án chấp nhận không làm** (TD-06): bù bằng Postgres tạm, file đảo ngược, sao lưu, đối chiếu database thật |
| J1.7 | Quay lui đã diễn tập | B | Một phần | `git revert` (runbook 2) đã dùng được; chưa diễn tập có biên bản |
| J1.8 | Quyền deploy giới hạn theo người, có ghi vết | B | Một phần | Chỉ chủ repo push được; mọi lượt deploy có log trên GitHub Actions; chưa bật bảo vệ nhánh (TD-12) |

## Phần IV — Rủi ro kiến trúc (trạng thái)

| Mã | Rủi ro | Mức ban đầu | Hiện tại | Ghi chú |
|---|---|---|---|---|
| R01 | Phân quyền chỉ ở giao diện | Rất cao | **Đóng** | RLS mọi bảng + test |
| R02 | IDOR | Rất cao | **Đóng** | Lọc theo chủ sở hữu + test truy cập chéo |
| R03 | Tự phát hành JWT | Rất cao | **Không có** | Supabase Auth từ đầu |
| R04 | Secret trong mã nguồn | Cao | **Đóng** | Trạm 1, 4 |
| R05 | Không ai trong công ty hiểu module | Rất cao | **Giảm, còn mở** | Tài liệu, spec, ADR, runbook đã có; đóng khi ký K4 và có người dự phòng (C2.6) |
| R06 | Tài liệu lệch hệ thống | Cao | **Giảm** | Tài liệu trong repo; đối chiếu database thật mỗi tuần |
| R07 | Microservice quá sức | Cao | **Không có** | Không dùng |
| R08 | Dữ liệu chủ trùng lặp | Cao | **Không có** | Một database |
| R09 | Thư viện có lỗ hổng | Cao | **Đóng** | Trạm 2 |
| R10 | Sao lưu chưa từng phục hồi thử | Cao | **Đóng** | Diễn tập 02/12/2026 đạt 35/35 bảng; tự diễn tập mỗi tuần |
| R11 | Sai tiền do thiếu test | Cao | **Giảm** | Test phép tính + test database; còn TD-19 → TD-31 |
| R12 | Log lộ dữ liệu nhạy cảm | TB | **Còn mở** | Nhật ký giữ dữ liệu cá nhân theo thiết kế (G5) |
| R13 | Vi phạm bảo vệ dữ liệu / lưu chứng từ | Cao | **Còn mở** | Chờ ý kiến pháp lý (K8) |
| R14 | Sinh module nhanh hơn năng lực tiếp nhận | Cao | **Giảm** | Quy trình REQ, làm từng mục, 5 trạm CI |
| R15 | Chậm do N+1 / thiếu index | TB | **Đóng (đang theo dõi)** | Lần đo đầu 03/12/2026: mọi truy vấn < 70 ms; đo lại mỗi tuần |

Không còn rủi ro mức **Rất cao** nào ở trạng thái "mở" chưa có biện pháp, trừ R05 (giảm, chờ ký K4).

## Phần V — Cổng nghiệm thu

### K. Điều kiện tối thiểu

| # | Điều kiện | Trạng thái | Còn thiếu |
|---|---|---|---|
| K1 | Toàn bộ hạng mục an toàn thông tin mức B đạt | **Chưa đủ** | B6.5, B6.8, B6.10, B6.11 một phần — khoảng trống cụ thể: TD-39 → TD-42 (`docs/asvs.md`) |
| K2 | C4 L1, L2 khớp thực tế | **Đủ** | — |
| K3 | SPEC đủ dựng lại module | **Đủ cho 5 mục chạm tiền**; mục khác chưa | TD-13 |
| K4 | Người trong công ty ký nhận hiểu và bảo trì được | **Chưa đủ** | Ký mục L dưới đây sau khi đọc `docs/` |
| K5 | CI đủ 5 cổng tự động | **Đủ** | — |
| K6 | Đã diễn tập phục hồi thành công | **Đủ** | Biên bản lần 1 (02/12/2026) — chờ chủ doanh nghiệp ký |
| K7 | Không còn rủi ro Rất cao đang mở | **Đủ** (R05 đã giảm, đóng cùng K4) | — |
| K8 | Rà soát pháp lý cho mục chạm tiền / dữ liệu cá nhân | **Chưa đủ** | Ý kiến người tư vấn cho `docs/phap-ly/du-lieu-ca-nhan.md` |

### Tổng hợp hạng mục bắt buộc (B)

| | Đạt | Một phần | Không đạt | KAD | Tổng (trừ KAD) |
|---|---:|---:|---:|---:|---:|
| Bắt buộc (B) | 56 | 47 | 7 | 4 | 110 |
| Khuyến nghị (K) | 6 | 7 | 1 | 4 | 14 |

Tỷ lệ đáp ứng hạng mục B (Đạt = 1, Một phần = 0,5, trừ KAD): **72,3%**. Tổng số hạng mục đã chấm: 132.

### L. Biên bản kết luận

```
KẾT LUẬN NGHIỆM THU KIẾN TRÚC
Module/Hệ thống: Thống Nhất Logistic (website + Thống Nhất CMS + app lái xe)
Phiên bản: commit ............ (nhánh main)
Ngày đánh giá: 02/12/2026
Người đánh giá: Claude Code (theo yêu cầu chủ dự án); người phụ trách: ...................
Tổng số hạng mục (B): 110   Đạt: 56   Một phần: 47   Không đạt: 7   (KAD: 4)
Rủi ro mức Rất cao còn mở: 0 chưa có biện pháp (R05 đã giảm, đóng khi ký K4)
Điều kiện K1–K8: ☐ Đủ ☒ Chưa đủ (thiếu K1, K4, K8)
Kết luận (đề xuất):
☐ ĐỒNG Ý triển khai
☐ ĐỒNG Ý CÓ ĐIỀU KIỆN — hệ thống đang vận hành; khắc phục K1 (TD-39 → TD-42), K8 (pháp lý)
  và ký K4 trước ngày: ................
☐ KHÔNG ĐỒNG Ý — lý do: ......................................
Người phê duyệt kiến trúc: .................. Ngày: ............
CEO (với hạng mục có tác động chi phí/pháp lý): ..................
```
