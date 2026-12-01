import { describe, it, expect } from 'vitest';
import { computeDashboard, area } from '../lib/dashboard';

const M = '2026-11-01';
// Số liệu giả: 2 xe trong tháng 11, 1 dòng đơn chưa gắn xe, tháng trước và cùng kỳ năm trước
const base = () => ({
  vm: [
    { month: M, vehicle_id: 'v1', plate: '29A', revenue: 100_000_000, order_count: 10, fuel: 20_000_000, toll: 5_000_000, maintenance: 3_000_000, other: 0, depreciation: 10_000_000, interest: 2_000_000, km: 3000, loaded_km: 2000, active_days: 20, fuel_litres: 900 },
    { month: M, vehicle_id: 'v2', plate: '29B', revenue: 50_000_000, order_count: 5, fuel: 10_000_000, toll: 2_000_000, maintenance: 1_000_000, other: 500_000, depreciation: 8_000_000, interest: 0, km: 1000, loaded_km: 600, active_days: 10, fuel_litres: 300 },
    { month: M, vehicle_id: null, plate: null, revenue: 4_000_000, order_count: 1 },
    { month: '2026-10-01', vehicle_id: 'v1', plate: '29A', revenue: 80_000_000, order_count: 8, fuel: 15_000_000 },
    { month: '2025-11-01', vehicle_id: 'v1', plate: '29A', revenue: 60_000_000, order_count: 6 },
  ],
  oh: [
    { month: M, type: 'salary', amount: 30_000_000 },
    { month: M, type: 'utilities', amount: 2_000_000 },
    { month: '2026-10-01', type: 'salary', amount: 29_000_000 },
  ],
  plan: [{ kind: 'revenue', key: 'all', amount: 160_000_000 }, { kind: 'cost', key: 'fuel', amount: 25_000_000 }, { kind: 'cost', key: 'salary', amount: 30_000_000 }],
  banks: [{ balance: 500_000_000 }, { balance: '20000000' }],
  aging: [
    { customer_id: 'c1', debt: 30_000_000, d0_30: 20_000_000, d30_60: 10_000_000, d60: 0, credit_limit: 25_000_000 },
    { customer_id: 'c2', debt: 5_000_000, d0_30: 0, d30_60: 0, d60: 5_000_000, credit_limit: null },
  ],
  pay: [{ status: 'approved', amount: 7_000_000 }, { status: 'pending', amount: 3_000_000 }, { status: 'pending', amount: 1_000_000 }],
  orders: [
    { id: 'o1', customer_id: 'c1', fee: 60_000_000, plate: '29A', pickup: 'KCN Quế Võ, Bắc Ninh', delivery: 'Cảng Đình Vũ, TP Hải Phòng', order_type: 'single' },
    { id: 'o2', customer_id: null, fee: 40_000_000, plate: '29A', pickup: 'Hoài Đức, Hà Nội', order_type: 'multi', order_stops: [
      { customer_id: 'c1', fee: 10_000_000, address: 'Từ Sơn, Bắc Ninh', position: 1 },
      { customer_id: 'c2', fee: 30_000_000, address: 'Thành phố Hưng Yên, Tỉnh Hưng Yên', position: 2 },
    ] },
    { id: 'o3', customer_id: 'c2', fee: 10_000_000, plate: 'KHONG-CO', pickup: 'Hà Nội', delivery: 'Hà Nam', order_type: 'single' },
  ],
  trips: [{ order_id: 'o1', loaded_km: 100, empty_km: 20, return_km: 30 }],
  cus: new Map([['c1', { id: 'c1', customer_no: 1, name: 'Khách Một' }], ['c2', { id: 'c2', customer_no: 2, name: 'Khách Hai' }]]),
  veh: [{ id: 'v1', plate: '29A', fuel_norm: 30 }, { id: 'v2', plate: '29B', fuel_norm: null }, { id: 'v3', plate: '29C' }],
});

describe('computeDashboard: tổng tháng', () => {
  const c = computeDashboard(base(), M, 30);

  it('doanh thu, chi phí trực tiếp, chi phí chung, lãi lỗ của tháng', () => {
    expect(c.cur.revenue).toBe(154_000_000); // gồm cả đơn chưa gắn xe
    expect(c.cur.direct).toBe(40_000_000 + 21_500_000);
    expect(c.cur.overhead).toBe(32_000_000);
    expect(c.cur.cost).toBe(93_500_000);
    expect(c.cur.profit).toBe(154_000_000 - 93_500_000);
    expect(c.cur.orders).toBe(16);
  });

  it('tháng trước, cùng kỳ năm trước, xu hướng 12 tháng', () => {
    expect(c.prev).toMatchObject({ m: '2026-10-01', revenue: 80_000_000, direct: 15_000_000, overhead: 29_000_000 });
    expect(c.ly).toMatchObject({ m: '2025-11-01', revenue: 60_000_000 });
    expect(c.trend).toHaveLength(12);
    expect(c.trend[0].m).toBe('2025-12-01');
    expect(c.trend[11].m).toBe(M);
  });

  it('chi phí chung theo loại; doanh thu đơn chưa gắn xe', () => {
    expect(c.ohByType).toEqual({ salary: 30_000_000, utilities: 2_000_000 });
    expect(c.noVehicle).toBe(4_000_000);
  });
});

