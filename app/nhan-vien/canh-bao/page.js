'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, vnd, expenseCode, expenseTypes, cusName, fmtDate } from '../../../lib/supabase';
import { useRole, roleLabel } from '../../../components/staff/Role';
import Modal from '../../../components/staff/Modal';
import DateInput from '../../../components/DateInput';
import { todayVN, daysAgo, monthStart, addMonth, monthLabel, loadSettings, myName, taskCode, fetchAll } from '../../../lib/mgmt';
import { DOC_KINDS, docStatus, maintStatus, leftText } from '../../../lib/vehicleDue';
import { callVietmap, plateKey, dmHm } from '../../../lib/vietmap';
import { reconcile } from '../../../lib/fuelCheck';

// Trung tâm cảnh báo: gom mọi việc cần xử lý từ các trang khác về một chỗ, theo đúng vai trò người xem.
// Admin giao từng cảnh báo cho một người kèm hạn xử lý (bảng tasks); người được giao thấy ở tab "Việc của tôi".

const TONE = { err: 'Khẩn', warn: 'Cần xử lý', info: 'Theo dõi' };
const GROUPS = [
  { id: 'approve', title: 'Phiếu chi chờ duyệt / chờ thanh toán', href: '/nhan-vien/chi-tien/' },
  { id: 'debt', title: 'Công nợ khách hàng', href: '/nhan-vien/khach-hang/?xem=tuoi-no' },
  { id: 'budget', title: 'Ngân sách tháng này', href: '/nhan-vien/ngan-sach/' },
  { id: 'docs', title: 'Giấy tờ xe và bảo dưỡng', href: '/nhan-vien/han-xe/' },
  { id: 'gps', title: 'Xe mất tín hiệu định vị', href: '/nhan-vien/dinh-vi/' },
  { id: 'fuel', title: 'Nhiên liệu', href: '/nhan-vien/doi-chieu-dau/' },
  { id: 'close', title: 'Khoá sổ', href: '/nhan-vien/kiem-soat/' },
];

