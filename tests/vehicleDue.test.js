// Hạn giấy tờ xe và lịch bảo dưỡng (lib/vehicleDue.js)
import { describe, expect, it } from 'vitest';
import { addMonths, daysBetween, docStatus, leftText, maintStatus } from '../lib/vehicleDue';

describe('addMonths', () => {
  it('cộng tháng bình thường và qua năm', () => {
    expect(addMonths('2026-05-15', 6)).toBe('2026-11-15');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
  });

  it('ngày 31 cộng sang tháng ngắn thì lấy ngày cuối tháng', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-08-31', 1)).toBe('2026-09-30');
  });
});

describe('daysBetween', () => {
  it('số ngày giữa hai ngày', () => {
    expect(daysBetween('2026-11-30', '2026-12-30')).toBe(30);
    expect(daysBetween('2026-11-30', '2026-11-29')).toBe(-1);
  });
});

describe('docStatus: hạn giấy tờ', () => {
  const today = '2026-11-30';
  const docs = [
    { vehicle_id: 1, kind: 'registration', expires_on: '2026-06-01' }, // bản cũ
    { vehicle_id: 1, kind: 'registration', expires_on: '2027-05-01' }, // bản đang dùng
    { vehicle_id: 1, kind: 'tnds', expires_on: '2026-12-20' },
    { vehicle_id: 1, kind: 'badge', expires_on: '2026-11-29' },
    { vehicle_id: 2, kind: 'registration', expires_on: '2026-12-30' },
  ];

  it('lấy giấy tờ có ngày hết hạn xa nhất, còn hạn thì "ok"', () => {
    const s = docStatus(docs, 1, 'registration', today);
    expect(s.cur.expires_on).toBe('2027-05-01');
    expect(s.list).toHaveLength(2);
    expect(s.tone).toBe('ok');
  });

  it('còn từ 30 ngày trở xuống thì "Sắp đến hạn"', () => {
    expect(docStatus(docs, 1, 'tnds', today)).toMatchObject({ days: 20, tone: 'warn' });
    expect(docStatus(docs, 2, 'registration', today)).toMatchObject({ days: 30, tone: 'warn' });
  });

  it('đã qua ngày hết hạn thì "Quá hạn"', () => {
    expect(docStatus(docs, 1, 'badge', today)).toMatchObject({ days: -1, tone: 'err' });
  });

  it('chưa nhập thì "muted"', () => {
    expect(docStatus(docs, 1, 'hull', today)).toMatchObject({ cur: null, tone: 'muted' });
  });
});

describe('maintStatus: lịch bảo dưỡng', () => {
  const today = '2026-11-30';
  const logs = [
    { vehicle_id: 1, item_id: 'oil', done_on: '2026-03-01' },
    { vehicle_id: 1, item_id: 'oil', done_on: '2026-08-01' }, // lần gần nhất
  ];

  it('theo tháng: tính ngày đến hạn từ lần làm gần nhất', () => {
    const s = maintStatus(logs, { id: 'oil', every_months: 6 }, 1, today, () => null);
    expect(s.last.done_on).toBe('2026-08-01');
    expect(s.dueDay).toBe('2027-02-01');
    expect(s.tone).toBe('ok');
  });

  it('theo km: còn từ 1.000 km trở xuống thì "Sắp đến hạn", vượt thì "Quá hạn"', () => {
    const item = { id: 'oil', every_km: 10000 };
    expect(maintStatus(logs, item, 1, today, () => 9200)).toMatchObject({ km: 9200, kmLeft: 800, tone: 'warn' });
    expect(maintStatus(logs, item, 1, today, () => 10500)).toMatchObject({ kmLeft: -500, tone: 'err' });
    expect(maintStatus(logs, item, 1, today, () => 3000)).toMatchObject({ kmLeft: 7000, tone: 'ok' });
  });

  it('cả km và tháng: cái nào đến trước thì báo theo cái đó', () => {
    const item = { id: 'oil', every_km: 10000, every_months: 6 };
    // còn nhiều km nhưng đã quá hạn tháng
    const s = maintStatus(logs, item, 1, '2027-03-01', () => 2000);
    expect(s.tone).toBe('err');
  });

  it('chưa có lần làm nào thì "muted"', () => {
    expect(maintStatus(logs, { id: 'oil', every_months: 6 }, 2, today, () => null)).toMatchObject({ last: null, tone: 'muted' });
  });

  it('chữ hiển thị còn / quá hạn', () => {
    expect(leftText({ days: 0, kmLeft: null })).toBe('Hết hạn hôm nay');
    expect(leftText({ days: -3, kmLeft: null })).toBe('Quá 3 ngày');
    expect(leftText({ days: null, kmLeft: null })).toBe('—');
  });
});
