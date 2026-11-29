'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { supabase, vnd, orderCode, displayLogin } from '../../../lib/supabase';
import DateInput from '../../../components/DateInput';
import MoneyInput from '../../../components/staff/MoneyInput';
import { useRole } from '../../../components/staff/Role';
import { rangeOf, shiftAnchor, todayIso, dmy } from '../../../lib/period';
import { callVietmap, dayRange, plateKey, vnTime, hm } from '../../../lib/vietmap';

// Đối chiếu phí cầu đường theo TỪNG ĐƠN HÀNG.
// - Vietmap cho biết xe qua trạm nào, lúc nào. Giá Vietmap báo không đúng thực tế nên chỉ để tham khảo; tiền thật bị trừ
//   do Admin / Kế toán nhập cho từng lần qua trạm (bảng toll_passes, supabase/qua-tram.sql).
// - Mỗi lần qua trạm được gán cho một đơn theo thứ tự: (1) đơn người dùng chọn; (2) giờ qua trạm nằm trong giờ chạy của
//   chuyến (trang Chuyến xe: từ 30 phút trước lúc bắt đầu đến lúc kết thúc); (3) hôm đó xe chỉ có một đơn.
//   Không gán được thì là "chưa xác định đơn" (xe có nhiều đơn trong ngày) hoặc "không có đơn".
// - Đơn có lần qua trạm mà không nhập phí cầu đường: báo chưa khớp Vietmap. Đơn có phí mà GPS không qua trạm: báo như cũ.
const PERIODS = [
  { id: 'week', label: 'Tuần' },
  { id: 'month', label: 'Tháng' },
];
const TRIP_LEAD_MS = 30 * 60000;
const HOW = { manual: 'người dùng chọn', trip: 'theo giờ chạy chuyến', only: 'xe chỉ có 1 đơn hôm đó' };