// Mỗi nguồn tải riêng; nguồn nào lỗi (chưa chạy SQL, Vietmap chưa bật...) thì bỏ qua, các nguồn khác vẫn hiện
async function collect({ role, userId, settings }) {
  const today = todayVN();
  const fin = role === 'staff' || role === 'accountant';
  const ops = fin || role === 'dispatcher';
  const out = [];
  const notes = [];
  const push = (a) => out.push(a);
  const jobs = [];

  if (fin) jobs.push((async () => {
    const { data, error } = await supabase.from('expenses')
      .select('id, expense_no, type, amount, status, created_by, created_by_name, expense_date, approved_at, content')
      .in('status', ['pending', 'approved']).order('expense_date');
    if (error) return;
    data.forEach((e) => {
      const big = Number(e.amount) >= settings.approve_limit;
      const name = `${expenseCode(e.expense_no)} · ${expenseTypes[e.type] || e.type} · ${vnd(e.amount)}`;
      if (e.status === 'pending') {
        if (role !== 'staff' && (big || e.created_by === userId)) return; // việc của Admin / người khác
        const age = daysAgo(e.expense_date, today);
        push({
          key: `exp:${e.id}`, group: 'approve', tone: big || age > 3 ? 'err' : 'warn',
          title: `Chờ duyệt: ${name}`,
          detail: `${big ? 'Từ ngưỡng duyệt trở lên — chỉ Admin duyệt. ' : ''}Lập bởi ${e.created_by_name || '—'}, ngày chi ${fmtDate(e.expense_date)} (${age} ngày trước)${e.content ? ` · ${e.content}` : ''}`,
          href: '/nhan-vien/chi-tien/',
        });
      } else if (e.approved_at && daysAgo(e.approved_at.slice(0, 10), today) > 3) {
        push({
          key: `pay:${e.id}`, group: 'approve', tone: 'warn',
          title: `Đã duyệt nhưng chưa thanh toán: ${name}`,
          detail: `Duyệt ngày ${fmtDate(e.approved_at)} (${daysAgo(e.approved_at.slice(0, 10), today)} ngày trước)`,
          href: '/nhan-vien/chi-tien/',
        });
      }
    });
  })());

  if (role !== 'driver') jobs.push((async () => {
    const [ag, cs] = await Promise.all([
      supabase.rpc('receivable_aging'),
      supabase.from('customers').select('id, customer_no, name'),
    ]);
    if (ag.error || cs.error) return;
    const cus = new Map(cs.data.map((c) => [c.id, c]));
    ag.data.forEach((r) => {
      const c = cus.get(r.customer_id);
      if (!c) return;
      if (r.credit_limit != null && Number(r.debt) > Number(r.credit_limit)) {
        push({
          key: `limit:${c.id}`, group: 'debt', tone: 'err',
          title: `${cusName(c)} vượt hạn mức nợ`,
          detail: `Đang nợ ${vnd(r.debt)} / hạn mức ${vnd(r.credit_limit)} (vượt ${vnd(r.debt - r.credit_limit)})`,
          href: '/nhan-vien/khach-hang/?xem=tuoi-no',
        });
      }
      if (Number(r.d60) > 0) {
        push({
          key: `d60:${c.id}`, group: 'debt', tone: 'warn',
          title: `${cusName(c)} có nợ quá 60 ngày: ${vnd(r.d60)}`,
          detail: `Tổng nợ ${vnd(r.debt)} · đơn cũ nhất ngày ${fmtDate(r.oldest_day)} (${daysAgo(r.oldest_day, today)} ngày)`,
          href: '/nhan-vien/khach-hang/?xem=tuoi-no',
        });
      }
    });
  })());

  if (role === 'staff') jobs.push((async () => {
    const m = monthStart(today);
    const [pl, ex] = await Promise.all([
      supabase.from('plan_targets').select('key, amount').eq('month', m).eq('kind', 'cost'),
      fetchAll(() => supabase.from('expenses').select('type, amount').neq('type', 'advance').gte('expense_date', m).lte('expense_date', today)),
    ]);
    if (pl.error || ex.error) return;
    const spent = {};
    ex.data.forEach((e) => { spent[e.type] = (spent[e.type] || 0) + Number(e.amount); spent.all = (spent.all || 0) + Number(e.amount); });
    pl.data.forEach((p) => {
      const s = spent[p.key] || 0;
      const b = Number(p.amount);
      if (!b || s < b * 0.9) return;
      const label = p.key === 'all' ? 'Tổng chi phí' : expenseTypes[p.key] || p.key;
      push({
        key: `budget:${m}:${p.key}`, group: 'budget', tone: s > b ? 'err' : 'warn',
        title: `${label}: đã chi ${Math.round((s / b) * 100)}% ngân sách`,
        detail: `Đã lập phiếu ${vnd(s)} / ngân sách ${vnd(b)} ${s > b ? `(vượt ${vnd(s - b)})` : `(còn ${vnd(b - s)})`} · ${monthLabel(m)}`,
        href: '/nhan-vien/ngan-sach/',
      });
    });
  })());

  if (ops) jobs.push((async () => {
    const [vs, docs, items, logs] = await Promise.all([
      supabase.from('vehicles').select('id, plate').order('plate'),
      supabase.from('vehicle_docs').select('vehicle_id, kind, expires_on'),
      supabase.from('maint_items').select('*'),
      supabase.from('maint_logs').select('vehicle_id, item_id, done_on'),
    ]);
    if (vs.error || docs.error) return;
    vs.data.forEach((v) => {
      DOC_KINDS.forEach((k) => {
        const s = docStatus(docs.data, v.id, k.id, today);
        if (s.tone !== 'err' && s.tone !== 'warn') return;
        push({
          key: `doc:${v.id}:${k.id}:${s.cur.expires_on}`, group: 'docs', tone: s.tone,
          title: `${v.plate} · ${k.label} ${s.tone === 'err' ? 'đã hết hạn' : 'sắp hết hạn'}`,
          detail: `Hạn ${fmtDate(s.cur.expires_on)} · ${leftText(s)}`, href: '/nhan-vien/han-xe/',
        });
      });
      if (items.error || logs.error) return;
      items.data.forEach((it) => {
        if (!it.every_months) return; // chu kỳ theo km xem ở trang Hồ sơ xe (cần số km Vietmap)
        const s = maintStatus(logs.data, it, v.id, today, () => null);
        if (s.tone !== 'err' && s.tone !== 'warn') return;
        push({
          key: `maint:${v.id}:${it.id}:${s.last.done_on}`, group: 'docs', tone: s.tone,
          title: `${v.plate} · ${it.name} ${s.tone === 'err' ? 'quá hạn' : 'sắp đến hạn'}`,
          detail: `Lần trước ${fmtDate(s.last.done_on)} · ${leftText(s)}`, href: '/nhan-vien/han-xe/',
        });
      });
    });
  })());

  if (ops) jobs.push((async () => {
    try {
      const rows = await callVietmap('status');
      const lim = settings.lost_signal_hours * 3600e3;
      rows.forEach((r) => {
        const t = Date.parse(`${String(r.gpsTime || '').slice(0, 19)}+07:00`);
        const lost = r.lostTime || (Number.isFinite(t) && Date.now() - t > lim);
        if (!lost) return;
        push({
          key: `gps:${plateKey(r.plate)}:${String(r.gpsTime).slice(0, 13)}`, group: 'gps', tone: 'err',
          title: `${r.plate} mất tín hiệu định vị`,
          detail: `Tín hiệu cuối lúc ${dmHm(r.gpsTime)}${r.address ? ` · ${r.address}` : ''} (báo khi quá ${settings.lost_signal_hours} giờ)`,
          href: '/nhan-vien/dinh-vi/',
        });
      });
    } catch {
      notes.push('Không lấy được trạng thái định vị Vietmap, mục "Xe mất tín hiệu" chưa kiểm tra.');
    }
  })());

  if (ops) jobs.push((async () => {
    const from = addMonth(monthStart(today), -1);
    const [rf, ex, ck] = await Promise.all([
      supabase.from('fuel_refills').select('*, vehicles(plate)').gte('refilled_at', `${from}T00:00:00+07:00`),
      supabase.from('expenses').select('id, expense_no, expense_date, amount, litres, unit_price, vehicle_id, fuel_refill_id, vehicles(plate)').eq('type', 'fuel').gte('expense_date', from),
      supabase.from('fuel_checks').select('key, note'),
    ]);
    if (rf.error || ex.error) return;
    const checks = Object.fromEntries((ck.data || []).map((c) => [c.key, c]));
    const bad = {}; // gom các lần lệch theo xe để không tràn danh sách
    reconcile(rf.data, ex.data, checks).forEach((r) => {
      if (!r.refill?.expense_id && r.refill && r.refill.needs_voucher && !r.refill.skipped_at && daysAgo(r.day, today) >= 1) {
        push({
          key: `refill:${r.refill.id}`, group: 'fuel', tone: 'warn',
          title: `${r.plate} · đổ ${String(r.sensor).replace('.', ',')} lít ngày ${fmtDate(r.day)} chưa nhập tiền`,
          detail: 'Lần đổ dầu từ cảm biến chưa có phiếu chi', href: '/nhan-vien/chi-tien/',
        });
      } else if (r.open && r.expense) {
        const b = (bad[r.vehicleId] = bad[r.vehicleId] || { plate: r.plate, n: 0, err: false, labels: {}, from: r.day });
        b.n++; b.err = b.err || r.status.tone === 'err'; b.labels[r.status.label] = (b.labels[r.status.label] || 0) + 1;
        if (r.day < b.from) b.from = r.day;
      }
    });
    Object.entries(bad).forEach(([vid, b]) => push({
      key: `fuelchk:${vid}:${from}`, group: 'fuel', tone: b.err ? 'err' : 'warn',
      title: `${b.plate} · ${b.n} phiếu nhiên liệu lệch cảm biến chưa kiểm tra`,
      detail: `${Object.entries(b.labels).map(([k, v]) => `${k}: ${v}`).join(' · ')} · từ ngày ${fmtDate(b.from)}`,
      href: '/nhan-vien/doi-chieu-dau/',
    }));
  })());

  if (role === 'staff') jobs.push((async () => {
    const prev = addMonth(monthStart(today), -1);
    const { data, error } = await supabase.from('period_locks').select('month').eq('month', prev).maybeSingle();
    if (error || data || +today.slice(8, 10) < 10) return;
    push({
      key: `close:${prev}`, group: 'close', tone: 'warn',
      title: `${monthLabel(prev)} chưa khoá sổ`,
      detail: 'Đã qua ngày 10 của tháng sau. Đối chiếu xong số liệu thì khoá sổ để không ai sửa được số tháng cũ.',
      href: '/nhan-vien/kiem-soat/',
    });
  })());

  await Promise.all(jobs);
  return { alerts: out, notes };
}

