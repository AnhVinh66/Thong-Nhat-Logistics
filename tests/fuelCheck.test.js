// Đối chiếu dầu: lít trên hoá đơn so với lít cảm biến (lib/fuelCheck.js)
import { describe, expect, it } from 'vitest';
import { dayOf, reconcile } from '../lib/fuelCheck';

const refill = (id, litres, extra = {}) => ({ id, litres, refilled_at: '2026-11-20T03:00:00Z', vehicle_id: 1, vehicles: { plate: '29C-12345' }, ...extra });
const expense = (id, litres, extra = {}) => ({ id, litres, amount: litres * 20000, expense_date: '2026-11-20', vehicle_id: 1, ...extra });

describe('reconcile: ghép lần đổ với phiếu chi', () => {
  it('lệch trong khoảng 3% là "Khớp"', () => {
    const [r] = reconcile([refill(1, 100)], [expense(10, 102, { fuel_refill_id: 1 })], {});
    expect(r.status.label).toBe('Khớp');
    expect(r.diff).toBe(2);
    expect(r.open).toBe(false);
  });

  it('hoá đơn nhiều hơn cảm biến quá 3% là "Hoá đơn thừa lít" (lỗi)', () => {
    const [r] = reconcile([refill(1, 100)], [expense(10, 104, { fuel_refill_id: 1 })], {});
    expect(r.status).toEqual({ tone: 'err', label: 'Hoá đơn thừa lít' });
    expect(r.open).toBe(true);
  });

  it('hoá đơn ít hơn cảm biến quá 3% là "Hoá đơn thiếu lít" (cảnh báo)', () => {
    const [r] = reconcile([refill(1, 100)], [expense(10, 96, { fuel_refill_id: 1 })], {});
    expect(r.status).toEqual({ tone: 'warn', label: 'Hoá đơn thiếu lít' });
  });

  it('phiếu chi không ghi số lít là "Thiếu số lít"', () => {
    const [r] = reconcile([refill(1, 100)], [expense(10, null, { fuel_refill_id: 1, amount: 2000000 })], {});
    expect(r.status.label).toBe('Thiếu số lít');
  });

  it('có lần đổ nhưng chưa có phiếu chi', () => {
    const [r] = reconcile([refill(1, 100)], [], {});
    expect(r.status.label).toBe('Chưa có phiếu chi');
    expect(reconcile([refill(1, 100, { skipped_at: '2026-11-21' })], [], {})[0].status.label).toBe('Đã bỏ qua');
  });

  it('có phiếu chi nhưng không thấy lần đổ nào là lỗi', () => {
    const [r] = reconcile([], [expense(10, 50)], {});
    expect(r.status).toEqual({ tone: 'err', label: 'Có phiếu, không thấy đổ' });
    expect(r.key).toBe('e:10');
  });

  it('phiếu của lần đổ nằm ngoài kỳ đang xem thì không hiện', () => {
    expect(reconcile([], [expense(10, 50, { fuel_refill_id: 99 })], {})).toHaveLength(0);
  });

  it('đơn giá lấy từ phiếu, hoặc tự tính từ số tiền / số lít', () => {
    expect(reconcile([refill(1, 100)], [expense(10, 100, { fuel_refill_id: 1, unit_price: 21500 })], {})[0].unit).toBe(21500);
    expect(reconcile([refill(1, 100)], [expense(10, 100, { fuel_refill_id: 1 })], {})[0].unit).toBe(20000);
  });

  it('dòng có vấn đề đã được đánh dấu "Đã kiểm tra" thì không còn mở', () => {
    const [r] = reconcile([refill(1, 100)], [expense(10, 110, { fuel_refill_id: 1 })], { 'r:1': { note: 'Đã hỏi lái xe' } });
    expect(r.status.tone).toBe('err');
    expect(r.open).toBe(false);
  });
});

describe('dayOf: ngày theo giờ Việt Nam', () => {
  it('sau 17h UTC đã sang ngày hôm sau ở Việt Nam', () => {
    expect(dayOf('2026-11-20T16:59:00Z')).toBe('2026-11-20');
    expect(dayOf('2026-11-20T17:00:00Z')).toBe('2026-11-21');
  });
});