const passKey = (p) => `${p.id}|${p.from || p.to}`;
const passDay = (p) => String(p.from || p.to).slice(0, 10);
const gateName = (p) => (p.toGate && p.toGate !== p.fromGate ? `${p.fromGate} → ${p.toGate}` : p.fromGate || 'Trạm thu phí');
const prevDay = (iso) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${vnd(Math.abs(n))}`;

function stateOf(r) {
  if (!r.order) return r.candidates > 1 ? { tone: 'warn', label: 'Qua trạm, chưa xác định đơn' } : { tone: 'err', label: 'Qua trạm, không có đơn' };
  if (r.passes.length && !r.onOrder) return { tone: 'err', label: 'Có qua trạm, đơn chưa nhập phí: chưa khớp Vietmap' };
  if (!r.passes.length) return r.pendingLone ? { tone: 'warn', label: 'Xe có lần qua trạm chưa xác định đơn' } : { tone: 'err', label: 'Đơn có phí, GPS không qua trạm' };
  if (r.missing) return { tone: 'warn', label: `Chưa nhập tiền thực tế ${r.missing} lần qua trạm` };
  if (r.diff === 0) return { tone: 'ok', label: 'Khớp' };
  return { tone: 'err', label: r.diff > 0 ? 'Thực tế cao hơn đơn' : 'Đơn ghi cao hơn thực tế' };
}

export default function Page() {
  const [period, setPeriod] = useState('month');
  const [anchor, setAnchor] = useState(todayIso());
  const range = useMemo(() => rangeOf(period, anchor), [period, anchor]);
  const [plate, setPlate] = useState('');
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [cars, setCars] = useState(null);
  const [data, setData] = useState(null); // { passes, orders, trips, saved }
  const [err, setErr] = useState('');
  const [tableErr, setTableErr] = useState('');
  const [open, setOpen] = useState(null);
  const [reload, setReload] = useState(0);
  const { role } = useRole();
  const canEdit = role === 'staff' || role === 'accountant';

  useEffect(() => {
    callVietmap('vehicles').then(setCars).catch((e) => setErr(e.message));
  }, []);

  useEffect(() => {
    if (!cars) return;
    let live = true;
    (async () => {
      try {
        const to = range.to > todayIso() ? todayIso() : range.to;
        const from1 = prevDay(range.from); // đơn của ngày trước: chuyến chạy qua nửa đêm
        const [passes, o, t, s] = await Promise.all([
          range.from > to ? [] : callVietmap('tollgates', { ids: cars.map((c) => c.id), ...dayRange(range.from, to) }),
          supabase.from('orders').select('id, order_no, plate, ship_date, toll_fee, driver').gte('ship_date', from1).lte('ship_date', range.to).not('plate', 'is', null),
          supabase.from('order_trips').select('order_id, start_at, end_at').gte('ship_date', from1).lte('ship_date', range.to),
          supabase.from('toll_passes').select('*').gte('passed_at', `${range.from}T00:00:00+07:00`).lte('passed_at', `${range.to}T23:59:59+07:00`),
        ]);
        if (o.error) throw new Error('Không tải được đơn hàng. Vui lòng thử lại.');
        if (!live) return;
        setData({ passes, orders: o.data, trips: t.error ? [] : t.data, saved: Object.fromEntries((s.data || []).map((x) => [x.key, x])) });
        setTableErr(s.error ? 'Chưa có bảng lưu tiền qua trạm trong database: cần chạy supabase/qua-tram.sql (README mục 3zc) rồi mới nhập được tiền thực tế.' : '');
        setErr('');
      } catch (e) {
        if (live) setErr(e.message);
      }
    })();
    return () => {
      live = false;
    };
  }, [cars, range.from, range.to, reload]);

  // Gán từng lần qua trạm cho đơn, rồi lập một dòng cho mỗi đơn (và cho các lần qua trạm chưa gán được)
  const rows = useMemo(() => {
    if (!data || !cars) return [];
    const carPlate = Object.fromEntries(cars.map((c) => [c.id, c.plate]));
    const tripOf = Object.fromEntries(data.trips.map((x) => [x.order_id, x]));
    const orderById = Object.fromEntries(data.orders.map((o) => [o.id, o]));
    const byPlateDay = {};
    data.orders.forEach((o) => (byPlateDay[`${plateKey(o.plate)}|${o.ship_date}`] ||= []).push(o));
    const assigned = {};
    const lone = {};
    data.passes.forEach((p0) => {
      const key = passKey(p0);
      const s = data.saved[key];
      const plate = carPlate[p0.id] || '';
      const day = passDay(p0);
      const p = { ...p0, key, plate, day, amount: s?.amount != null ? Number(s.amount) : null, savedOrder: s?.order_id || null, by: s?.updated_by_name || '' };
      const same = byPlateDay[`${plateKey(plate)}|${day}`] || [];
      let o = p.savedOrder ? orderById[p.savedOrder] : null;
      let how = o ? 'manual' : '';
      if (!o) {
        const ms = vnTime(p.from || p.to);
        o = [...same, ...(byPlateDay[`${plateKey(plate)}|${prevDay(day)}`] || [])].find((x) => {
          const tr = tripOf[x.id];
          return tr?.start_at && tr?.end_at && ms >= Date.parse(tr.start_at) - TRIP_LEAD_MS && ms <= Date.parse(tr.end_at);
        });
        if (o) how = 'trip';
      }
      if (!o && same.length === 1) [o, how] = [same[0], 'only'];
      p.how = how;
      if (o) (assigned[o.id] ||= []).push(p);
      else (lone[`${plateKey(plate)}|${day}`] ||= { plate, day, passes: [], candidates: same.length }).passes.push(p);
    });
    const sum = (ps) => ps.reduce((a, p) => a + (p.amount || 0), 0);
    const byTime = (a, b) => vnTime(a.from) - vnTime(b.from);
    const out = [];
    data.orders.forEach((o) => {
      const passes = (assigned[o.id] || []).sort(byTime);
      const onOrder = Number(o.toll_fee || 0);
      if (!passes.length && !onOrder) return;
      if (o.ship_date < range.from && !passes.length) return;
      const real = sum(passes);
      out.push({
        key: o.id, order: o, plate: o.plate, day: o.ship_date, passes, onOrder, real, diff: real - onOrder,
        missing: passes.filter((p) => p.amount == null).length,
        pendingLone: lone[`${plateKey(o.plate)}|${o.ship_date}`]?.passes.length || 0,
      });
    });
    Object.entries(lone).forEach(([k, g]) => {
      const passes = g.passes.sort(byTime);
      const real = sum(passes);
      out.push({ key: `x${k}`, order: null, plate: g.plate, day: g.day, passes, candidates: g.candidates, onOrder: 0, real, diff: real, missing: passes.filter((p) => p.amount == null).length });
    });
    return out
      .map((r) => ({ ...r, state: stateOf(r) }))
      .sort((a, b) => b.day.localeCompare(a.day) || a.plate.localeCompare(b.plate) || (a.order?.order_no || 0) - (b.order?.order_no || 0));
  }, [data, cars, range.from]);

  // Đơn có thể chọn cho một lần qua trạm: đơn của xe đó trong ngày và ngày trước
  const ordersFor = (pl, day) => (data?.orders || []).filter((o) => plateKey(o.plate) === plateKey(pl) && (o.ship_date === day || o.ship_date === prevDay(day)));

  const shown = rows.filter((r) => (!plate || plateKey(r.plate) === plate) && (!onlyDiff || r.state.tone !== 'ok'));
  const plates = useMemo(() => [...new Map((cars || []).map((c) => [plateKey(c.plate), c.plate])).entries()], [cars]);
  const t = shown.reduce(
    (a, r) => ({ real: a.real + r.real, onOrders: a.onOrders + r.onOrder, bad: a.bad + (r.state.tone !== 'ok' ? 1 : 0), missing: a.missing + r.missing }),
    { real: 0, onOrders: 0, bad: 0, missing: 0 }
  );

  return (
    <>
      <div className="staff-head">
        <h1 style={{ fontSize: '1.8rem', margin: 0 }}>Đối chiếu cầu đường</h1>
      </div>

      <div className="period-bar">
        <div className="seg" role="radiogroup" aria-label="Kỳ xem">
          {PERIODS.map((p) => (
            <button type="button" key={p.id} role="radio" aria-checked={period === p.id} className={period === p.id ? 'on' : ''} onClick={() => setPeriod(p.id)}>{p.label}</button>
          ))}
        </div>
        <div className="period-nav">
          <button type="button" className="btn btn-outline sm" onClick={() => setAnchor((a) => shiftAnchor(period, a, -1))} aria-label="Kỳ trước">‹</button>
          <DateInput aria-label="Chọn một ngày trong kỳ" value={anchor} onChange={(v) => v && setAnchor(v)} />
          <button type="button" className="btn btn-outline sm" onClick={() => setAnchor((a) => shiftAnchor(period, a, 1))} aria-label="Kỳ sau">›</button>
          <button type="button" className="btn btn-outline sm" onClick={() => setAnchor(todayIso())}>Hôm nay</button>
        </div>
        <strong className="period-label">{range.label}</strong>
        <select aria-label="Chọn xe" value={plate} onChange={(e) => setPlate(e.target.value)}>
          <option value="">Tất cả xe</option>
          {plates.map(([k, p]) => <option key={k} value={k}>{p}</option>)}
        </select>
        <label className="check-inline" style={{ marginLeft: 'auto' }}>
          <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} /> Chỉ hiện dòng cần kiểm tra
        </label>
      </div>

      <div className="kpis" style={{ marginBottom: 14, gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <div className="kpi"><span className="kpi-icon tone-navy"><span aria-hidden="true">₫</span></span><span className="kpi-text"><span className="kpi-label">Tiền qua trạm thực tế</span><span className="kpi-value">{vnd(t.real)}</span><span className={`kpi-sub ${t.missing ? 'amt-out' : ''}`}>{t.missing ? `còn ${t.missing} lần qua trạm chưa nhập tiền` : 'theo số tiền đã nhập cho từng lần qua trạm'}</span></span></div>
        <div className="kpi"><span className="kpi-icon tone-navy"><span aria-hidden="true">#</span></span><span className="kpi-text"><span className="kpi-label">Phí cầu đường trên đơn</span><span className="kpi-value">{vnd(t.onOrders)}</span><span className="kpi-sub">{range.label}</span></span></div>
        <div className="kpi"><span className={`kpi-icon ${t.real !== t.onOrders ? 'tone-err' : 'tone-ok'}`}><span aria-hidden="true">±</span></span><span className="kpi-text"><span className="kpi-label">Chênh lệch</span><span className={`kpi-value ${t.real !== t.onOrders ? 'amt-out' : ''}`}>{signed(t.real - t.onOrders)}</span><span className="kpi-sub">thực tế − trên đơn</span></span></div>
        <div className="kpi"><span className={`kpi-icon ${t.bad ? 'tone-err' : 'tone-ok'}`}><span aria-hidden="true">!</span></span><span className="kpi-text"><span className="kpi-label">Cần kiểm tra</span><span className="kpi-value">{t.bad}</span><span className="kpi-sub">trên {shown.length} dòng</span></span></div>
      </div>

      {err && <p className="err" role="alert">{err}</p>}
      {tableErr && <p className="err" role="alert">{tableErr}</p>}
      {data && !data.passes.length && t.onOrders > 0 && (
        <p className="err" role="status">
          Vietmap không trả về lần qua trạm thu phí nào trong kỳ này. Nếu báo cáo Trạm thu phí trên trang Vietmap vẫn có dữ liệu, hãy báo người quản trị hệ thống kiểm tra Edge Function “vietmap”.
        </p>
      )}
      <p className="muted small fc-sub">
        Mỗi dòng là một đơn hàng: các lần qua trạm Vietmap ghi nhận thuộc đơn đó, tiền thực tế bị trừ (nhập ở “Chi tiết”), so với phí cầu đường nhập trên đơn.
        Lần qua trạm được gán cho đơn theo thứ tự: đơn đã chọn tay, giờ chạy chuyến ở trang Chuyến xe, hoặc xe chỉ có một đơn trong ngày. Không gán được thì hiện thành dòng riêng để chọn đơn.
      </p>

      <div className="table-wrap">
        <table className="staff-table fc-table">
          <thead>
            <tr>
              <th>Ngày</th>
              <th>Xe</th>
              <th>Đơn hàng</th>
              <th className="num">Lần qua trạm</th>
              <th className="num">Thực tế (đã nhập)</th>
              <th className="num">Trên đơn hàng</th>
              <th className="num">Chênh lệch</th>
              <th>Kết quả</th>
              <th aria-label="Thao tác"></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const isOpen = open === r.key;
              return (
                <Fragment key={r.key}>
                  <tr className={r.state.tone === 'err' ? 'fc-err' : r.state.tone === 'warn' ? 'fc-warn' : ''}>
                    <td><strong>{dmy(r.day)}</strong></td>
                    <td>{r.plate}</td>
                    <td>{r.order ? <><strong>{orderCode(r.order.order_no)}</strong>{r.order.driver && <div className="muted small">{r.order.driver}</div>}</> : <span className="muted">—</span>}</td>
                    <td className="num">{r.passes.length}</td>
                    <td className="num">{vnd(r.real)}{r.missing > 0 && <div className="small amt-out">thiếu {r.missing} lần</div>}</td>
                    <td className="num">{vnd(r.onOrder)}</td>
                    <td className="num"><strong className={r.diff ? 'amt-out' : ''}>{r.diff ? signed(r.diff) : '0 đ'}</strong></td>
                    <td><span className={`pill pill-${r.state.tone}`}>{r.state.label}</span></td>
                    <td><button type="button" className="link-btn" onClick={() => setOpen(isOpen ? null : r.key)}>{isOpen ? 'Ẩn' : 'Chi tiết'}</button></td>
                  </tr>
                  {isOpen && (
                    <tr className="toll-detail">
                      <td colSpan={9}>
                        <PassEditor key={r.passes.map((p) => `${p.key}:${p.amount ?? ''}:${p.savedOrder || ''}`).join(',')} row={r} ordersFor={ordersFor} canEdit={canEdit && !tableErr} onSaved={() => setReload((x) => x + 1)} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {data && !shown.length && <tr><td colSpan={9} className="muted">{onlyDiff ? 'Không có dòng nào cần kiểm tra.' : 'Không có phí cầu đường nào trong kỳ này.'}</td></tr>}
            {!data && !err && <tr><td colSpan={9} className="muted">Đang tải...</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

// Các lần qua trạm của một dòng: nhập tiền thực tế bị trừ và chọn đơn. Admin, Kế toán sửa; Điều phối chỉ xem.
function PassEditor({ row, ordersFor, canEdit, onSaved }) {
  const init = () => Object.fromEntries(row.passes.map((p) => [p.key, { amount: p.amount == null ? '' : String(p.amount), order: p.savedOrder || '' }]));
  const [vals, setVals] = useState(init);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k, f, v) => setVals((s) => ({ ...s, [k]: { ...s[k], [f]: v } }));
  const changed = row.passes.filter((p) => vals[p.key].amount !== (p.amount == null ? '' : String(p.amount)) || vals[p.key].order !== (p.savedOrder || ''));

  async function save() {
    setBusy(true);
    setError('');
    const { data: u } = await supabase.auth.getUser();
    const who = displayLogin(u?.user?.email);
    const { error: er } = await supabase.from('toll_passes').upsert(
      changed.map((p) => ({
        key: p.key,
        plate: p.plate || row.plate,
        passed_at: new Date(vnTime(p.from || p.to)).toISOString(),
        gate: gateName(p).slice(0, 200),
        amount: vals[p.key].amount === '' ? null : Number(vals[p.key].amount),
        order_id: vals[p.key].order || null,
        updated_by_name: who,
        updated_at: new Date().toISOString(),
      }))
    );
    setBusy(false);
    if (er) return setError(er.code === '42501' ? 'Chỉ Admin và Kế toán được nhập tiền qua trạm.' : 'Không lưu được. Vui lòng thử lại.');
    onSaved();
  }

  return (
    <div className="toll-cols">
      <div>
        <h3>Các lần qua trạm (Vietmap)</h3>
        {row.passes.length ? (
          <table className="staff-table">
            <thead>
              <tr><th>Giờ</th><th>Trạm</th><th className="num">Vietmap báo</th><th className="num">Tiền thực tế bị trừ</th><th>Đơn hàng</th></tr>
            </thead>
            <tbody>
              {row.passes.map((p) => {
                const opts = ordersFor(p.plate || row.plate, p.day);
                return (
                  <tr key={p.key}>
                    <td>{dmy(p.day)} {hm(p.from)}</td>
                    <td>{gateName(p)}</td>
                    <td className="num muted">{vnd(p.price)}</td>
                    <td className="num">
                      {canEdit
                        ? <MoneyInput className="plan-in" aria-label={`Tiền thực tế lúc ${hm(p.from)}`} placeholder="Chưa nhập" value={vals[p.key].amount} onChange={(x) => set(p.key, 'amount', x)} />
                        : p.amount == null ? <span className="pill pill-warn">chưa nhập</span> : vnd(p.amount)}
                      {p.by && <div className="muted small">{p.by}</div>}
                    </td>
                    <td>
                      {canEdit ? (
                        <select aria-label={`Đơn của lần qua trạm lúc ${hm(p.from)}`} value={vals[p.key].order} onChange={(e) => set(p.key, 'order', e.target.value)}>
                          <option value="">{p.how && p.how !== 'manual' ? `Tự xác định (${HOW[p.how]})` : 'Tự xác định'}</option>
                          {opts.map((o) => <option key={o.id} value={o.id}>{orderCode(o.order_no)} · {dmy(o.ship_date)}{o.toll_fee ? ` · phí ${vnd(o.toll_fee)}` : ' · chưa nhập phí'}</option>)}
                        </select>
                      ) : <span className="muted">{p.how ? HOW[p.how] : 'chưa xác định'}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="muted">Vietmap không ghi nhận lần qua trạm nào cho đơn này.</p>}
        {error && <p className="err" role="alert">{error}</p>}
        {canEdit && row.passes.length > 0 && (
          <div className="modal-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="btn btn-primary" disabled={busy || !changed.length} onClick={save}>{busy ? 'Đang lưu...' : 'Lưu'}</button>
          </div>
        )}
      </div>
      <div>
        <h3>Phí cầu đường trên đơn</h3>
        {row.order ? (
          <p><strong>{orderCode(row.order.order_no)}</strong>{row.order.driver ? ` · ${row.order.driver}` : ''} <strong>{vnd(row.onOrder)}</strong></p>
        ) : (
          <>
            <p className="muted">{row.candidates > 1 ? `Hôm đó xe có ${row.candidates} đơn và chưa tính giờ chạy chuyến: chọn đơn cho từng lần qua trạm, hoặc tính giờ ở trang Chuyến xe.` : 'Xe không có đơn nào trong ngày này.'}</p>
            <ul>
              {ordersFor(row.plate, row.day).map((o) => (
                <li key={o.id}><strong>{orderCode(o.order_no)}</strong> · {dmy(o.ship_date)}{o.driver ? ` · ${o.driver}` : ''} <strong>{vnd(o.toll_fee || 0)}</strong></li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
