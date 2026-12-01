// Phép tính của trang Chi tiền (app/nhan-vien/chi-tien/page.js), tách ra để test (tests/expenses.test.js).
// Spec: docs/spec/chi-tien.md. Database vẫn là lớp chặn thật (supabase/expenses.sql, quan-tri.sql); ở đây chỉ để giao diện hiện đúng.
import { commas } from './supabase';
import { fmtTime } from './bank';

// "2026-11-20" -> "20/11/2026"
export const dmy = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

// Duyệt chi theo hạn mức (spec REQ-05; database cũng chặn, xem supabase/quan-tri.sql): Admin duyệt mọi phiếu;
// Kế toán chỉ duyệt phiếu DƯỚI ngưỡng và không phải do chính mình lập.
export const canApprove = (role, userId, row, limit) =>
  role === 'staff' || (role === 'accountant' && Number(row.amount) < limit && row.created_by !== userId);

// Đối chiếu với dòng sao kê TIỀN RA (spec REQ-19): tích xanh / X đỏ kèm lý do / gạch xám (tiền mặt).
// cands: các dòng sao kê có số tiền trùng với phiếu chưa khớp; banks: { [bank_account_id]: { bank_name } }
export function reconOf(r, cands, banks) {
  if (r.method !== 'transfer') return { state: 'na', text: 'Tiền mặt: không đối chiếu với sao kê ngân hàng.' };
  if (r.bank_transaction_id) {
    const t = r.bank_transactions;
    const ft = t ? fmtTime(t.txn_time, t.has_time) : null;
    return {
      state: 'ok',
      text: `Đã khớp dòng sao kê ${r.bank_accounts?.bank_name || ''}${ft ? ` · ${ft.date}${ft.time ? ' ' + ft.time : ''}` : ''} · − ${commas(r.amount)} VNĐ`,
    };
  }
  if (!r.bank_account_id) return { state: 'bad', text: 'Chưa chọn ngân hàng. Hãy sửa phiếu (hoàn về Chờ duyệt) để chọn ngân hàng.' };
  const day = (c) => fmtTime(c.txn_time).date;
  const want = dmy(r.expense_date);
  const same = cands.filter((c) => Number(c.amount) === -Number(r.amount));
  const sameBank = same.filter((c) => c.bank_account_id === r.bank_account_id);
  if (sameBank.some((c) => day(c) === want)) {
    return { state: 'bad', text: 'Có dòng sao kê tiền ra cùng ngân hàng, số tiền, ngày nhưng đã được phiếu chi khác sử dụng (mỗi dòng sao kê chỉ khớp một phiếu).' };
  }
  if (sameBank.length) {
    const days = [...new Set(sameBank.map(day))].slice(0, 3).join(', ');
    return { state: 'bad', text: `Có dòng sao kê tiền ra cùng ngân hàng và số tiền nhưng khác ngày (${days}). Hãy sửa ngày chi cho đúng.` };
  }
  if (same.length) {
    const names = [...new Set(same.map((c) => banks[c.bank_account_id]?.bank_name).filter(Boolean))].join(', ');
    return { state: 'bad', text: `Có dòng sao kê tiền ra cùng số tiền nhưng ở ngân hàng khác (${names}). Hãy sửa ngân hàng.` };
  }
  return { state: 'bad', text: 'Chưa có dòng sao kê tiền ra nào đúng ngân hàng, số tiền và ngày. Hãy tải sao kê ngân hàng hoặc kiểm tra lại thông tin phiếu.' };
}

// Thẻ tổng (spec REQ-16): số phiếu và tổng tiền theo trạng thái, trên các phiếu đang hiện
export function expenseSums(rows) {
  const t = { all: { n: 0, v: 0 }, pending: { n: 0, v: 0 }, approved: { n: 0, v: 0 }, paid: { n: 0, v: 0 } };
  rows.forEach((r) => {
    t.all.n++;
    t.all.v += Number(r.amount);
    t[r.status].n++;
    t[r.status].v += Number(r.amount);
  });
  return t;
}
