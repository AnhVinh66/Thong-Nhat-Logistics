import { describe, it, expect } from 'vitest';
import { deliveryPoints, pointCount, computeDay, dayReady, DEPOT } from '../lib/trips';

// Toạ độ giả: bãi xe, điểm lấy hàng P (~7 km), điểm trả D (~100 km)
const P = { lat: 21.03, lng: 105.8 };
const D = { lat: 20.86, lng: 106.68 };
const DAY = '2026-11-20';
const t = (hhmm) => `${DAY} ${hhmm}:00`;
const ms = (hhmm) => Date.parse(`${DAY}T${hhmm}:00+07:00`);
const stop = (from, to, at, address = '') => ({ from: t(from), to: t(to), seconds: (ms(to) - ms(from)) / 1000, x: at.lng, y: at.lat, address });
const pt = (hhmm, at, v = 40) => ({ t: t(hhmm), x: at.lng, y: at.lat, v });
const photo = (hhmm, at, extra = {}) => ({ kind: 'bien_ban', lat: at.lat, lng: at.lng, taken_at: new Date(ms(hhmm)).toISOString(), ...extra });

// Hành trình: đỗ ở bãi qua đêm → 07:00 rời bãi → 07:30–08:00 dừng lấy hàng ở P → 09:00–09:20 trả hàng ở D → 10:30 về bãi
const history = [pt('06:59', DEPOT, 0), pt('07:00', DEPOT), pt('07:30', P), pt('08:00', P), pt('09:00', D), pt('09:20', D), pt('10:30', DEPOT), pt('10:31', DEPOT, 0)];
const baseStops = [stop('00:00', '07:00', DEPOT), stop('09:00', '09:20', D, 'Kho khách'), stop('10:30', '23:00', DEPOT)];
const order = (extra = {}) => ({ id: 'o1', order_type: 'single', status: 'done', delivery_photos: [photo('09:05', D)], ...extra });

describe('deliveryPoints', () => {
  it('lấy ảnh biên bản có GPS sớm nhất của từng điểm trả, bỏ ảnh bill và ảnh không có GPS, sắp theo giờ', () => {
    const o = {
      delivery_photos: [
        photo('10:00', D, { stop_id: 's2' }),
        photo('09:10', P, { stop_id: 's1' }),
        photo('09:05', D, { stop_id: 's1' }),
        { kind: 'bill', lat: 1, lng: 1, taken_at: new Date(ms('08:00')).toISOString(), stop_id: 's3' },
        { kind: 'bien_ban', lat: null, lng: null, taken_at: new Date(ms('08:00')).toISOString(), stop_id: 's4' },
      ],
    };
    const pts = deliveryPoints(o);
    expect(pts.map((p) => p.key)).toEqual(['s1', 's2']);
    expect(pts[0]).toMatchObject({ lat: D.lat, lng: D.lng, ms: ms('09:05') });
  });

  it('đơn 1 điểm: khoá rỗng; không có ảnh: mảng rỗng', () => {
    expect(deliveryPoints(order()).map((p) => p.key)).toEqual(['']);
    expect(deliveryPoints({})).toEqual([]);
  });
});

describe('pointCount', () => {
  it('đơn 1 điểm = 1; đơn nhiều điểm = số điểm trả', () => {
    expect(pointCount({ order_type: 'single' })).toBe(1);
    expect(pointCount({ order_type: 'multi', order_stops: [{}, {}, {}] })).toBe(3);
    expect(pointCount({ order_type: 'multi' })).toBe(0);
  });
});

