import { describe, it, expect } from 'vitest';
import { dmy, canApprove, reconOf, expenseSums } from '../lib/expenses';

describe('canApprove (spec Chi tiền REQ-05)', () => {
  const LIMIT = 2000000;
  const row = (amount, created_by = 'u-other') => ({ amount, created_by });
  it('Admin duyệt mọi phiếu, kể cả phiếu lớn và phiếu mình lập', () => {
    expect(canApprove('staff', 'u-admin', row(50_000_000, 'u-admin'), LIMIT)).toBe(true);
  });
  it('Kế toán duyệt phiếu dưới hạn mức của người khác', () => {
    expect(canApprove('accountant', 'u-acc', row(1_999_999), LIMIT)).toBe(true);
  });
  it('Kế toán không duyệt phiếu từ hạn mức trở lên', () => {
    expect(canApprove('accountant', 'u-acc', row(2_000_000), LIMIT)).toBe(false);
  });
  it('Kế toán không tự duyệt phiếu mình lập', () => {
    expect(canApprove('accountant', 'u-acc', row(1000, 'u-acc'), LIMIT)).toBe(false);
  });
  it('Kinh doanh, Điều phối, Lái xe không duyệt', () => {
    for (const r of ['sales', 'dispatcher', 'driver', null]) expect(canApprove(r, 'u', row(1000), LIMIT)).toBe(false);
  });
  it('số tiền dạng chuỗi (từ database) vẫn so đúng', () => {
    expect(canApprove('accountant', 'u-acc', row('2500000'), LIMIT)).toBe(false);
  });
});

describe('reconOf (spec Chi tiền REQ-19)', () => {
  const banks = { b1: { bank_name: 'VCB' }, b2: { bank_name: 'ACB' } };
  const exp = (extra = {}) => ({ method: 'transfer', amount: 500000, bank_account_id: 'b1', expense_date: '2026-11-20', ...extra });
  const txn = (bank, day, amount = -500000) => ({ bank_account_id: bank, amount, txn_time: `${day}T03:00:00Z` });

  it('tiền mặt: không đối chiếu', () => {
    expect(reconOf(exp({ method: 'cash' }), [], banks).state).toBe('na');
  });
  it('đã khớp: ghi ngân hàng, ngày giờ, số tiền', () => {
    const r = reconOf(exp({ bank_transaction_id: 't1', bank_accounts: { bank_name: 'VCB' }, bank_transactions: { txn_time: '2026-11-20T03:04:05Z', has_time: true } }), [], banks);
    expect(r).toEqual({ state: 'ok', text: 'Đã khớp dòng sao kê VCB · 20/11/2026 10:04:05 · − 500,000 VNĐ' });
  });
  it('đã khớp, sao kê không có giờ: chỉ ghi ngày', () => {
    const r = reconOf(exp({ bank_transaction_id: 't1', bank_accounts: { bank_name: 'VCB' }, bank_transactions: { txn_time: '2026-11-20T03:04:05Z', has_time: false } }), [], banks);
    expect(r.text).toBe('Đã khớp dòng sao kê VCB · 20/11/2026 · − 500,000 VNĐ');
  });
  it('chưa chọn ngân hàng', () => {
    expect(reconOf(exp({ bank_account_id: null }), [], banks).text).toMatch(/Chưa chọn ngân hàng/);
  });
  it('có dòng đúng ngân hàng, tiền, ngày nhưng đã bị phiếu khác dùng', () => {
    expect(reconOf(exp(), [txn('b1', '2026-11-20')], banks).text).toMatch(/đã được phiếu chi khác sử dụng/);
  });
  it('đúng ngân hàng và tiền nhưng khác ngày: liệt kê tối đa 3 ngày', () => {
    const c = ['2026-11-18', '2026-11-19', '2026-11-21', '2026-11-22'].map((d) => txn('b1', d));
    expect(reconOf(exp(), c, banks).text).toBe('Có dòng sao kê tiền ra cùng ngân hàng và số tiền nhưng khác ngày (18/11/2026, 19/11/2026, 21/11/2026). Hãy sửa ngày chi cho đúng.');
  });
  it('đúng tiền nhưng ở ngân hàng khác', () => {
    expect(reconOf(exp(), [txn('b2', '2026-11-20')], banks).text).toBe('Có dòng sao kê tiền ra cùng số tiền nhưng ở ngân hàng khác (ACB). Hãy sửa ngân hàng.');
  });
  it('dòng tiền vào cùng số (dương) không tính là khớp', () => {
    expect(reconOf(exp(), [txn('b1', '2026-11-20', 500000)], banks).text).toMatch(/Chưa có dòng sao kê tiền ra nào/);
  });
  it('không có dòng nào', () => {
    expect(reconOf(exp(), [], banks)).toMatchObject({ state: 'bad' });
  });
});

describe('expenseSums (spec Chi tiền REQ-16)', () => {
  it('cộng số phiếu và số tiền theo trạng thái', () => {
    const s = expenseSums([
      { status: 'pending', amount: 100 },
      { status: 'approved', amount: '200' },
      { status: 'paid', amount: 300 },
      { status: 'paid', amount: 400 },
    ]);
    expect(s).toEqual({ all: { n: 4, v: 1000 }, pending: { n: 1, v: 100 }, approved: { n: 1, v: 200 }, paid: { n: 2, v: 700 } });
  });
  it('không có phiếu nào', () => {
    expect(expenseSums([]).all).toEqual({ n: 0, v: 0 });
  });
});

describe('dmy', () => {
  it('đổi ngày ISO sang ngày/tháng/năm', () => {
    expect(dmy('2026-11-20')).toBe('20/11/2026');
    expect(dmy('')).toBe('');
    expect(dmy(null)).toBe('');
  });
});
