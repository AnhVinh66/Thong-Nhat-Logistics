'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { supabase, vnd, orderCode } from '../../../lib/supabase';
import DateInput from '../../../components/DateInput';
import { rangeOf, shiftAnchor, todayIso, dmy } from '../../../lib/period';
import { callVietmap, dayRange, plateKey, vnTime, hm } from '../../../lib/vietmap';

// So phí cầu đường thực tế (các lần qua trạm thu phí theo Vietmap) với phí cầu đường ghi trên đơn hàng, theo từng xe từng ngày.
// Chỉ cần lệch là cảnh báo.
const PERIODS = [
  { id: 'week', label: 'Tuần' },
  { id: 'month', label: 'Tháng' },
];

function stateOf(r) {
  if (r.passes.length && !r.real) return { tone: 'warn', label: 'Qua trạm, Vietmap chưa có giá vé' };
  if (r.diff === 0) return { tone: 'ok', label: 'Khớp' };
  if (!r.orders.length) return { tone: 'err', label: 'Qua trạm, không có đơn' };
  if (!r.passes.length) return { tone: 'err', label: 'Đơn có phí, GPS không qua trạm' };
  return { tone: 'err', label: r.diff > 0 ? 'Thực tế cao hơn đơn' : 'Đơn ghi cao hơn thực tế' };
}
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${vnd(Math.abs(n))}`;

export default function Page() {
  const [period, setPeriod] = useState('month');
  const [anchor, setAnchor] = useState(todayIso());
  const range = useMemo(() => rangeOf(period, anchor), [period, anchor]);
  const [plate, setPlate] = useState('');
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [cars, setCars] = useState(null);
  const [data, setData] = useState(null); // { passes, orders, trips }
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    callVietmap('vehicles').then(setCars).catch((e) => setErr(e.message));
  }, []);

  useEffect(() => {
    if (!cars) return;
    let live = true;
    setData(null);
    (async () => {
      try {
        const to = range.to > todayIso() ? todayIso() : range.to;
        const [passes, o, t] = await Promise.all([
          range.from > to ? [] : callVietmap('tollgates', { ids: cars.map((c) => c.id), ...dayRange(range.from, to) }),
          supabase.from('orders').select('id, order_no, plate, ship_date, toll_fee, driver').gte('ship_date', range.from).lte('ship_date', range.to).not('plate', 'is', null),
          supabase.from('order_trips').select('order_id, start_at, end_at').gte('ship_date', range.from).lte('ship_date', range.to),
        ]);
        if (o.error) throw new Error('Không tải được đơn hàng. Vui lòng thử lại.');
        if (live) setData({ passes, orders: o.data, trips: t.error ? [] : t.data });
        if (live) setErr('');
      } catch (e) {
        if (live) setErr(e.message);
      }
    })();
    return () => {
      live = false;
    };
  }, [cars, range.from, range.to]);

  // Gộp theo xe + ngày
  const rows = useMemo(() => {
    if (!data || !cars) return [];
    const carPlate = Object.fromEntries(cars.map((c) => [c.id, c.plate]));
    const tripOf = Object.fromEntries(data.trips.map((x) => [x.order_id, x]));
    const g = {};
    const at = (p, day) => {
      const k = `${plateKey(p)}|${day}`;
      return (g[k] = g[k] || { key: k, plate: p, day, passes: [], orders: [] });
    };
    data.orders.forEach((o) => at(o.plate, o.ship_date).orders.push(o));
    data.passes.forEach((p) => {
      const pl = carPlate[p.id] || '';
      const day = String(p.from || p.to).slice(0, 10);
      const known = Object.values(g).find((x) => plateKey(x.plate) === plateKey(pl) && x.day === day);
      (known || at(pl, day)).passes.push(p);
    });
    return Object.values(g).map((r) => {
      const real = r.passes.reduce((a, p) => a + p.price, 0);
      const onOrders = r.orders.reduce((a, o) => a + Number(o.toll_fee || 0), 0);
      // Lần qua trạm thuộc chuyến nào (nếu đã tính giờ chuyến ở trang Chuyến xe)
      const passes = r.passes
        .map((p) => {
          const ms = vnTime(p.from || p.to);
          const o = r.orders.find((x) => {
            const tr = tripOf[x.id];
            return tr?.start_at && tr?.end_at && ms >= Date.parse(tr.start_at) - 30 * 60000 && ms <= Date.parse(tr.end_at);
          });
          return { ...p, order: o || null };
        })
        .sort((a, b) => vnTime(a.from) - vnTime(b.from));
      return { ...r, passes, real, onOrders, diff: real - onOrders };
    }).filter((r) => r.passes.length || r.real || r.onOrders).sort((a, b) => b.day.localeCompare(a.day) || a.plate.localeCompare(b.plate));
  }, [data, cars]);

  const shown = rows.filter((r) => (!plate || plateKey(r.plate) === plate) && (!onlyDiff || r.diff !== 0));
  const plates = useMemo(() => [...new Map((cars || []).map((c) => [plateKey(c.plate), c.plate])).entries()], [cars]);
  const t = shown.reduce((a, r) => ({ real: a.real + r.real, onOrders: a.onOrders + r.onOrders, bad: a.bad + (r.diff !== 0 ? 1 : 0) }), { real: 0, onOrders: 0, bad: 0 });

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
          <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} /> Chỉ hiện ngày bị lệch
        </label>
      </div>

      <div className="kpis" style={{ marginBottom: 14, gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <div className="kpi"><span className="kpi-icon tone-navy"><span aria-hidden="true">₫</span></span><span className="kpi-text"><span className="kpi-label">Phí thực tế (Vietmap)</span><span className="kpi-value">{vnd(t.real)}</span><span className="kpi-sub">tổng giá vé các trạm xe đã qua</span></span></div>
        <div className="kpi"><span className="kpi-icon tone-navy"><span aria-hidden="true">#</span></span><span className="kpi-text"><span className="kpi-label">Phí cầu đường trên đơn</span><span className="kpi-value">{vnd(t.onOrders)}</span><span className="kpi-sub">{range.label}</span></span></div>
        <div className="kpi"><span className={`kpi-icon ${t.real !== t.onOrders ? 'tone-err' : 'tone-ok'}`}><span aria-hidden="true">±</span></span><span className="kpi-text"><span className="kpi-label">Chênh lệch</span><span className={`kpi-value ${t.real !== t.onOrders ? 'amt-out' : ''}`}>{signed(t.real - t.onOrders)}</span><span className="kpi-sub">thực tế − trên đơn</span></span></div>
        <div className="kpi"><span className={`kpi-icon ${t.bad ? 'tone-err' : 'tone-ok'}`}><span aria-hidden="true">!</span></span><span className="kpi-text"><span className="kpi-label">Ngày-xe bị lệch</span><span className="kpi-value">{t.bad}</span><span className="kpi-sub">trên {shown.length} ngày-xe có phí</span></span></div>
      </div>

      {err && <p className="err" role="alert">{err}</p>}
      {data && !data.passes.length && t.onOrders > 0 && (
        <p className="err" role="status">
          Vietmap không trả về lần qua trạm thu phí nào trong kỳ này, nên cột Thực tế đang là 0 đ. Nếu báo cáo Trạm thu phí trên trang Vietmap vẫn có dữ liệu, hãy báo người quản trị hệ thống kiểm tra Edge Function “vietmap”.
        </p>
      )}
      <p className="muted small fc-sub">
        Mỗi dòng là một xe trong một ngày: cộng giá vé các trạm thu phí Vietmap ghi nhận, so với tổng phí cầu đường nhập trên các đơn của xe hôm đó. Lệch bất kỳ số tiền nào đều báo đỏ.
        Bấm “Chi tiết” để xem từng lần qua trạm (thuộc đơn nào nếu đã tính giờ chuyến ở trang Chuyến xe).
      </p>

      <div className="table-wrap">
        <table className="staff-table fc-table">
          <thead>
            <tr>
              <th>Ngày</th>
              <th>Xe</th>
              <th>Đơn hàng</th>
              <th className="num">Lần qua trạm</th>
              <th className="num">Thực tế (Vietmap)</th>
              <th className="num">Trên đơn hàng</th>
              <th className="num">Chênh lệch</th>
              <th>Kết quả</th>
              <th aria-label="Thao tác"></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const s = stateOf(r);
              const isOpen = open === r.key;
              return (
                <Fragment key={r.key}>
                  <tr className={s.tone === 'err' ? 'fc-err' : ''}>
                    <td><strong>{dmy(r.day)}</strong></td>
                    <td>{r.plate}</td>
                    <td>{r.orders.length ? r.orders.map((o) => orderCode(o.order_no)).join(', ') : <span className="muted">—</span>}</td>
                    <td className="num">{r.passes.length}</td>
                    <td className="num">{vnd(r.real)}</td>
                    <td className="num">{vnd(r.onOrders)}</td>
                    <td className="num"><strong className={r.diff ? 'amt-out' : ''}>{r.diff ? signed(r.diff) : '0 đ'}</strong></td>
                    <td><span className={`pill pill-${s.tone}`}>{s.label}</span></td>
                    <td><button type="button" className="link-btn" onClick={() => setOpen(isOpen ? null : r.key)}>{isOpen ? 'Ẩn' : 'Chi tiết'}</button></td>
                  </tr>
                  {isOpen && (
                    <tr className="toll-detail">
                      <td colSpan={9}>
                        <div className="toll-cols">
                          <div>
                            <h3>Các lần qua trạm (Vietmap)</h3>
                            {r.passes.length ? (
                              <ul>
                                {r.passes.map((p, i) => (
                                  <li key={i}>
                                    <span className="muted">{hm(p.from)}</span> {p.fromGate}{p.toGate && p.toGate !== p.fromGate ? ` → ${p.toGate}` : ''}
                                    <strong> {vnd(p.price)}</strong>
                                    {p.order && <span className="muted"> · {orderCode(p.order.order_no)}</span>}
                                  </li>
                                ))}
                              </ul>
                            ) : <p className="muted">Không ghi nhận lần qua trạm nào.</p>}
                          </div>
                          <div>
                            <h3>Phí cầu đường trên đơn</h3>
                            {r.orders.length ? (
                              <ul>
                                {r.orders.map((o) => (
                                  <li key={o.id}><strong>{orderCode(o.order_no)}</strong>{o.driver ? ` · ${o.driver}` : ''} <strong>{vnd(o.toll_fee)}</strong></li>
                                ))}
                              </ul>
                            ) : <p className="muted">Xe không có đơn trong ngày này.</p>}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {data && !shown.length && <tr><td colSpan={9} className="muted">{onlyDiff ? 'Không có ngày nào bị lệch.' : 'Không có phí cầu đường nào trong kỳ này.'}</td></tr>}
            {!data && !err && <tr><td colSpan={9} className="muted">Đang tải...</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