describe('computeDashboard: theo xe', () => {
  it('chia chi phí chung theo km; xếp xe lãi nhiều lên trước', () => {
    const c = computeDashboard(base(), M, 30);
    expect(c.byKm).toBe(true);
    const [v1, v2] = c.vehicles;
    expect(v1.plate).toBe('29A');
    expect(v1.alloc).toBe(24_000_000); // 32tr × 3000/4000 km
    expect(v2.alloc).toBe(8_000_000);
    expect(v1.variable).toBe(28_000_000);
    expect(v1.fixed).toBe(12_000_000 + 24_000_000);
    expect(v1.profit).toBe(100_000_000 - 64_000_000);
    expect(v1.norm).toBe(30);
    expect(v2.norm).toBeNull();
    // Điểm hoà vốn = chi phí cố định ÷ tỷ lệ lãi biến đổi
    expect(v1.breakEven).toBe(Math.round(36_000_000 / (72_000_000 / 100_000_000)));
  });

  it('chưa có km: chia chi phí chung theo doanh thu', () => {
    const d = base();
    d.vm.forEach((r) => { r.km = 0; });
    const c = computeDashboard(d, M, 30);
    expect(c.byKm).toBe(false);
    const v1 = c.vehicles.find((v) => v.plate === '29A');
    expect(v1.alloc).toBe(Math.round(32_000_000 * (100_000_000 / 154_000_000)));
  });

  it('đội xe: số xe, xe có chạy, tỷ lệ dùng xe, km rỗng, doanh thu / chi phí mỗi km', () => {
    const c = computeDashboard(base(), M, 30);
    expect(c.fleet.count).toBe(3);
    expect(c.fleet.used).toBe(2);
    expect(c.fleet.util).toBeCloseTo(30 / (3 * 30));
    expect(c.fleet.km).toBe(4000);
    expect(c.fleet.empty).toBeCloseTo((4000 - 2600) / 4000);
    expect(c.fleet.revKm).toBeCloseTo(154_000_000 / 4000);
  });
});

describe('computeDashboard: khách hàng, tuyến, công nợ, tiền', () => {
  const c = computeDashboard(base(), M, 30);

  it('chi phí đơn theo km chuyến khi có, không thì theo tỷ lệ cước của xe; đơn nhiều điểm chia theo cước điểm trả', () => {
    const v1 = c.vehicles.find((v) => v.plate === '29A');
    const o1Cost = (v1.cost / v1.km) * 150;
    const o2Cost = (v1.cost * 40_000_000) / v1.rev;
    const o3Cost = 10_000_000 * (c.cur.cost / c.cur.revenue);
    const k1 = c.customers.find((x) => x.key === 'c1');
    const k2 = c.customers.find((x) => x.key === 'c2');
    expect(k1.rev).toBe(70_000_000);
    expect(k1.cost).toBeCloseTo(o1Cost + o2Cost * 0.25);
    expect(k1.orders).toBe(2);
    expect(k2.rev).toBe(40_000_000);
    expect(k2.cost).toBeCloseTo(o2Cost * 0.75 + o3Cost);
    expect(k1.label).toBe('KH0001 – Khách Một');
  });

  it('tuyến lấy phần cuối địa chỉ; đơn nhiều điểm lấy điểm trả cuối', () => {
    expect(c.routes.map((r) => r.key).sort()).toEqual(['Bắc Ninh → Hải Phòng', 'Hà Nội → Hà Nam', 'Hà Nội → Hưng Yên'].sort());
  });

  it('kế hoạch: dùng dòng "all" nếu có, không thì cộng các dòng con', () => {
    expect(c.planRev).toBe(160_000_000);
    expect(c.planCost).toBe(55_000_000);
  });

  it('công nợ theo tuổi nợ, khách vượt hạn mức, tiền ngân hàng và phiếu chờ trả', () => {
    expect(c.aging).toEqual({ debt: 35_000_000, a: 20_000_000, b: 10_000_000, c: 5_000_000 });
    expect(c.overLimit.map((r) => r.customer_id)).toEqual(['c1']);
    expect(c.cash).toEqual({ bank: 520_000_000, approved: 7_000_000, pending: 4_000_000 });
  });
});

describe('area', () => {
  it('lấy phần cuối địa chỉ, bỏ chữ TP / Thành phố / Tỉnh', () => {
    expect(area('KCN Quế Võ, Bắc Ninh')).toBe('Bắc Ninh');
    expect(area('Cảng Đình Vũ, TP Hải Phòng')).toBe('Hải Phòng');
    expect(area('Q1, TP. Hồ Chí Minh')).toBe('Hồ Chí Minh');
    expect(area('Tỉnh Hưng Yên')).toBe('Hưng Yên');
    expect(area('')).toBe('—');
  });
});
