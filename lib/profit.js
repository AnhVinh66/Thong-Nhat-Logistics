// Phép tính của trang Lãi lỗ theo xe (app/nhan-vien/lai-lo/page.js), tách ra để test (tests/profit.test.js).
// Spec: docs/spec/lai-lo.md. Số liệu từng xe × tháng do database tính (hàm vehicle_profit trong supabase/lai-lo.sql).
// Lãi lỗ = Doanh thu − (Nhiên liệu + Cầu đường BOT + Bảo dưỡng + Khấu hao + Lãi ngân hàng)

const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// Kỳ báo cáo. anchor = { y, m }: tháng đầu của kỳ. period: 'month' | 'quarter' | 'year'
export function rangeOf(period, { y, m }) {
  if (period === 'month') return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${lastDay(y, m)}`, label: `Tháng ${pad(m)}/${y}` };
  if (period === 'quarter') {
    const q = Math.floor((m - 1) / 3);
    const e = q * 3 + 3;
    return { from: `${y}-${pad(q * 3 + 1)}-01`, to: `${y}-${pad(e)}-${lastDay(y, e)}`, label: `Quý ${q + 1}/${y}` };
  }
  return { from: `${y}-01-01`, to: `${y}-12-31`, label: `Năm ${y}` };
}
// Sang kỳ trước (dir = -1) / kỳ sau (dir = 1)
export function shift(period, { y, m }, dir) {
  const step = period === 'month' ? 1 : period === 'quarter' ? 3 : 12;
  const i = y * 12 + (m - 1) + dir * step;
  return { y: Math.floor(i / 12), m: (i % 12) + 1 };
}

export const PROFIT_FIELDS = ['order_count', 'revenue', 'fuel_cost', 'toll_cost', 'maintenance_cost', 'depreciation', 'interest'];
// Cộng các dòng vehicle_profit (một xe nhiều tháng, nhiều xe, hoặc các dòng đã cộng), tính tổng chi phí và lãi / lỗ
export function sumProfit(rows) {
  const t = Object.fromEntries(PROFIT_FIELDS.map((k) => [k, 0]));
  rows.forEach((r) => PROFIT_FIELDS.forEach((k) => (t[k] += Number(r[k] || 0))));
  t.cost = t.fuel_cost + t.toll_cost + t.maintenance_cost + t.depreciation + t.interest;
  t.profit = t.revenue - t.cost;
  return t;
}
// Tỷ suất = lãi / lỗ ÷ doanh thu, 1 chữ số thập phân, dấu phẩy, dấu trừ dài; không có doanh thu thì gạch
export const profitPct = (t) => (t.revenue > 0 ? `${((t.profit / t.revenue) * 100).toFixed(1).replace('.', ',').replace('-', '−')}%` : '—');
