// Thưởng doanh số lái xe theo ngày và doanh thu đơn tính cho lái xe (lib/driver.js)
import { describe, expect, it } from 'vitest';
import { dailyBonus, orderRevenue } from '../lib/driver';

describe('dailyBonus: thưởng theo doanh thu ngày', () => {
  it('dưới 2.000.000 đ không có thưởng', () => {
    expect(dailyBonus(0)).toBe(0);
    expect(dailyBonus(1999999)).toBe(0);
    expect(dailyBonus(null)).toBe(0);
    expect(dailyBonus(undefined)).toBe(0);
  });

  it('2.000.000 – 2.999.999 đ thưởng 100.000 đ', () => {
    expect(dailyBonus(2000000)).toBe(100000);
    expect(dailyBonus(2999999)).toBe(100000);
  });

  it('3.000.000 – 5.000.000 đ thưởng 200.000 đ (đúng 5.000.000 vẫn là 200.000)', () => {
    expect(dailyBonus(3000000)).toBe(200000);
    expect(dailyBonus(5000000)).toBe(200000);
  });

  it('trên 5.000.000 đ thưởng 300.000 đ', () => {
    expect(dailyBonus(5000001)).toBe(300000);
    expect(dailyBonus(20000000)).toBe(300000);
  });

  it('nhận cả doanh thu dạng chuỗi (giá trị đọc từ database)', () => {
    expect(dailyBonus('3500000')).toBe(200000);
  });
});

describe('orderRevenue: doanh thu đơn cho lái xe', () => {
  it('đơn 1 điểm đã Hoàn thành: done = cả cước', () => {
    expect(orderRevenue({ order_type: 'single', fee: '1500000', status: 'done' })).toEqual({ total: 1500000, done: 1500000 });
  });

  it('đơn 1 điểm chưa Hoàn thành: done = 0', () => {
    expect(orderRevenue({ order_type: 'single', fee: 1500000, status: 'running' })).toEqual({ total: 1500000, done: 0 });
  });

  it('đơn nhiều điểm: total = tổng cước các điểm, done = cước các điểm đã Hoàn thành', () => {
    const o = {
      order_type: 'multi',
      fee: 999,
      order_stops: [
        { fee: 1000000, status: 'done' },
        { fee: '500000', status: 'running' },
        { fee: 700000, status: 'done' },
      ],
    };
    expect(orderRevenue(o)).toEqual({ total: 2200000, done: 1700000 });
  });

  it('đơn nhiều điểm chưa có điểm trả: dùng cước của đơn, done = 0', () => {
    expect(orderRevenue({ order_type: 'multi', fee: 800000, order_stops: [] })).toEqual({ total: 800000, done: 0 });
  });
});
