import { describe, it, expect } from 'vitest';
import { rangeOf, shift, sumProfit, profitPct, PROFIT_FIELDS } from '../lib/profit';

const row = (o) => ({ order_count: 0, revenue: 0, fuel_cost: 0, toll_cost: 0, maintenance_cost: 0, depreciation: 0, interest: 0, ...o });

describe('sumProfit (spec Lãi lỗ, công thức)', () => {
  it('lãi lỗ = doanh thu − (nhiên liệu + cầu đường + bảo dưỡng + khấu hao + lãi vay)', () => {
    const t = sumProfit([row({ order_count: 3, revenue: 100, fuel_cost: 20, toll_cost: 5, maintenance_cost: 10, depreciation: 15, interest: 4 })]);
    expect(t.cost).toBe(54);
    expect(t.profit).toBe(46);
    expect(t.order_count).toBe(3);
  });

  it('cộng nhiều tháng / nhiều xe; số từ database dạng chuỗi hoặc rỗng vẫn cộng đúng', () => {
    const t = sumProfit([row({ revenue: '1000', fuel_cost: '300' }), row({ revenue: 500, depreciation: null, interest: undefined })]);
    expect(t.revenue).toBe(1500);
    expect(t.cost).toBe(300);
    expect(t.profit).toBe(1200);
  });

  it('lỗ: lãi âm', () => {
    expect(sumProfit([row({ revenue: 100, depreciation: 250 })]).profit).toBe(-150);
  });

  it('cộng lại các dòng đã cộng (dòng tổng) cho cùng kết quả', () => {
    const a = sumProfit([row({ revenue: 100, fuel_cost: 30 })]);
    const b = sumProfit([row({ revenue: 50, interest: 10 })]);
    expect(sumProfit([a, b])).toEqual(sumProfit([row({ revenue: 100, fuel_cost: 30 }), row({ revenue: 50, interest: 10 })]));
  });

  it('không có dòng nào: mọi số = 0', () => {
    const t = sumProfit([]);
    PROFIT_FIELDS.forEach((k) => expect(t[k]).toBe(0));
    expect(t.profit).toBe(0);
  });
});

describe('profitPct', () => {
  it('tỷ suất 1 chữ số thập phân, dấu phẩy, dấu trừ dài', () => {
    expect(profitPct({ revenue: 300, profit: 100 })).toBe('33,3%');
    expect(profitPct({ revenue: 200, profit: -50 })).toBe('−25,0%');
  });
  it('không có doanh thu: gạch', () => {
    expect(profitPct({ revenue: 0, profit: -100 })).toBe('—');
  });
});

describe('rangeOf / shift (kỳ báo cáo)', () => {
  it('tháng, quý, năm', () => {
    expect(rangeOf('month', { y: 2026, m: 2 })).toEqual({ from: '2026-02-01', to: '2026-02-28', label: 'Tháng 02/2026' });
    expect(rangeOf('month', { y: 2028, m: 2 }).to).toBe('2028-02-29');
    expect(rangeOf('quarter', { y: 2026, m: 11 })).toEqual({ from: '2026-10-01', to: '2026-12-31', label: 'Quý 4/2026' });
    expect(rangeOf('quarter', { y: 2026, m: 5 })).toEqual({ from: '2026-04-01', to: '2026-06-30', label: 'Quý 2/2026' });
    expect(rangeOf('year', { y: 2026, m: 7 })).toEqual({ from: '2026-01-01', to: '2026-12-31', label: 'Năm 2026' });
  });
  it('kỳ trước / kỳ sau, chuyển năm', () => {
    expect(shift('month', { y: 2026, m: 1 }, -1)).toEqual({ y: 2025, m: 12 });
    expect(shift('quarter', { y: 2026, m: 10 }, 1)).toEqual({ y: 2027, m: 1 });
    expect(shift('year', { y: 2026, m: 1 }, -1)).toEqual({ y: 2025, m: 1 });
  });
});