export default function Page() {
  const { role, userId } = useRole();
  const isAdmin = role === 'staff';
  const [tab, setTab] = useState('alerts');
  const [settings, setSettings] = useState(null);
  const [data, setData] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [taskErr, setTaskErr] = useState('');
  const [people, setPeople] = useState([]);
  const [assign, setAssign] = useState(null); // cảnh báo đang giao việc (hoặc {} = việc mới tự nhập)
  const [fTone, setFTone] = useState('');

  const loadTasks = useCallback(async () => {
    const { data: t, error } = await supabase.from('tasks').select('*').order('status').order('due_date', { nullsFirst: false }).order('created_at', { ascending: false });
    setTaskErr(error ? 'Chưa có bảng giao việc. Hãy chạy supabase/quan-tri.sql trên Supabase.' : '');
    setTasks(t || []);
  }, []);

  const loadAll = useCallback(async () => {
    setData(null);
    const s = await loadSettings();
    setSettings(s);
    setData(await collect({ role, userId, settings: s }));
  }, [role, userId]);

  useEffect(() => {
    loadAll();
    loadTasks();
    if (isAdmin) {
      supabase.from('staff_roles').select('user_id, full_name, username, email, role').neq('role', 'driver')
        .then(({ data: p }) => setPeople((p || []).map((x) => ({ id: x.user_id, name: x.full_name || x.username || (x.email || '').split('@')[0], role: x.role }))));
    }
  }, [loadAll, loadTasks, isAdmin]);

  const openTaskByKey = useMemo(() => new Map(tasks.filter((t) => t.status === 'open' && t.source_key).map((t) => [t.source_key, t])), [tasks]);
  const alerts = data?.alerts || [];
  const shown = alerts.filter((a) => !fTone || a.tone === fTone);
  const count = (tone) => alerts.filter((a) => a.tone === tone).length;
  const myOpen = tasks.filter((t) => t.assignee === userId && t.status === 'open');
  const today = todayVN();
  const lateTasks = tasks.filter((t) => t.status === 'open' && t.due_date && t.due_date < today);

  return (
    <>
      <div className="staff-head">
        <h1 style={{ fontSize: '1.8rem', margin: 0 }}>Trung tâm cảnh báo</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          {isAdmin && <button className="btn btn-outline" onClick={() => setAssign({})}>+ Giao việc</button>}
          <button className="btn btn-outline" onClick={() => { loadAll(); loadTasks(); }} disabled={!data}>↻ Kiểm tra lại</button>
        </div>
      </div>

      <div className="kpis" style={{ marginBottom: 14, gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <button type="button" className={`kpi kpi-btn ${fTone === 'err' ? 'on' : ''}`} onClick={() => { setTab('alerts'); setFTone(fTone === 'err' ? '' : 'err'); }}>
          <span className="kpi-icon tone-err"><span aria-hidden="true">!</span></span>
          <span className="kpi-text"><span className="kpi-label">Khẩn</span><span className="kpi-value">{data ? count('err') : '…'}</span><span className="kpi-sub">quá hạn, vượt mức</span></span>
        </button>
        <button type="button" className={`kpi kpi-btn ${fTone === 'warn' ? 'on' : ''}`} onClick={() => { setTab('alerts'); setFTone(fTone === 'warn' ? '' : 'warn'); }}>
          <span className="kpi-icon tone-warn"><span aria-hidden="true">●</span></span>
          <span className="kpi-text"><span className="kpi-label">Cần xử lý</span><span className="kpi-value">{data ? count('warn') : '…'}</span><span className="kpi-sub">sắp đến hạn, chờ duyệt</span></span>
        </button>
        <button type="button" className="kpi kpi-btn" onClick={() => setTab('mine')}>
          <span className="kpi-icon tone-blue"><span aria-hidden="true">✓</span></span>
          <span className="kpi-text"><span className="kpi-label">Việc giao cho tôi</span><span className="kpi-value">{myOpen.length}</span><span className="kpi-sub">{myOpen.filter((t) => t.due_date && t.due_date < today).length} việc quá hạn</span></span>
        </button>
        <button type="button" className="kpi kpi-btn" onClick={() => setTab(isAdmin ? 'all' : 'mine')}>
          <span className="kpi-icon tone-navy"><span aria-hidden="true">⏱</span></span>
          <span className="kpi-text"><span className="kpi-label">{isAdmin ? 'Việc đã giao quá hạn' : 'Việc quá hạn của tôi'}</span><span className="kpi-value">{isAdmin ? lateTasks.length : myOpen.filter((t) => t.due_date && t.due_date < today).length}</span><span className="kpi-sub">{isAdmin ? `${tasks.filter((t) => t.status === 'open').length} việc đang mở` : 'theo hạn Admin đặt'}</span></span>
        </button>
      </div>

      <div className="seg" role="tablist" aria-label="Cảnh báo và việc" style={{ marginBottom: 14 }}>
        <button type="button" role="tab" aria-selected={tab === 'alerts'} className={tab === 'alerts' ? 'on' : ''} onClick={() => setTab('alerts')}>Cảnh báo ({alerts.length})</button>
        <button type="button" role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>Việc của tôi ({myOpen.length})</button>
        {isAdmin && <button type="button" role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>Tất cả việc đã giao</button>}
      </div>

      {tab === 'alerts' && (
        !data ? <p className="muted">Đang kiểm tra số liệu các trang…</p> : (
          <>
            {data.notes.map((n) => <p key={n} className="muted small" style={{ marginTop: 0 }}>{n}</p>)}
            {!shown.length && <div className="card alert-empty"><strong>Không có việc nào cần xử lý.</strong><p className="muted">Mọi phiếu chi, công nợ, giấy tờ xe và nhiên liệu đều ổn.</p></div>}
            {GROUPS.map((g) => {
              const list = shown.filter((a) => a.group === g.id).sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'err' ? -1 : 1));
              if (!list.length) return null;
              return (
                <section className="alert-group" key={g.id}>
                  <div className="alert-group-head">
                    <h2>{g.title} <span className="muted">({list.length})</span></h2>
                    <Link href={g.href} className="link-btn">Mở trang →</Link>
                  </div>
                  <ul className="alert-list">
                    {list.map((a) => {
                      const t = openTaskByKey.get(a.key);
                      return (
                        <li key={a.key} className={`alert-item tone-line-${a.tone}`}>
                          <span className={`pill ${a.tone === 'err' ? 'pill-err' : 'pill-warn'}`}>{TONE[a.tone]}</span>
                          <div className="alert-body">
                            <Link href={a.href} className="alert-title">{a.title}</Link>
                            <span className="muted small">{a.detail}</span>
                          </div>
                          <div className="alert-side">
                            {t ? (
                              <span className={`pill ${t.due_date && t.due_date < today ? 'pill-err' : 'pill-blue'}`} title={t.title}>
                                Đã giao {t.assignee_name}{t.due_date ? ` · hạn ${fmtDate(t.due_date)}` : ''}
                              </span>
                            ) : isAdmin ? (
                              <button type="button" className="btn btn-outline sm" onClick={() => setAssign(a)}>Giao việc</button>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </>
        )
      )}

      {tab !== 'alerts' && (
        <TaskTable tasks={tab === 'mine' ? tasks.filter((t) => t.assignee === userId) : tasks} err={taskErr} isAdmin={isAdmin} userId={userId} reload={loadTasks} showAssignee={tab === 'all'} />
      )}

      {assign && (
        <AssignModal alert={assign} people={people} onClose={() => setAssign(null)} onSaved={() => { setAssign(null); loadTasks(); }} />
      )}
    </>
  );
}

function TaskTable({ tasks, err, isAdmin, userId, reload, showAssignee }) {
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState('');
  const [fStatus, setFStatus] = useState('open');
  const today = todayVN();
  const list = tasks.filter((t) => !fStatus || t.status === fStatus);

  const toggle = async (t) => {
    setBusy(t.id); setMsg('');
    const by = await myName();
    const { error } = await supabase.from('tasks').update(t.status === 'open' ? { status: 'done', done_by_name: by } : { status: 'open' }).eq('id', t.id);
    setBusy(null);
    if (error) setMsg('Không cập nhật được việc. Vui lòng thử lại.');
    reload();
  };
  const remove = async (t) => {
    if (!window.confirm(`Xoá việc ${taskCode(t.task_no)}?`)) return;
    setMsg('');
    const { data, error } = await supabase.from('tasks').delete().eq('id', t.id).select('id');
    if (error || !data?.length) setMsg(`Không xoá được việc ${taskCode(t.task_no)}. Tài khoản này có thể không có quyền xoá.`);
    reload();
  };

  if (err) return <p className="err">{err}</p>;
  return (
    <>
      <div className="period-bar">
        <select aria-label="Trạng thái việc" value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
          <option value="open">Đang mở</option>
          <option value="done">Đã xong</option>
          <option value="">Tất cả</option>
        </select>
        <span className="muted small">{list.length} việc</span>
      </div>
      {msg && <p className="err">{msg}</p>}
      <div className="table-wrap">
        <table className="staff-table task-table">
          <thead>
            <tr>
              <th>Mã</th>
              <th>Việc cần làm</th>
              {showAssignee && <th>Người nhận</th>}
              <th>Hạn xử lý</th>
              <th>Giao bởi</th>
              <th>Trạng thái</th>
              <th aria-label="Thao tác" />
            </tr>
          </thead>
          <tbody>
            {list.map((t) => {
              const late = t.status === 'open' && t.due_date && t.due_date < today;
              return (
                <tr key={t.id}>
                  <td className="nowrap"><strong>{taskCode(t.task_no)}</strong></td>
                  <td>
                    {t.link ? <Link href={t.link} className="alert-title">{t.title}</Link> : <strong>{t.title}</strong>}
                    {t.note && <div className="muted small">{t.note}</div>}
                  </td>
                  {showAssignee && <td>{t.assignee_name || '—'}</td>}
                  <td className="nowrap">{t.due_date ? <span className={late ? 'amt-out' : ''}>{fmtDate(t.due_date)}{late ? ' · quá hạn' : ''}</span> : '—'}</td>
                  <td className="muted small nowrap">{t.created_by_name || '—'}<br />{fmtDate(t.created_at)}</td>
                  <td className="nowrap">
                    {t.status === 'done'
                      ? <span className="pill pill-ok" title={t.done_at ? `Xong lúc ${fmtDate(t.done_at)}` : ''}>Đã xong{t.done_by_name ? ` · ${t.done_by_name}` : ''}</span>
                      : <span className={`pill ${late ? 'pill-err' : 'pill-warn'}`}>Đang mở</span>}
                  </td>
                  <td className="nowrap" style={{ textAlign: 'right' }}>
                    {(isAdmin || t.assignee === userId) && (
                      <button type="button" className="btn btn-outline sm" disabled={busy === t.id} onClick={() => toggle(t)}>
                        {t.status === 'open' ? '✓ Đã xong' : 'Mở lại'}
                      </button>
                    )}
                    {isAdmin && <button type="button" className="icon-btn" aria-label="Xoá việc" onClick={() => remove(t)} style={{ marginLeft: 6 }}>✕</button>}
                  </td>
                </tr>
              );
            })}
            {!list.length && <tr><td colSpan={showAssignee ? 7 : 6} className="muted" style={{ textAlign: 'center', padding: 24 }}>Không có việc nào.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function AssignModal({ alert, people, onClose, onSaved }) {
  const plus = (n) => new Date(Date.parse(todayVN()) + n * 86400e3).toISOString().slice(0, 10);
  const [title, setTitle] = useState(alert.title || '');
  const [who, setWho] = useState('');
  const [due, setDue] = useState(plus(alert.tone === 'err' ? 1 : 3));
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!title.trim()) return setErr('Vui lòng nhập việc cần làm.');
    const p = people.find((x) => x.id === who);
    if (!p) return setErr('Vui lòng chọn người nhận việc.');
    setBusy(true);
    const [{ data: u }, by] = await Promise.all([supabase.auth.getUser(), myName()]);
    const { error } = await supabase.from('tasks').insert({
      title: title.trim(), link: alert.href || null, source_key: alert.key || null, assignee: p.id, assignee_name: p.name,
      due_date: due || null, note: note.trim() || null, created_by: u?.user?.id, created_by_name: by,
    });
    setBusy(false);
    if (error) return setErr(error.code === '23505' ? 'Cảnh báo này đã được giao cho người khác.' : 'Không giao được việc. Vui lòng thử lại.');
    onSaved();
  };

  return (
    <Modal title="Giao việc" onClose={onClose} width={560}>
      {alert.detail && <p className="muted small" style={{ marginTop: 0 }}>{alert.detail}</p>}
      <div className="field">
        <label htmlFor="t-title">Việc cần làm *</label>
        <input id="t-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="t-who">Người nhận *</label>
          <select id="t-who" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">— Chọn người —</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({roleLabel[p.role]})</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="t-due">Hạn xử lý</label>
          <DateInput id="t-due" value={due} onChange={setDue} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="t-note">Ghi chú</label>
        <input id="t-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="VD: gọi khách trước thứ Sáu" />
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="modal-actions">
        <button className="btn btn-outline" onClick={onClose}>Huỷ</button>
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Đang giao…' : 'Giao việc'}</button>
      </div>
    </Modal>
  );
}
