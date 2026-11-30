// Đơn hàng: kiểm tra dữ liệu nhập, tìm không dấu, câu báo lỗi (lib/orderForm.js, docs/spec/don-hang.md)
import { describe, expect, it } from 'vitest';
import { deleteErrorText, matchesText, saveErrorText, validateOrder } from '../lib/orderForm';

const single = (o = {}) => ({
  order_type: 'single', customer_id: 'c1', pickup: 'Kho Long Biên', delivery: 'Hải Phòng', fee: '3500000', ship_date: '2026-12-01', ...o,
});
const stop = (s = {}) => ({ customer_id: 'c1', address: 'Bắc Ninh', fee: '1000000', ...s });
const multi = (o = {}) => ({ order_type: 'multi', pickup: 'Kho Long Biên', ship_date: '2026-12-01', stops: [stop(), stop({ customer_id: 'c2' })], ...o });

describe('validateOrder: đơn 1 điểm (REQ-16, REQ-18)', () => {
  it('đủ dữ liệu thì hợp lệ', () => {
    expect(validateOrder(single())).toBeNull();
  });

  it('cước 0 đ vẫn hợp lệ (Q2)', () => {
    expect(validateOrder(single({ fee: '0' }))).toBeNull();
  });

  it('cước bỏ trống thì báo lỗi (Q2)', () => {
    expect(validateOrder(single({ fee: '' }))).toBe('Vui lòng nhập cước phí (nhập 0 nếu không thu cước).');
    expect(validateOrder(single({ fee: '   ' }))).toMatch(/nhập cước phí/);
    expect(validateOrder(single({ fee: undefined }))).toMatch(/nhập cước phí/);
  });

  it('cước âm hoặc không phải số thì báo lỗi', () => {
    expect(validateOrder(single({ fee: '-5' }))).toBe('Cước phí phải là số không âm.');
    expect(validateOrder(single({ fee: 'abc' }))).toBe('Cước phí phải là số không âm.');
  });

  it('thiếu ngày vận chuyển thì báo lỗi (Q3)', () => {
    expect(validateOrder(single({ ship_date: '' }))).toBe('Vui lòng nhập ngày vận chuyển.');
    expect(validateOrder(single({ ship_date: null }))).toBe('Vui lòng nhập ngày vận chuyển.');
  });

  it('thiếu khách, điểm lấy, điểm đến thì báo lỗi', () => {
    expect(validateOrder(single({ customer_id: '' }))).toBe('Vui lòng chọn khách hàng.');
    expect(validateOrder(single({ pickup: '  ' }))).toBe('Vui lòng nhập điểm lấy hàng.');
    expect(validateOrder(single({ delivery: '' }))).toBe('Vui lòng nhập điểm đến.');
  });
});

describe('validateOrder: đơn nhiều điểm (REQ-17, REQ-18)', () => {
  it('đủ dữ liệu thì hợp lệ, cước 0 đ ở một điểm vẫn được', () => {
    expect(validateOrder(multi())).toBeNull();
    expect(validateOrder(multi({ stops: [stop({ fee: '0' })] }))).toBeNull();
  });

  it('báo đúng điểm trả bị thiếu cước', () => {
    expect(validateOrder(multi({ stops: [stop(), stop({ fee: '' })] }))).toBe('Điểm trả #2: vui lòng nhập cước phí (nhập 0 nếu không thu cước).');
  });

  it('báo đúng điểm trả thiếu khách hoặc địa chỉ', () => {
    expect(validateOrder(multi({ stops: [stop({ address: '' }), stop()] }))).toBe('Điểm trả #1: vui lòng chọn khách hàng và nhập địa chỉ.');
  });

  it('thiếu ngày vận chuyển thì báo lỗi (Q3)', () => {
    expect(validateOrder(multi({ ship_date: '' }))).toBe('Vui lòng nhập ngày vận chuyển.');
  });

  it('không có điểm trả nào thì báo lỗi', () => {
    expect(validateOrder(multi({ stops: [] }))).toBe('Cần có ít nhất một điểm trả hàng.');
  });
});

describe('matchesText: tìm kiếm không dấu (REQ-10, Q5)', () => {
  const fields = ['DH0012', 'Công ty Đông Á', 'Hà Nội', null, 'Xi măng'];

  it('gõ không dấu vẫn ra', () => {
    expect(matchesText(fields, 'ha noi')).toBe(true);
    expect(matchesText(fields, 'dong a')).toBe(true);
    expect(matchesText(fields, 'xi mang')).toBe(true);
  });

  it('gõ có dấu, hoa thường lẫn lộn vẫn ra', () => {
    expect(matchesText(fields, 'HÀ NỘI')).toBe(true);
    expect(matchesText(fields, 'dh0012')).toBe(true);
  });

  it('không khớp thì trả false, ô tìm trống thì ra hết', () => {
    expect(matchesText(fields, 'hai phong')).toBe(false);
    expect(matchesText(fields, '   ')).toBe(true);
  });
});

describe('saveErrorText: báo đúng lý do khi lưu lỗi (REQ-25)', () => {
  it('tháng đã khoá sổ: hiện đúng câu từ database', () => {
    const msg = 'Tháng 10/2026 đã khoá sổ, không sửa được số liệu. Nhờ Admin mở khoá nếu cần.';
    expect(saveErrorText({ code: 'P0001', message: msg })).toBe(msg);
  });

  it('không có quyền', () => {
    expect(saveErrorText({ code: '42501' })).toBe('Tài khoản này không được thêm hoặc sửa đơn hàng này.');
  });

  it('chỉ nhắc chạy file SQL khi thiếu bảng / cột', () => {
    expect(saveErrorText({ code: 'PGRST204' })).toMatch(/chạy các file SQL/);
    expect(saveErrorText({ code: '42703' })).toMatch(/chạy các file SQL/);
    expect(saveErrorText({ code: '08006' })).toBe('Không lưu được. Vui lòng thử lại.');
  });
});

describe('deleteErrorText: báo đúng lý do khi xoá lỗi (REQ-27, REQ-29)', () => {
  it('đơn đã có phiếu Thu', () => {
    expect(deleteErrorText({ code: '23503' })).toMatch(/đã có phiếu Thu/);
  });

  it('tháng đã khoá sổ', () => {
    expect(deleteErrorText({ code: 'P0001', message: 'Tháng 10/2026 đã khoá sổ, không xoá được.' })).toBe('Không xoá được: Tháng 10/2026 đã khoá sổ, không xoá được.');
  });

  it('bị chặn quyền (database không báo lỗi, không xoá dòng nào)', () => {
    expect(deleteErrorText(null)).toMatch(/không có quyền xoá/);
  });
});