describe('computeDay', () => {
  it('đơn chưa có vị trí lúc chụp biên bản: ghi chú, không tính số liệu', () => {
    const out = computeDay({ plate: '99X', day: DAY, orders: [order({ delivery_photos: [] })], stops: baseStops, history });
    expect(out).toEqual([{ order_id: 'o1', plate: '99X', ship_date: DAY, points: 0, note: 'Chưa có vị trí lúc chụp biên bản giao hàng' }]);
  });

  it('ngày bình thường: bắt đầu lúc rời điểm lấy hàng, kết thúc lúc đến điểm trả, km rỗng / có hàng / về bãi', () => {
    const stops = [...baseStops, stop('07:30', '08:00', P, 'Kho lấy')];
    const [row] = computeDay({ plate: '99X', day: DAY, orders: [order()], stops, history });
    expect(row.start_at).toBe(new Date(ms('08:00')).toISOString());
    expect(row.end_at).toBe(new Date(ms('09:00')).toISOString());
    expect(row.empty_km).toBeGreaterThan(5);      // bãi → P
    expect(row.empty_km).toBeLessThan(15);
    expect(row.loaded_km).toBeGreaterThan(80);    // P → D
    expect(row.return_km).toBeGreaterThan(80);    // D → bãi
    expect(row.pickup_wait_sec).toBe(1800);
    expect(row.delivery_wait_sec).toBe(1200);
    expect(row.points).toBe(1);
    expect(row.pickup_review).toBe(false);
    expect(row.pickup_manual).toBe(false);
    expect(row.pickups).toHaveLength(1);
    expect(row.pickups[0]).toMatchObject({ kind: 'stop', sec: 1800, address: 'Kho lấy', depot: false });
  });

  it('dừng lấy hàng rơi vào giờ trưa: báo Cần kiểm tra', () => {
    const lunchHistory = [pt('06:59', DEPOT, 0), pt('07:00', DEPOT), pt('11:30', P), pt('12:00', P), pt('13:00', D), pt('13:20', D)];
    const stops = [stop('00:00', '07:00', DEPOT), stop('11:30', '12:00', P), stop('13:00', '13:20', D)];
    const [row] = computeDay({ plate: '99X', day: DAY, orders: [order({ delivery_photos: [photo('13:05', D)] })], stops, history: lunchHistory });
    expect(row.pickup_review).toBe(true);
    expect(row.note).toMatch(/giờ trưa/);
  });

  it('hơn 2 lần dừng trên 15 phút trước điểm trả: báo Cần kiểm tra', () => {
    const P2 = { lat: 21.05, lng: 105.85 };
    const P3 = { lat: 21.07, lng: 105.9 };
    const stops = [...baseStops, stop('07:10', '07:30', P), stop('07:35', '07:55', P2), stop('08:00', '08:20', P3)];
    const [row] = computeDay({ plate: '99X', day: DAY, orders: [order()], stops, history });
    expect(row.pickups).toHaveLength(3);
    expect(row.pickup_review).toBe(true);
    expect(row.note).toMatch(/3 lần dừng/);
  });

  it('không có lần dừng nào trên 15 phút: coi như hàng xếp từ đêm, km rỗng = 0', () => {
    const [row] = computeDay({ plate: '99X', day: DAY, orders: [order()], stops: baseStops, history });
    expect(row.pickups[0].kind).toBe('overnight');
    expect(row.empty_km).toBe(0);
    expect(row.pickup_wait_sec).toBeNull();
    expect(row.start_at).toBe(new Date(ms('07:00')).toISOString());
  });

  it('văn phòng đã chọn điểm lấy hàng: giữ lựa chọn, không báo cần kiểm tra', () => {
    const stops = [...baseStops, stop('07:10', '07:20', P), stop('07:30', '08:00', P)];
    const pins = { o1: { points: [{ kind: 'stop', at: ms('07:10') }], by: 'ketoan' } };
    const [row] = computeDay({ plate: '99X', day: DAY, orders: [order()], stops, history, pins });
    expect(row.pickup_manual).toBe(true);
    expect(row.pickup_set_by).toBe('ketoan');
    expect(row.start_at).toBe(new Date(ms('07:20')).toISOString());
    expect(row.note).toMatch(/do ketoan chọn/);
  });

  it('lựa chọn của văn phòng không còn trong GPS: tính lại tự động và ghi chú', () => {
    const stops = [...baseStops, stop('07:30', '08:00', P)];
    const pins = { o1: { points: [{ kind: 'stop', at: ms('06:00') }], by: 'ketoan' } };
    const [row] = computeDay({ plate: '99X', day: DAY, orders: [order()], stops, history, pins });
    expect(row.pickup_manual).toBe(false);
    expect(row.note).toMatch(/không còn trong dữ liệu GPS/);
  });

  it('chưa về bãi: không có km về bãi, ghi chú', () => {
    const stops = [stop('00:00', '07:00', DEPOT), stop('07:30', '08:00', P), stop('09:00', '09:20', D)];
    const [row] = computeDay({ plate: '99X', day: DAY, orders: [order()], stops, history });
    expect(row.return_km).toBeNull();
    expect(row.note).toMatch(/Chưa thấy xe về bãi/);
  });

  it('có đơn khác cùng ngày chưa có vị trí: không đoán điểm lấy hàng', () => {
    const stops = [...baseStops, stop('07:30', '08:00', P)];
    const out = computeDay({ plate: '99X', day: DAY, orders: [order(), order({ id: 'o2', delivery_photos: [] })], stops, history });
    const row = out.find((r) => r.order_id === 'o1');
    expect(row.start_at).toBeNull();
    expect(row.note).toMatch(/1 đơn khác cùng ngày/);
  });
});

describe('dayReady', () => {
  it('ngày đã qua thì tính; hôm nay chỉ tính khi mọi đơn đã Hoàn thành', () => {
    expect(dayReady('2026-11-19', [{ status: 'incomplete' }], '2026-11-20')).toBe(true);
    expect(dayReady('2026-11-20', [{ status: 'done' }, { status: 'done' }], '2026-11-20')).toBe(true);
    expect(dayReady('2026-11-20', [{ status: 'done' }, { status: 'incomplete' }], '2026-11-20')).toBe(false);
  });
});
