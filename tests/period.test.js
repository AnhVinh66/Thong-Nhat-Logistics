// Kỳ thống kê ngày / tuần / tháng / năm (lib/period.js)
import { describe, expect, it } from 'vitest';
import { dmy, rangeOf, shiftAnchor } from '../lib/period';

describe('rangeOf: khoảng ngày của kỳ', () => {
  it('ngày', () => {
    expect(rangeOf('day', '2026-11-30')).toEqual({ from: '2026-11-30', to: '2026-11-30', label: 'Ngày 30/11/2026' });
  });

  it('tuần tính từ thứ Hai đến Chủ nhật', () => {
    // 30/11/2026 là thứ Hai
    expect(rangeOf('week', '2026-11-30')).toMatchObject({ from: '2026-11-30', to: '2026-12-06' });
    // 06/12/2026 là Chủ nhật, vẫn thuộc cùng tuần
    expect(rangeOf('week', '2026-12-06')).toMatchObject({ from: '2026-11-30', to: '2026-12-06' });
  });

  it('tuần vắt qua năm mới', () => {
    expect(rangeOf('week', '2027-01-01')).toMatchObject({ from: '2026-12-28', to: '2027-01-03' });
  });

  it('tháng: ngày cuối tháng đúng, kể cả tháng 2 năm nhuận', () => {
    expect(rangeOf('month', '2026-11-15')).toMatchObject({ from: '2026-11-01', to: '2026-11-30', label: 'Tháng 11/2026' });
    expect(rangeOf('month', '2026-02-10')).toMatchObject({ from: '2026-02-01', to: '2026-02-28' });
    expect(rangeOf('month', '2028-02-10')).toMatchObject({ from: '2028-02-01', to: '2028-02-29' });
    expect(rangeOf('month', '2026-12-31')).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('năm', () => {
    expect(rangeOf('year', '2026-06-15')).toEqual({ from: '2026-01-01', to: '2026-12-31', label: 'Năm 2026' });
  });
});

describe('shiftAnchor: chuyển sang kỳ trước / sau', () => {
  it('ngày và tuần', () => {
    expect(shiftAnchor('day', '2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftAnchor('day', '2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftAnchor('week', '2026-11-30', -1)).toBe('2026-11-23');
  });

  it('tháng: từ ngày 31 không bị nhảy cóc tháng', () => {
    expect(shiftAnchor('month', '2026-01-31', 1)).toBe('2026-02-01');
    expect(shiftAnchor('month', '2026-03-31', -1)).toBe('2026-02-01');
    expect(shiftAnchor('month', '2026-12-15', 1)).toBe('2027-01-01');
  });

  it('năm', () => {
    expect(shiftAnchor('year', '2026-06-15', -1)).toBe('2025-01-01');
  });
});

describe('dmy', () => {
  it('đổi yyyy-mm-dd sang dd/mm/yyyy', () => {
    expect(dmy('2026-11-05')).toBe('05/11/2026');
  });
});
