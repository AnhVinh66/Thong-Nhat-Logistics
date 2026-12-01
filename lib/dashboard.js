// Phép tính của Bảng điều hành (app/nhan-vien/dieu-hanh/page.js), tách ra để test (tests/dashboard.test.js).
// Số liệu đầu vào do database cộng sẵn (mgmt_vehicle_month, mgmt_overhead_month… trong supabase/quan-tri.sql).
// Lãi lỗ toàn công ty = Doanh thu − Chi phí theo xe − Chi phí chung.
// Chi phí chung (phiếu chi không gắn xe) được chia cho từng xe theo km chạy; chưa có km thì chia theo doanh thu.
import { cusName } from './supabase';
import { addMonth } from './mgmt';

export const COST_FIELDS = ['fuel', 'toll', 'maintenance', 'other', 'depreciation', 'interest'];
const n = (x) => Number(x || 0);
const day = (s) => String(s || '').slice(0, 10);
// "KCN Quế Võ, Bắc Ninh" -> "Bắc Ninh" (phần cuối của địa chỉ)
export const area = (s) => {
  const parts = String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
  return (parts[parts.length - 1] || '—').replace(/^(TP\.?|Thành phố|Tỉnh)\s+/i, '');
};

/**
 * d: { vm, oh, plan, banks, aging, pay, orders, trips, cus (Map id -> khách), veh }  — đúng như trang tải về.
 * month: 'YYYY-MM-01'; daysPassed: số ngày đã qua của tháng (tháng cũ = số ngày của tháng).
 */
