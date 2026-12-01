import { describe, it, expect } from 'vitest';
import { detectRefills, fitLitres, refillDay, isWaiting, voucherState, refillTime, refillContent } from '../lib/fuelRefills';

// Chuỗi mức dầu giả: mỗi phút một điểm, bắt đầu từ 08:00 ngày 20/11/2026 (giờ Việt Nam)
const START = Date.parse('2026-11-20T08:00:00+07:00');
const at = (min) => START + min * 60000;
const vnText = (ms) => new Date(ms + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ');
const series = (levels) => levels.map((f, i) => ({ t: vnText(at(i)), f }));
const flat = (n, f) => Array(n).fill(f);
const ramp = (from, to, n) => Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 1)) / n);
const LATER = at(300); // "bây giờ" đủ muộn để lần đổ đã xong

describe('detectRefills', () => {
  it('nhận một lần đổ: mức dầu tăng nhanh rồi giữ ở mức cao', () => {
    const pts = series([...flat(20, 50), ...ramp(50, 150, 5), ...flat(30, 150)]);
    const ev = detectRefills(pts, LATER);
    expect(ev).toHaveLength(1);
    expect(ev[0].litres).toBeCloseTo(100, 0);
    expect(ev[0].at).toBeGreaterThanOrEqual(at(19));
    expect(ev[0].at).toBeLessThanOrEqual(at(25));
  });

  it('nhận hai lần đổ cách xa nhau', () => {
    const pts = series([...flat(20, 40), ...ramp(40, 90, 4), ...flat(40, 90), ...ramp(90, 140, 4), ...flat(30, 140)]);
    const ev = detectRefills(pts, LATER);
    expect(ev).toHaveLength(2);
    expect(ev.map((e) => Math.round(e.litres))).toEqual([50, 50]);
  });

  it('dầu sóng sánh (dao động vài lít) không phải lần đổ', () => {
    const wobble = Array.from({ length: 60 }, (_, i) => 80 + (i % 2 ? 3 : -3));
    expect(detectRefills(series(wobble), LATER)).toEqual([]);
  });

  it('tăng ít hơn 8 lít không tính', () => {
    expect(detectRefills(series([...flat(20, 50), ...ramp(50, 56, 3), ...flat(30, 56)]), LATER)).toEqual([]);
  });

  it('lần đổ chưa xong được 15 phút thì chưa ghi', () => {
    const pts = series([...flat(20, 50), ...ramp(50, 150, 5), ...flat(12, 150)]);
    expect(detectRefills(pts, at(37))).toEqual([]);
  });

  it('quá ít điểm hoặc mức dầu rỗng / 0 thì bỏ qua', () => {
    expect(detectRefills(series(flat(5, 50)), LATER)).toEqual([]);
    expect(detectRefills(series([...flat(30, 0), ...flat(10, null)]), LATER)).toEqual([]);
  });
});

describe('fitLitres', () => {
  it('chia lại số lít theo tổng trong ngày của Vietmap khi hai bên lệch ít', () => {
    expect(fitLitres([{ litres: 48 }, { litres: 52 }], 110)).toEqual([{ litres: 52.8 }, { litres: 57.2 }]);
  });
  it('lệch quá 25% thì giữ nguyên', () => {
    const ev = [{ litres: 40 }];
    expect(fitLitres(ev, 100)).toBe(ev);
  });
  it('không có lần đổ thì giữ nguyên', () => {
    expect(fitLitres([], 50)).toEqual([]);
  });
});

describe('trạng thái và hiển thị lần đổ dầu', () => {
  const base = { refilled_at: '2026-11-20T01:30:00Z', litres: 120.5, vehicles: { plate: '29E-373.03' }, needs_voucher: true };

  it('refillDay theo giờ Việt Nam (qua nửa đêm UTC vẫn đúng ngày)', () => {
    expect(refillDay({ refilled_at: '2026-11-19T18:30:00Z' })).toBe('2026-11-20');
    expect(refillDay(base)).toBe('2026-11-20');
  });

  it('isWaiting: cần phiếu, chưa có phiếu, chưa bỏ qua', () => {
    expect(isWaiting(base)).toBe(true);
    expect(isWaiting({ ...base, expense_id: 'e1' })).toBe(false);
    expect(isWaiting({ ...base, skipped_at: '2026-11-21' })).toBe(false);
    expect(isWaiting({ ...base, needs_voucher: false })).toBe(false);
  });

  it('voucherState theo thứ tự ưu tiên', () => {
    expect(voucherState({ ...base, expense_id: 'e1', skipped_at: 'x' }).label).toBe('Đã lập phiếu chi');
    expect(voucherState({ ...base, skipped_at: 'x' }).label).toBe('Đã bỏ qua');
    expect(voucherState({ ...base, needs_voucher: false }).label).toBe('Trước khi bật');
    expect(voucherState(base)).toEqual({ tone: 'warn', label: 'Chờ nhập tiền' });
  });

  it('refillTime / refillContent', () => {
    expect(refillTime(base)).toBe('20/11/2026 08:30');
    expect(refillTime({ ...base, estimated: true })).toBe('20/11/2026 (không rõ giờ)');
    expect(refillContent({ ...base, address: 'Cây xăng Hoài Đức' })).toBe(
      'Đổ dầu 120,5 lít, xe 29E-373.03, 20/11/2026 08:30, tại Cây xăng Hoài Đức (tự ghi từ cảm biến Vietmap)'
    );
  });
});
