// Đơn hàng: kiểm tra dữ liệu nhập, tìm kiếm không dấu, câu báo lỗi khi lưu / xoá.
// Hàm thuần (không gọi Supabase) để test được: tests/orderForm.test.js. Quy tắc theo docs/spec/don-hang.md.
import { norm } from './bank';

const blank = (v) => v === null || v === undefined || String(v).trim() === '';

// Cước phí: bắt buộc gõ số (được gõ 0), không âm (REQ-16, REQ-17, REQ-18)
function feeError(v, prefix) {
  if (blank(v)) return `${prefix}vui lòng nhập cước phí (nhập 0 nếu không thu cước).`;
  const n = Number(v);
  if (Number.isNaN(n) || n < 0) return `${prefix}cước phí phải là số không âm.`;
  return null;
}

// Trả câu báo lỗi đầu tiên, hoặc null nếu hợp lệ. o = dữ liệu form đơn hàng (editing).
export function validateOrder(o) {
  if (blank(o.pickup)) return 'Vui lòng nhập điểm lấy hàng.';
  if (o.order_type === 'multi') {
    if (!o.stops?.length) return 'Cần có ít nhất một điểm trả hàng.';
    for (let i = 0; i < o.stops.length; i++) {
      const st = o.stops[i];
      const p = `Điểm trả #${i + 1}: `;
      if (!st.customer_id || blank(st.address)) return `${p}vui lòng chọn khách hàng và nhập địa chỉ.`;
      const e = feeError(st.fee, p);
      if (e) return e;
    }
  } else {
    if (!o.customer_id) return 'Vui lòng chọn khách hàng.';
    if (blank(o.delivery)) return 'Vui lòng nhập điểm đến.';
    const e = feeError(o.fee, '');
    if (e) return e.charAt(0).toUpperCase() + e.slice(1);
  }
  if (blank(o.ship_date)) return 'Vui lòng nhập ngày vận chuyển.';
  return null;
}

// Tìm kiếm không phân biệt hoa thường và dấu (REQ-10): gõ "ha noi" ra "Hà Nội", "dong" ra "Đông"
export function matchesText(fields, query) {
  const k = norm(query);
  if (!k) return true;
  return fields.some((v) => norm(v).includes(k));
}

const SQL_HINT = 'Không lưu được. Nếu bạn vừa cập nhật tính năng mới, hãy chạy các file SQL mới nhất (multi-stop.sql, stop-codes.sql, order-fees.sql) trên Supabase rồi thử lại.';

// Câu báo lỗi khi lưu đơn (REQ-25)
export function saveErrorText(error) {
  if (!error) return 'Không lưu được. Vui lòng thử lại.';
  if (error.code === 'P0001' && error.message) return error.message; // VD: "Tháng 10/2026 đã khoá sổ…"
  if (error.code === '42501') return 'Tài khoản này không được thêm hoặc sửa đơn hàng này.';
  // Thiếu cột / bảng / quan hệ: database chưa chạy file SQL mới
  if (['PGRST204', 'PGRST200', '42703', '42P01'].includes(error.code)) return SQL_HINT;
  return 'Không lưu được. Vui lòng thử lại.';
}

// Câu báo lỗi khi xoá đơn (REQ-27, REQ-29). error = null nghĩa là database không báo lỗi nhưng không xoá dòng nào (bị chặn quyền).
export function deleteErrorText(error) {
  if (error?.code === '23503') return 'Không xoá được: đơn hàng này đã có phiếu Thu. Hãy xoá phiếu Thu liên quan ở mục Thu tiền trước.';
  if (error?.code === 'P0001' && error.message) return `Không xoá được: ${error.message}`;
  return 'Không xoá được đơn hàng. Tài khoản này có thể không có quyền xoá. Vui lòng thử lại.';
}