export function computeDashboard(d, month, daysPassed) {
  const sumMonth = (m) => {
    const rows = d.vm.filter((r) => day(r.month) === m);
    const revenue = rows.reduce((s, r) => s + n(r.revenue), 0);
    const direct = rows.reduce((s, r) => s + COST_FIELDS.reduce((t, k) => t + n(r[k]), 0), 0);
    const overhead = d.oh.filter((r) => day(r.month) === m).reduce((s, r) => s + n(r.amount), 0);
    return { m, revenue, direct, overhead, cost: direct + overhead, profit: revenue - direct - overhead, orders: rows.reduce((s, r) => s + n(r.order_count), 0) };
  };
  const cur = sumMonth(month);
  const prev = sumMonth(addMonth(month, -1));
  const ly = sumMonth(addMonth(month, -12));
  const trend = Array.from({ length: 12 }, (_, i) => sumMonth(addMonth(month, i - 11)));
  const ohByType = {};
  d.oh.filter((r) => day(r.month) === month).forEach((r) => (ohByType[r.type] = n(r.amount)));

  // Xe trong tháng: chia chi phí chung theo km (chưa có km thì theo doanh thu)
  const rows = d.vm.filter((r) => day(r.month) === month && r.vehicle_id);
  const totalKm = rows.reduce((s, r) => s + n(r.km), 0);
  const byKm = totalKm > 0;
  const vehicles = rows.map((r) => {
    const share = byKm ? n(r.km) / totalKm : cur.revenue > 0 ? n(r.revenue) / cur.revenue : 1 / rows.length;
    const alloc = Math.round(cur.overhead * share);
    const variable = n(r.fuel) + n(r.toll) + n(r.maintenance) + n(r.other);
    const fixed = n(r.depreciation) + n(r.interest) + alloc;
    const cost = variable + fixed;
    const rev = n(r.revenue);
    const contrib = rev - variable;
    const norm = d.veh.find((v) => v.id === r.vehicle_id)?.fuel_norm;
    return {
      id: r.vehicle_id, plate: r.plate, rev, variable, fixed, alloc, cost, profit: rev - cost, km: n(r.km), loaded: n(r.loaded_km),
      days: n(r.active_days), orders: n(r.order_count), litres: n(r.fuel_litres), norm: norm != null ? Number(norm) : null,
      breakEven: contrib > 0 && rev > 0 ? Math.round(fixed / (contrib / rev)) : null,
    };
  }).sort((a, b) => b.profit - a.profit);
  const noVehicle = d.vm.filter((r) => day(r.month) === month && !r.vehicle_id).reduce((s, r) => s + n(r.revenue), 0);

  // Lãi theo khách hàng và tuyến: chi phí mỗi đơn = km chuyến × chi phí/km của xe (chưa có km: theo tỷ lệ cước)
  const tripKm = new Map(d.trips.map((t) => [t.order_id, n(t.loaded_km) + n(t.empty_km) + n(t.return_km)]));
  const vByPlate = new Map(vehicles.map((v) => [v.plate, v]));
  const avgRatio = cur.revenue > 0 ? cur.cost / cur.revenue : 0;
  const byCus = new Map();
  const byRoute = new Map();
  const add = (map, key, label, rev, cost) => {
    const x = map.get(key) || { key, label, rev: 0, cost: 0, orders: 0 };
    x.rev += rev; x.cost += cost; x.orders += 1;
    map.set(key, x);
  };
  d.orders.forEach((o) => {
    const fee = n(o.fee);
    const v = vByPlate.get(o.plate);
    const k = tripKm.get(o.id);
    let cost;
    if (v && k && v.km > 0) cost = (v.cost / v.km) * k;
    else if (v && v.rev > 0) cost = (v.cost * fee) / v.rev;
    else cost = fee * avgRatio;
    const stops = [...(o.order_stops || [])].sort((a, b) => a.position - b.position);
    const dest = o.order_type === 'multi' ? stops[stops.length - 1]?.address : o.delivery;
    const route = `${area(o.pickup)} → ${area(dest)}`;
    add(byRoute, route, route, fee, cost);
    if (o.order_type === 'multi') {
      const tot = stops.reduce((s, st) => s + n(st.fee), 0) || 1;
      stops.forEach((st) => add(byCus, st.customer_id, cusName(d.cus.get(st.customer_id)) || '—', n(st.fee), (cost * n(st.fee)) / tot));
    } else {
      add(byCus, o.customer_id, cusName(d.cus.get(o.customer_id)) || '—', fee, cost);
    }
  });
  const rank = (map) => [...map.values()].map((x) => ({ ...x, profit: x.rev - x.cost })).sort((a, b) => b.profit - a.profit);

  const planRev = d.plan.find((p) => p.kind === 'revenue' && p.key === 'all');
  const planRevSum = d.plan.filter((p) => p.kind === 'revenue' && p.key !== 'all').reduce((s, p) => s + n(p.amount), 0);
  const planCost = d.plan.find((p) => p.kind === 'cost' && p.key === 'all');
  const planCostSum = d.plan.filter((p) => p.kind === 'cost' && p.key !== 'all').reduce((s, p) => s + n(p.amount), 0);

  const fleetDays = vehicles.reduce((s, v) => s + v.days, 0);
  const fleet = {
    count: d.veh.length,
    used: vehicles.filter((v) => v.days > 0).length,
    util: d.veh.length ? fleetDays / (d.veh.length * daysPassed) : null,
    km: totalKm,
    empty: totalKm > 0 ? (totalKm - vehicles.reduce((s, v) => s + v.loaded, 0)) / totalKm : null,
    revKm: totalKm > 0 ? cur.revenue / totalKm : null,
    costKm: totalKm > 0 ? cur.cost / totalKm : null,
  };

  const aging = d.aging.reduce((s, r) => ({ debt: s.debt + n(r.debt), a: s.a + n(r.d0_30), b: s.b + n(r.d30_60), c: s.c + n(r.d60) }), { debt: 0, a: 0, b: 0, c: 0 });
  const overLimit = d.aging.filter((r) => r.credit_limit != null && n(r.debt) > n(r.credit_limit));
  const cash = {
    bank: d.banks.reduce((s, b) => s + n(b.balance), 0),
    approved: d.pay.filter((e) => e.status === 'approved').reduce((s, e) => s + n(e.amount), 0),
    pending: d.pay.filter((e) => e.status === 'pending').reduce((s, e) => s + n(e.amount), 0),
  };
  return {
    cur, prev, ly, trend, ohByType, vehicles, noVehicle, byKm, customers: rank(byCus), routes: rank(byRoute), fleet, aging, overLimit, cash,
    planRev: planRev ? n(planRev.amount) : planRevSum, planCost: planCost ? n(planCost.amount) : planCostSum,
  };
}
