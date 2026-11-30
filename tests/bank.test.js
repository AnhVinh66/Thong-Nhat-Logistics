// Đọc sao kê ngân hàng: số tiền, ngày giờ, khớp khách hàng (lib/bank.js)
import { describe, expect, it } from 'vitest';
import { buildMatcher, parseDateTime, parseMoney } from '../lib/bank';

describe('parseMoney: đọc số tiền', () => {
  it('số nguyên với dấu phân cách hàng nghìn kiểu Việt Nam và kiểu quốc tế', () => {
    expect(parseMoney('83.645.000')).toBe(83645000);
    expect(parseMoney('83,645,000')).toBe(83645000);
    expect(parseMoney('1.000')).toBe(1000);
    expect(parseMoney('1,000')).toBe(1000);
  });

  it('có phần thập phân thì làm tròn về đồng', () => {
    expect(parseMoney('83,645,000.00')).toBe(83645000);
    expect(parseMoney('83.645.000,00')).toBe(83645000);
    expect(parseMoney('1,234.56')).toBe(1235);
  });

  it('số âm: dấu trừ đầu, dấu trừ cuối, ngoặc đơn, dấu − (Unicode)', () => {
    expect(parseMoney('-1.000.000')).toBe(-1000000);
    expect(parseMoney('1.000.000-')).toBe(-1000000);
    expect(parseMoney('(1,000)')).toBe(-1000);
    expect(parseMoney('−500.000')).toBe(-500000);
  });

  it('bỏ qua chữ và dấu cộng', () => {
    expect(parseMoney('+500000 VND')).toBe(500000);
    expect(parseMoney('500.000 đ')).toBe(500000);
  });

  it('số từ Excel giữ nguyên, làm tròn', () => {
    expect(parseMoney(250000)).toBe(250000);
    expect(parseMoney(1234.6)).toBe(1235);
  });

  it('ô trống hoặc không có số trả null', () => {
    expect(parseMoney('')).toBeNull();
    expect(parseMoney(null)).toBeNull();
    expect(parseMoney(undefined)).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney(Number.NaN)).toBeNull();
  });
});

describe('parseDateTime: đọc ngày giờ giao dịch', () => {
  it('chuỗi dd/mm/yyyy hh:mm:ss (kiểu Việt Nam)', () => {
    expect(parseDateTime('16/11/2026 16:43:12')).toEqual({ iso: '2026-11-16T16:43:12+07:00', hasTime: true, day: '2026-11-16' });
  });

  it('chuỗi yyyy-mm-dd hh:mm', () => {
    expect(parseDateTime('2026-11-16 16:43')).toEqual({ iso: '2026-11-16T16:43:00+07:00', hasTime: true, day: '2026-11-16' });
  });

  it('chỉ có ngày thì không có giờ', () => {
    const r = parseDateTime('05/01/2026');
    expect(r.day).toBe('2026-01-05');
    expect(r.hasTime).toBe(false);
  });

  it('năm 2 chữ số hiểu là 20xx', () => {
    expect(parseDateTime('05/01/26').day).toBe('2026-01-05');
  });

  it('ngày dạng Date từ Excel (giờ nằm ở các trường UTC)', () => {
    expect(parseDateTime(new Date(Date.UTC(2026, 10, 16, 8, 5, 0))).iso).toBe('2026-11-16T08:05:00+07:00');
  });

  it('số serial Excel (46342 = 16/11/2026)', () => {
    expect(parseDateTime(46342).day).toBe('2026-11-16');
    expect(parseDateTime(46342.5).iso).toBe('2026-11-16T12:00:00+07:00');
  });

  it('giờ nằm ở cột riêng', () => {
    expect(parseDateTime('16/11/2026', '09:30').iso).toBe('2026-11-16T09:30:00+07:00');
    expect(parseDateTime('16/11/2026', 0.75).iso).toBe('2026-11-16T18:00:00+07:00');
  });

  it('không đọc được thì trả null', () => {
    expect(parseDateTime('không phải ngày')).toBeNull();
    expect(parseDateTime('')).toBeNull();
    expect(parseDateTime(null)).toBeNull();
  });
});

describe('buildMatcher: tìm khách hàng từ nội dung chuyển khoản', () => {
  const customers = [
    { id: 'a', customer_no: 3, name: 'Công ty TNHH Minh Tâm', tax_code: '0101234567' },
    { id: 'b', customer_no: 12, name: 'Minh Tâm Logistics', tax_code: '' },
    { id: 'c', customer_no: 20, name: 'Hoà Phát', tax_code: '0109999999' },
  ];
  const match = buildMatcher(customers);

  it('khớp theo mã khách hàng KH0003 / KH3', () => {
    expect(match('THANH TOAN CUOC KH0003 THANG 11')).toBe('a');
    expect(match('tt kh 12')).toBe('b');
  });

  it('khớp theo mã số thuế', () => {
    expect(match('CK tu MST 0109999999 thanh toan')).toBe('c');
  });

  it('khớp theo tên, không phân biệt dấu', () => {
    expect(match('HOA PHAT chuyen tien cuoc')).toBe('c');
  });

  it('hai tên lồng nhau thì nhận tên dài hơn', () => {
    expect(match('MINH TAM LOGISTICS thanh toan')).toBe('b');
  });

  it('không có khách nào khớp thì trả null', () => {
    expect(match('chuyen tien an trua')).toBeNull();
  });
});
