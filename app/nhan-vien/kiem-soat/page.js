'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, vnd, fmtDate, fmtDateTime, expenseTypes, expenseStatus, methodLabel } from '../../../lib/supabase';
import MoneyInput from '../../../components/staff/MoneyInput';
import Modal from '../../../components/staff/Modal';
import { todayVN, monthStart, addMonth, monthLabel, lastDay, loadSettings, myName, missingSql, SQL_HINT } from '../../../lib/mgmt';

// Kiểm soát nội bộ (chỉ Admin): Khoá sổ theo tháng, Nhật ký thao tác, Cài đặt duyệt chi.
// Khoá sổ chặn ngay trong database (trigger lock_guard trong supabase/quan-tri.sql), không chỉ ở giao diện.

const TABS = [
  { id: 'lock', label: 'Khoá sổ' },
  { id: 'log', label: 'Nhật ký thao tác' },
  { id: 'settings', label: 'Cài đặt duyệt chi & cảnh báo' },
];

export default function Page() {
  const [tab, setTab] = useState('lock');
  return (
    <>
      <div className="staff-head">
        <h1 className="page-title">Kiểm soát nội bộ</h1>
      </div>
      <div className="seg mb14" role="tablist" aria-label="Kiểm soát nội bộ">
        {TABS.map((t) => (
          <button type="button" key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {tab === 'lock' && <LockTab />}
      {tab === 'log' && <LogTab />}
      {tab === 'settings' && <SettingsTab />}
    </>
  );
}

// ---------- Khoá sổ ----------
function LockTab() {
  const [locks, setLocks] = useState(null);
  const [stats, setStats] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState(null);
  const thisMonth = monthStart(todayVN());
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => addMonth(thisMonth, -i)), [thisMonth]);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('period_locks').select('*');
    if (error) { setErr(missingSql(error) ? SQL_HINT : 'Không tải được danh sách khoá sổ.'); setLocks({}); return; }
    setErr('');
    setLocks(Object.fromEntries(data.map((l) => [l.month, l])));
  }, []);

  // Việc còn dở của từng tháng: phiếu chi chưa duyệt / chưa thanh toán
  useEffect(() => {
    load();
    const from = months[months.length - 1];
    Promise.all([
      supabase.from('expenses').select('expense_date, status').in('status', ['pending', 'approved']).gte('expense_date', from),
      supabase.from('orders').select('ship_date, fee').gte('ship_date', from),
    ]).then(([e, o]) => {
      const s = {};
      const at = (d) => (s[monthStart(d)] = s[monthStart(d)] || { pending: 0, approved: 0, orders: 0, revenue: 0 });
      (e.data || []).forEach((x) => at(x.expense_date)[x.status]++);
      (o.data || []).forEach((x) => { const r = at(x.ship_date); r.orders++; r.revenue += Number(x.fee); });
      setStats(s);
    });
  }, [load, months]);

  const lock = async (m) => {
    setBusy(m);
    const by = await myName();
    const { error } = await supabase.from('period_locks').insert({ month: m, locked_by_name: by });
    setBusy('');
    setConfirm(null);
    if (error) setErr(error.code === '42501' ? 'Chỉ Admin được khoá sổ.' : 'Không khoá sổ được. Vui lòng thử lại.');
    load();
  };
  const unlock = async (m) => {
    if (!window.confirm(`Mở khoá ${monthLabel(m)}? Mọi người lại sửa được số liệu của tháng này. Việc mở khoá được ghi vào nhật ký.`)) return;
    setBusy(m);
    const { data, error } = await supabase.from('period_locks').delete().eq('month', m).select('month');
    setBusy('');
    if (error || !data?.length) setErr(`Không mở khoá được ${monthLabel(m)}. Tài khoản này có thể không có quyền mở khoá.`);
    load();
  };

  return (
    <>
      <p className="muted mt0">
        Tháng đã khoá: không ai (kể cả Admin) thêm, sửa, xoá được <strong>phiếu chi, phiếu thu, đơn hàng (cước, phí, khách, ngày, xe), sao kê ngân hàng, chấm công, lương, khấu hao, lãi vay</strong> của tháng đó.
        Vẫn cho phép: tải ảnh chứng từ, cập nhật trạng thái giao hàng, đánh dấu phiếu chi đã duyệt là Đã thanh toán. Cần sửa thì Admin mở khoá (có ghi nhật ký).
      </p>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="table-wrap">
        <table className="staff-table lock-table">
          <thead>
            <tr><th>Tháng</th><th className="num">Số đơn</th><th className="num">Doanh thu</th><th>Việc còn dở</th><th>Trạng thái</th><th aria-label="Thao tác" /></tr>
          </thead>
          <tbody>
            {months.map((m) => {
              const l = locks?.[m];
              const s = stats[m] || { pending: 0, approved: 0, orders: 0, revenue: 0 };
              const open = m === thisMonth;
              const todo = [s.pending && `${s.pending} phiếu chi chờ duyệt`, s.approved && `${s.approved} phiếu đã duyệt chưa thanh toán`].filter(Boolean);
              return (
                <tr key={m}>
                  <td className="nowrap"><strong>{monthLabel(m)}</strong>{open && <span className="muted small"> · tháng hiện tại</span>}</td>
                  <td className="num">{s.orders}</td>
                  <td className="num">{vnd(s.revenue)}</td>
                  <td>{todo.length ? <span className="sum-warn small">{todo.join(' · ')}</span> : <span className="muted small">Không có</span>}</td>
                  <td className="nowrap">
                    {l ? <span className="pill pill-err" title={l.note || ''}>🔒 Đã khoá · {l.locked_by_name || '—'} {fmtDate(l.locked_at)}</span>
                      : <span className="pill pill-muted">Đang mở</span>}
                  </td>
                  <td className="nowrap ta-r">
                    {locks && (l
                      ? <button className="btn btn-outline sm" disabled={busy === m} onClick={() => unlock(m)}>Mở khoá</button>
                      : !open && <button className="btn btn-primary sm" disabled={busy === m} onClick={() => setConfirm({ m, todo })}>Khoá sổ</button>)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {confirm && (
        <Modal title={`Khoá sổ ${monthLabel(confirm.m)}`} onClose={() => setConfirm(null)} width={520}>
          <p className="mt0">Sau khi khoá, số liệu từ ngày 01 đến {fmtDate(lastDay(confirm.m))} không sửa được nữa.</p>
          {confirm.todo.length > 0 && <p className="sum-warn">Tháng này còn: {confirm.todo.join(', ')}. Nên xử lý xong trước khi khoá.</p>}
          <div className="modal-actions">
            <button className="btn btn-outline" onClick={() => setConfirm(null)}>Huỷ</button>
            <button className="btn btn-primary" onClick={() => lock(confirm.m)} disabled={busy === confirm.m}>Khoá sổ</button>
          </div>
        </Modal>
      )}
    </>
  );
}

// ---------- Nhật ký thao tác ----------
const TBL = {
  orders: 'Đơn hàng', order_stops: 'Điểm trả', customers: 'Khách hàng', collections: 'Phiếu thu', collection_items: 'Phân bổ thu',
  expenses: 'Phiếu chi', bank_accounts: 'Tài khoản ngân hàng', bank_transactions: 'Sao kê', vehicles: 'Xe', staff_roles: 'Tài khoản / vai trò',
  driver_pay: 'Lương cơ bản lái xe', payroll_month: 'Lương tháng', vehicle_depreciation: 'Khấu hao', vehicle_loan_interest: 'Lãi vay',
  mgmt_settings: 'Cài đặt quản trị', period_locks: 'Khoá sổ', plan_targets: 'Kế hoạch / ngân sách',
  fuel_refills: 'Lần đổ dầu', toll_passes: 'Qua trạm',
};
const ACT = { insert: ['Thêm', 'pill-ok'], update: ['Sửa', 'pill-blue'], delete: ['Xoá', 'pill-err'] };
// Loại dữ liệu khôi phục được từ dòng nhật ký "Xoá" (phải khớp danh sách trong supabase/khoi-phuc-ban-ghi.sql)
const RESTORABLE = new Set(['customers', 'orders', 'order_stops', 'collections', 'collection_items', 'expenses', 'vehicles', 'bank_accounts', 'fuel_refills']);
const COL = {
  amount: 'Số tiền', fee: 'Cước', status: 'Trạng thái', toll_fee: 'Phí cầu đường', parking_fee: 'Phí bến bãi', ship_date: 'Ngày vận chuyển',
  expense_date: 'Ngày chi', collected_on: 'Ngày thu', customer_id: 'Khách hàng', plate: 'Xe', driver: 'Lái xe', method: 'Hình thức', type: 'Loại',
  content: 'Nội dung', credit_limit: 'Hạn mức nợ', role: 'Vai trò', approve_limit: 'Ngưỡng duyệt', name: 'Tên', phone: 'Điện thoại',
  allowance: 'Phụ cấp', advance: 'Tạm ứng', deduction: 'Khấu trừ', approved_by_name: 'Người duyệt', paid_by_name: 'Người chi',
  vehicle_id: 'Xe', bank_transaction_id: 'Dòng sao kê', month: 'Tháng',
};
const HIDE = new Set(['id', 'created_at', 'created_by', 'approved_at', 'paid_at', 'done_at', 'locked_at', 'locked_by', 'updated_at', 'updated_by_name']);
const showVal = (k, v) => {
  if (v === null || v === undefined || v === '') return '—';
  if (k === 'type' && expenseTypes[v]) return expenseTypes[v];
  if (k === 'status') return expenseStatus[v] || { open: 'Đang mở', done: 'Hoàn thành', incomplete: 'Chưa hoàn thành' }[v] || v;
  if (k === 'method' && methodLabel[v]) return methodLabel[v];
  if (typeof v === 'number' && /amount|fee|limit|allowance|advance|deduction|salary|balance/.test(k)) return vnd(v);
  if (typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(v)) return '…' + v.slice(-6);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};
// Mã dễ đọc của dòng bị tác động
const rowLabel = (r) => {
  if (r.row_label) return r.row_label;
  const d = r.new_data || r.old_data || {};
  const code = (p, n) => (n != null ? p + String(n).padStart(4, '0') : '');
  return code('DH', d.order_no) || code('PC', d.expense_no) || code('PT', d.collection_no) || code('KH', d.customer_no)
    || d.plate || d.name || d.driver_name || (r.row_id || '').slice(0, 40);
};

function LogTab() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [tbl, setTbl] = useState('');
  const [act, setAct] = useState('');
  const [who, setWho] = useState('');
  const [from, setFrom] = useState(addMonth(monthStart(todayVN()), -1));
  const [limit, setLimit] = useState(200);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(null);

  // Khôi phục bản ghi đã xoá từ nhật ký (database kiểm tra quyền, khoá sổ, trùng: supabase/khoi-phuc-ban-ghi.sql)
  async function restoreRow(r) {
    const name = `${TBL[r.tbl] || r.tbl} ${rowLabel(r)}`;
    const extra = r.tbl === 'expenses' ? ' Phiếu chi sẽ về trạng thái Chờ duyệt.' : '';
    if (!window.confirm(`Khôi phục ${name} như trước khi bị xoá?${extra} Ảnh chứng từ đã xoá không khôi phục được.`)) return;
    setBusy(r.id);
    const { data, error } = await supabase.rpc('restore_deleted', { p_log: r.id });
    setBusy(null);
    if (error) {
      return window.alert(error.code === 'P0001' ? error.message : missingSql(error) ? 'Chưa bật chức năng khôi phục. Hãy chạy supabase/khoi-phuc-ban-ghi.sql trên Supabase.' : 'Không khôi phục được. Vui lòng thử lại.');
    }
    window.alert(data || `Đã khôi phục ${name}.`);
    setReload((n) => n + 1);
  }

  useEffect(() => {
    let qy = supabase.from('audit_log').select('*').gte('at', `${from}T00:00:00+07:00`).order('at', { ascending: false }).limit(limit);
    if (tbl) qy = qy.eq('tbl', tbl);
    if (act) qy = qy.eq('action', act);
    if (who) qy = qy.ilike('user_name', `%${who}%`);
    setRows(null);
    qy.then(({ data, error }) => {
      if (error) { setErr(missingSql(error) ? SQL_HINT : 'Không tải được nhật ký.'); setRows([]); return; }
      setErr('');
      setRows(data || []);
    });
  }, [tbl, act, who, from, limit, reload]);

  return (
    <>
      <div className="period-bar">
        <select aria-label="Loại dữ liệu" value={tbl} onChange={(e) => setTbl(e.target.value)}>
          <option value="">Mọi loại dữ liệu</option>
          {Object.entries(TBL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select aria-label="Thao tác" value={act} onChange={(e) => setAct(e.target.value)}>
          <option value="">Thêm / Sửa / Xoá</option>
          <option value="insert">Thêm</option><option value="update">Sửa</option><option value="delete">Xoá</option>
        </select>
        <input type="search" placeholder="Người thao tác…" value={who} onChange={(e) => setWho(e.target.value)} style={{ maxWidth: 200 }} />
        <label className="check-inline">Từ ngày <input type="date" value={from} onChange={(e) => setFrom(e.target.value || from)} style={{ width: 'auto' }} /></label>
        <span className="muted small ml-auto">Nhật ký do database tự ghi, không ai sửa hay xoá được.</span>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="table-wrap">
        <table className="staff-table log-table">
          <thead><tr><th>Thời điểm</th><th>Người thao tác</th><th>Thao tác</th><th>Dữ liệu</th><th>Thay đổi</th></tr></thead>
          <tbody>
            {rows === null && <tr><td colSpan={5} className="muted">Đang tải…</td></tr>}
            {(rows || []).map((r) => {
              const [label, tone] = ACT[r.action] || [r.action, 'pill-muted'];
              const keys = r.action === 'update' ? Object.keys(r.new_data || {}) : Object.keys(r.new_data || r.old_data || {}).filter((k) => COL[k]);
              return (
                <tr key={r.id}>
                  <td className="nowrap">{fmtDateTime(r.at)}</td>
                  <td className="nowrap">{r.user_name || '—'}</td>
                  <td className="nowrap">
                    <span className={`pill ${tone}`}>{label}</span>
                    {r.action === 'delete' && RESTORABLE.has(r.tbl) && (
                      <div className="mt16">
                        <button type="button" className="btn btn-outline sm" disabled={busy === r.id} onClick={() => restoreRow(r)}>
                          {busy === r.id ? 'Đang khôi phục…' : 'Khôi phục'}
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="nowrap"><strong>{TBL[r.tbl] || r.tbl}</strong><div className="muted small">{rowLabel(r)}</div></td>
                  <td className="log-diff">
                    {keys.filter((k) => !HIDE.has(k)).slice(0, 8).map((k) => (
                      <div key={k}>
                        <span className="muted">{COL[k] || k}:</span>{' '}
                        {r.action === 'update' ? <><s className="muted">{showVal(k, r.old_data?.[k])}</s> → <strong>{showVal(k, r.new_data?.[k])}</strong></>
                          : <strong>{showVal(k, (r.new_data || r.old_data)[k])}</strong>}
                      </div>
                    ))}
                  </td>
                </tr>
              );
            })}
            {rows && !rows.length && <tr><td colSpan={5} className="muted ta-c p24">Không có thao tác nào.</td></tr>}
          </tbody>
        </table>
      </div>
      {rows && rows.length >= limit && <p className="ta-c"><button className="btn btn-outline" onClick={() => setLimit((n) => n + 200)}>Xem thêm</button></p>}
    </>
  );
}

// ---------- Cài đặt ----------
function SettingsTab() {
  const [s, setS] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { loadSettings().then((x) => setS({ ...x, approve_limit: String(x.approve_limit) })); }, []);
  const save = async () => {
    const by = await myName();
    const { error } = await supabase.from('mgmt_settings').update({
      approve_limit: Number(s.approve_limit || 0), lost_signal_hours: Number(s.lost_signal_hours),
      updated_at: new Date().toISOString(), updated_by_name: by,
    }).eq('id', 1);
    setMsg(error ? { ok: false, text: missingSql(error) ? SQL_HINT : 'Không lưu được cài đặt.' } : { ok: true, text: 'Đã lưu cài đặt.' });
  };
  if (!s) return <p className="muted">Đang tải…</p>;
  return (
    <div className="card settings-card">
      <div className="field">
        <label htmlFor="s-limit">Ngưỡng duyệt chi (đồng)</label>
        <MoneyInput id="s-limit" value={s.approve_limit} onChange={(v) => setS({ ...s, approve_limit: v })} />
        <p className="muted small">Phiếu chi <strong>dưới {vnd(s.approve_limit)}</strong>: Kế toán hoặc Admin duyệt. <strong>Từ {vnd(s.approve_limit)} trở lên</strong>: chỉ Admin duyệt. Không ai (trừ Admin) được tự duyệt phiếu do mình lập. Database chặn cả khi gọi thẳng API.</p>
      </div>
      <div className="field mt16">
        <label htmlFor="s-gps">Cảnh báo xe mất tín hiệu sau (giờ)</label>
        <input id="s-gps" type="number" min={1} max={72} value={s.lost_signal_hours} onChange={(e) => setS({ ...s, lost_signal_hours: e.target.value })} style={{ maxWidth: 160 }} />
      </div>
      {s.updated_at && <p className="muted small">Sửa lần cuối: {s.updated_by_name || '—'} · {fmtDateTime(s.updated_at)}</p>}
      {msg && <p className={msg.ok ? 'ok-msg' : 'err'} role="status">{msg.text}</p>}
      <button className="btn btn-primary" onClick={save}>Lưu cài đặt</button>
    </div>
  );
}
