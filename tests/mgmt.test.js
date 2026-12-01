import { describe, it, expect } from 'vitest';
import { pad, monthStart, lastDay, addMonth, monthLabel, monthShort, daysAgo, taskCode, signedVnd, pctOf, DEFAULT_SETTINGS } from '../lib/mgmt';
import { orderCode, stopCode } from '../lib/codes';
import { vnd } from '../lib/supabase';

describe('ngày tháng (lib/mgmt.js)', () => {
  it('pad, monthStart', () => {
    expect(pad(3)).toBe('03');
    expect(pad(12)).toBe('12');
    expect(monthStart('2026-11-29')).toBe('2026-11-01');
  });

  it('lastDay: tháng 30, 31 ngày, tháng 2 năm thường và năm nhuận', () => {
    expect(lastDay('2026-11-01')).toBe('2026-11-30');
    expect(lastDay('2026-12-15')).toBe('2026-12-31');
    expect(lastDay('2026-02-01')).toBe('2026-02-28');
    expect(lastDay('2028-02-10')).toBe('2028-02-29');
  });

  it('addMonth: cộng / trừ tháng, chuyển năm', () => {
    expect(addMonth('2026-11-01', 1)).toBe('2026-12-01');
    expect(addMonth('2026-12-01', 1)).toBe('2027-01-01');
    expect(addMonth('2026-01-01', -1)).toBe('2025-12-01');
    expect(addMonth('2026-03-01', -14)).toBe('2025-01-01');
    expect(addMonth('2026-11-29', 0)).toBe('2026-11-01');
  });

  it('monthLabel, monthShort', () => {
    expect(monthLabel('2026-03-01')).toBe('Tháng 03/2026');
    expect(monthShort('2026-03-01')).toBe('T3/26');
  });

  it('daysAgo: số ngày tính từ hôm nay, nhận cả chuỗi có giờ', () => {
    expect(daysAgo('2026-11-20', '2026-11-29')).toBe(9);
    expect(daysAgo('2026-11-29T23:59:00+07:00', '2026-11-29')).toBe(0);
    expect(daysAgo('2026-12-31', '2027-01-01')).toBe(1);
  });
});

describe('mã và số (lib/mgmt.js, lib/codes.js)', () => {
  it('mã giao việc, mã đơn, mã đơn con', () => {
    expect(taskCode(7)).toBe('CV0007');
    expect(taskCode()).toBe('CV0000');
    expect(orderCode(12)).toBe('DH0012');
    expect(orderCode(12345)).toBe('DH12345');
    expect(stopCode(4, 2)).toBe('DH0004-2');
  });

  it('signedVnd: số âm có dấu trừ dài', () => {
    expect(signedVnd(-1234000, vnd)).toBe(`−${vnd(1234000)}`);
    expect(signedVnd(500, vnd)).toBe(vnd(500));
    expect(signedVnd(0, vnd)).toBe(vnd(0));
  });

  it('pctOf: phần trăm 1 chữ số thập phân, dấu phẩy; mẫu số 0 thì gạch', () => {
    expect(pctOf(1, 3)).toBe('33,3%');
    expect(pctOf(-50, 200)).toBe('-25,0%');
    expect(pctOf(5, 0)).toBe('—');
  });

  it('hạn mức duyệt chi mặc định 2.000.000 đ (khớp quan-tri.sql)', () => {
    expect(DEFAULT_SETTINGS.approve_limit).toBe(2000000);
  });
});
