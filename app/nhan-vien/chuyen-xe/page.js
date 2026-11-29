'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, orderCode, displayLogin, fmtDateTime } from '../../../lib/supabase';
import DateInput from '../../../components/DateInput';
import Modal from '../../../components/staff/Modal';
import { rangeOf, shiftAnchor, todayIso, dmy, parse, iso } from '../../../lib/period';
import { callVietmap, plateKey, mergeStops, duration, num1 } from '../../../lib/vietmap';
import { computeDay, dayReady, deliveryPoints, pointCount, DEPOT } from '../../../lib/trips';

const PERIODS = [
  { id: 'day', label: 'Ngày' },
  { id: 'week', label: 'Tuần' },
  { id: 'month', label: 'Tháng' },
];
const ORDER_COLS = 'id, order_no, order_type, plate, driver, ship_date, status, pickup, delivery, customers(name), order_stops(id, stop_no, address, customers(name)), delivery_photos(stop_id, kind, lat, lng, taken_at, created_at)';
const AUTO_MAX = 12; // mỗi lần mở trang tự tính tối đa 12 ngày-xe (mỗi ngày-xe gọi Vietmap 2 lần)
const who = async () => displayLogin((await supabase.auth.getUser()).data?.user?.email);
const compact = (d) => d.replaceAll('-', '');
const nextDay = (d) => iso(new Date(parse(d).getTime() + 86400000));
const hmVN = (ts) => (ts ? new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts)) : '—');
const km = (n) => (n == null ? '—' : `${num1(n)} km`);
const mins = (s) => (s == null ? '—' : duration(s));

// Nút nhỏ trong ô bảng (sửa, tính lại, ghi chú)
const ICONS = {
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />,
  redo: <><path d="M20 12a8 8 0 11-2.3-5.6" /><path d="M20 4v5h-5" /></>,
  note: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></>,
};
function CellBtn({ icon, title, onClick, disabled, on }) {
  return (
    <button type="button" className={`cell-btn${on ? ' on' : ''}`} title={title} aria-label={title} onClick={onClick} disabled={disabled}>
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[icon]}</svg>
    </button>
  );
}
const addr = (x) => x.address || 'Không rõ địa chỉ';

// Trạng thái hiển thị của một đơn
function rowState(o, trip, ready) {
  if (!trip) {
    if (!ready) return { tone: 'muted', label: 'Đang chạy' };
    return { tone: 'warn', label: 'Chưa tính' };
  }
  if (!trip.points) return { tone: 'err', label: 'Thiếu vị trí giao' };
  if (!trip.pickups?.length) return { tone: 'err', label: 'Thiếu điểm lấy hàng' };
  if (trip.pickup_review) return { tone: 'warn', label: 'Cần kiểm tra' };
  if (trip.points < pointCount(o)) return { tone: 'warn', label: `Thiếu ${pointCount(o) - trip.points} điểm` };
  return { tone: 'ok', label: 'Đã tính' };
}

export default function Page() {
  const [period, setPeriod] = useState('week');
  const [anchor, setAnchor] = useState(todayIso());
  const range = useMemo(() => rangeOf(period, anchor), [period, anchor]);
  const [plate, setPlate] = useState('');
  const [cars, setCars] = useState(null);
  const [orders, setOrders] = useState(null);
  const [trips, setTrips] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(''); // chữ tiến độ khi đang tính
  const [open, setOpen] = useState(null);
  const [pick, setPick] = useState(null); // { g, o } đang chọn điểm lấy hàng
  const autoDone = useRef(new Set()); // ngày-xe đã tự tính trong lần mở trang này

  useEffect(() => {
    callVietmap('vehicles').then(setCars).catch((e) => setErr(e.message));
  }, []);

  const load = useCallback(async () => {
    setOrders(null);
    const [o, t] = await Promise.all([
      supabase.from('orders').select(ORDER_COLS).gte('ship_date', range.from).lte('ship_date', range.to).not('plate', 'is', null)
        .order('ship_date').order('trip_seq', { nullsFirst: false }).order('order_no'),
      supabase.from('order_trips').select('*').gte('ship_date', range.from).lte('ship_date', range.to),
    ]);
    if (o.error || t.error) {
      setErr('Chưa đủ dữ liệu chuyến xe. Hãy chạy supabase/chuyen-xe.sql trên Supabase (README mục 3za).');
      setOrders([]);
      return;
    }
    setOrders(o.data);
    setTrips(Object.fromEntries(t.data.map((x) => [x.order_id, x])));
  }, [range.from, range.to]);
  useEffect(() => {
    load();
  }, [load]);

  // Nhóm theo xe + ngày
  const groups = useMemo(() => {
    const g = {};
    (orders || []).forEach((o) => {
      const k = `${plateKey(o.plate)}|${o.ship_date}`;
      (g[k] = g[k] || { key: k, plate: o.plate, day: o.ship_date, orders: [] }).orders.push(o);
    });
    return Object.values(g);
  }, [orders]);

  // Ngày-xe cần tính: đã chạy xong mà có đơn chưa có số liệu, hoặc có thêm điểm trả có vị trí sau lần tính trước
  const today = todayIso();
  const stale = useMemo(() => groups.filter((g) => dayReady(g.day, g.orders, today)
    && g.orders.some((o) => !trips[o.id] || (trips[o.id].points || 0) < deliveryPoints(o).length)), [groups, trips, today]);

  // override: { [order_id]: điểm lấy hàng văn phòng chọn | null = để web tự tính }
  const computeGroups = useCallback(async (list, override = {}) => {
    if (!cars || !list.length) return;
    const name = await who();
    const byPlate = Object.fromEntries(cars.map((c) => [plateKey(c.plate), c]));
    let n = 0;
    const failed = [];
    for (const g of list) {
      n++;
      setBusy(`Đang lấy GPS Vietmap và tính chuyến ${n}/${list.length} (${g.plate} ngày ${dmy(g.day)})...`);
      const car = byPlate[plateKey(g.plate)];
      if (!car) {
        failed.push(`${g.plate}: xe không có trên Vietmap`);
        continue;
      }
      try {
        // Lấy từ 0 giờ đến 8 giờ sáng hôm sau để có cả chuyến chạy tối và lúc xe về bãi
        const span = { from: `${compact(g.day)}000000`, to: `${compact(nextDay(g.day))}080000` };
        const [history, stops] = await Promise.all([
          callVietmap('history', { id: car.id, ...span }),
          callVietmap('stops', { ids: [car.id], duration: 60, ...span }),
        ]);
        const pins = {};
        g.orders.forEach((o) => {
          const r = trips[o.id];
          if (r?.pickup_manual && r.pickups?.length) pins[o.id] = { points: r.pickups.map((x) => ({ kind: x.kind, at: Date.parse(x.from) })), by: r.pickup_set_by };
          if (o.id in override) pins[o.id] = override[o.id];
        });
        const rows = computeDay({ plate: g.plate, day: g.day, orders: g.orders, stops: mergeStops(stops), history, pins })
          .map((r) => ({ ...r, computed_at: new Date().toISOString(), computed_by_name: name }));
        const { error } = await supabase.from('order_trips').upsert(rows, { onConflict: 'order_id' });
        if (error) failed.push(`${g.plate} ${dmy(g.day)}: không lưu được (${error.message})`);
      } catch (e) {
        failed.push(`${g.plate} ${dmy(g.day)}: ${e.message}`);
      }
    }
    setBusy('');
    setErr(failed.length ? `Chưa tính được: ${failed.join('; ')}` : '');
    load();
  }, [cars, load, trips]);

  // Mở trang: tự tính các ngày-xe còn thiếu (mỗi ngày-xe chỉ thử một lần mỗi lần mở trang)
  useEffect(() => {
    if (!cars || !orders || busy) return;
    const todo = stale.filter((g) => !autoDone.current.has(g.key)).slice(0, AUTO_MAX);
    if (!todo.length) return;
    todo.forEach((g) => autoDone.current.add(g.key));
    computeGroups(todo);
  }, [cars, orders, stale, busy, computeGroups]);

  const shown = useMemo(() => groups.filter((g) => !plate || plateKey(g.plate) === plate), [groups, plate]);
  const plates = useMemo(() => [...new Map((orders || []).map((o) => [plateKey(o.plate), o.plate])).entries()], [orders]);

  // Tổng của kỳ
  const t = useMemo(() => {
    const s = { trips: 0, orders: 0, loaded: 0, empty: 0, wait: 0, waitN: 0, missing: 0 };
    shown.forEach((g) => g.orders.forEach((o) => {
      s.orders++;
      const r = trips[o.id];
      if (!r || !r.points || !r.pickups?.length) {
        if (r) s.missing++;
        return;
      }
      s.trips++;
      s.loaded += Number(r.loaded_km || 0);
      s.empty += Number(r.empty_km || 0) + Number(r.return_km || 0);
      if (r.pickup_wait_sec != null) {
        s.wait += r.pickup_wait_sec;
        s.waitN++;
      }
    }));
    s.emptyPct = s.loaded + s.empty ? (s.empty / (s.loaded + s.empty)) * 100 : 0;
    return s;
  }, [shown, trips]);

  return (
    <>
      <div className="staff-head">
        <h1 style={{ fontSize: '1.8rem', margin: 0 }}>Chuyến xe</h1>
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
        <button type="button" className="btn btn-outline sm" style={{ marginLeft: 'auto' }} disabled={!!busy || !cars || !stale.length}
          onClick={() => computeGroups(stale)}>
          {stale.length ? `Tính ${stale.length} ngày-xe còn thiếu` : 'Đã tính đủ'}
        </button>
      </div>

      <div className="kpis" style={{ marginBottom: 14, gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <div className="kpi"><span className="kpi-icon tone-navy"><span aria-hidden="true">#</span></span><span className="kpi-text"><span className="kpi-label">Chuyến đã có số liệu GPS</span><span className="kpi-value">{t.trips} / {t.orders}</span><span className="kpi-sub">{t.missing ? `${t.missing} đơn thiếu vị trí giao / điểm lấy hàng` : range.label}</span></span></div>
        <div className="kpi"><span className="kpi-icon tone-ok"><span aria-hidden="true">km</span></span><span className="kpi-text"><span className="kpi-label">Km có hàng</span><span className="kpi-value">{num1(t.loaded)}</span><span className="kpi-sub">Từ điểm lấy hàng đầu tiên đến điểm trả cuối</span></span></div>
        <div className="kpi"><span className={`kpi-icon ${t.emptyPct > 40 ? 'tone-err' : 'tone-warn'}`}><span aria-hidden="true">0</span></span><span className="kpi-text"><span className="kpi-label">Km chạy rỗng</span><span className="kpi-value">{num1(t.empty)}</span><span className="kpi-sub">{num1(t.emptyPct)}% tổng km (gồm về bãi)</span></span></div>
        <div className="kpi"><span className="kpi-icon tone-navy"><span aria-hidden="true">⏱</span></span><span className="kpi-text"><span className="kpi-label">Chờ ở kho lấy hàng (TB)</span><span className="kpi-value">{t.waitN ? duration(t.wait / t.waitN) : '—'}</span><span className="kpi-sub">{t.waitN} chuyến có lần dừng lấy hàng</span></span></div>
      </div>

      {busy && <p className="ok-msg" role="status">{busy}</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <p className="muted small fc-sub">
        Điểm trả lấy theo vị trí điện thoại lúc lái xe chụp biên bản giao nhận. Điểm lấy hàng là các lần xe dừng trên 15 phút sau khi xong chuyến trước (hoặc rời bãi) và trước điểm trả đầu, có thể 1 hoặc nhiều điểm. Chuyến đầu ngày không có lần dừng như vậy thì coi như hàng xếp từ đêm. Dừng vào giờ trưa hoặc hơn 2 điểm thì báo Cần kiểm tra: bấm nút sửa ở cột Lấy hàng để chọn lại (lựa chọn được giữ khi tính lại).
        Km rỗng: từ {DEPOT.name} hoặc điểm trả chuyến trước đến điểm lấy hàng, cộng quãng về bãi sau chuyến cuối ngày. Ngày đã qua (hoặc mọi đơn đã Hoàn thành) mới được tính.
      </p>

      <div className="table-wrap">
        <table className="staff-table fc-table trip-table">
          <thead>
            <tr>
              <th>Ngày · Xe</th>
              <th>Đơn</th>
              <th>Lấy hàng</th>
              <th>Trả hàng</th>
              <th>Giờ chạy</th>
              <th className="num">Km có hàng</th>
              <th className="num">Km rỗng</th>
              <th className="num" title="Tổng thời gian dừng ở các điểm lấy hàng">Chờ kho</th>
              <th className="num" title="Tổng thời gian dừng ở các điểm trả">Chờ trả</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((g) => g.orders.map((o, i) => {
              const r = trips[o.id];
              const ready = dayReady(g.day, g.orders, today);
              const s = rowState(o, r, ready);
              const isOpen = open === o.id;
              const picks = r?.pickups || [];
              // Điểm trả: đơn nhiều điểm lấy theo order_stops, giờ đến lấy từ drops (khoá = stop_id)
              const drops = Object.fromEntries((r?.drops || []).map((d) => [d.key, d]));
              const dropList = o.order_type === 'multi'
                ? (o.order_stops || []).slice().sort((a, b) => a.stop_no - b.stop_no).map((x) => ({ id: x.id, name: x.customers?.name || x.address, address: x.address, d: drops[x.id] }))
                : [{ id: '', name: o.customers?.name || o.delivery || '—', address: o.delivery, d: drops[''] }];
              return [
                <tr key={o.id} className={s.tone === 'err' ? 'fc-err' : s.tone === 'warn' ? 'fc-warn' : ''}>
                  <td>
                    {i === 0 && (
                      <div className="cell-head">
                        <span><strong>{dmy(g.day)}</strong><span className="muted small">{g.plate}</span></span>
                        {ready && <CellBtn icon="redo" title={`Lấy lại GPS và tính lại các chuyến của xe ${g.plate} ngày ${dmy(g.day)}`} disabled={!!busy || !cars} onClick={() => computeGroups([g])} />}
                      </div>
                    )}
                  </td>
                  <td><strong>{orderCode(o.order_no)}</strong><span className="muted small">{o.driver || ''}</span></td>
                  <td className="trip-place">
                    <div className="cell-head">
                      <span title={o.pickup || ''}>{o.pickup || '—'}</span>
                      {ready && r?.points > 0 && <CellBtn icon="edit" title="Sửa điểm lấy hàng (chọn lại lần dừng nếu web nhận nhầm)" disabled={!!busy || !cars} onClick={() => setPick({ g, o })} />}
                    </div>
                    {r?.points > 0 && !picks.length && <span className="muted small">Chưa xác định được điểm lấy hàng</span>}
                    {picks.map((x, k) => (
                      <span key={x.from} className="muted small" title={addr(x)}>
                        {picks.length > 1 ? `${k + 1}. ` : ''}
                        {x.kind === 'overnight' ? `Xếp hàng từ đêm · Rời chỗ đỗ ${hmVN(x.to)}` : `Dừng ${hmVN(x.from)}–${hmVN(x.to)} · ${addr(x)}`}
                      </span>
                    ))}
                    {r?.pickup_manual && <span className="muted small">Văn phòng chọn{r.pickup_set_by ? ` (${r.pickup_set_by})` : ''}</span>}
                  </td>
                  <td className="trip-place">
                    {dropList.map((x, k) => (
                      <span key={x.id || k} title={x.address || ''}>
                        {dropList.length > 1 ? `${k + 1}. ` : ''}{x.name}
                        {x.d && <span className="muted small">Đến {hmVN(x.d.arrive)}{x.d.sec != null ? ` · Dừng ${duration(x.d.sec)}` : ''}</span>}
                      </span>
                    ))}
                  </td>
                  <td>{r?.end_at ? <>{hmVN(r.start_at)} → {hmVN(r.end_at)}</> : '—'}{r?.start_at && r?.end_at && <span className="muted small">{duration((Date.parse(r.end_at) - Date.parse(r.start_at)) / 1000)}</span>}</td>
                  <td className="num">{km(r?.loaded_km)}</td>
                  <td className="num">{km(r?.empty_km)}{r?.return_km != null && <span className="muted small">Về bãi {km(r.return_km)}</span>}</td>
                  <td className="num">{mins(r?.pickup_wait_sec)}</td>
                  <td className="num">{mins(r?.delivery_wait_sec)}</td>
                  <td>
                    <div className="cell-head">
                      <span className={`pill pill-${s.tone}`}>{s.label}</span>
                      {r?.note && <CellBtn icon="note" on={isOpen} title={isOpen ? 'Ẩn ghi chú' : 'Xem ghi chú'} onClick={() => setOpen(isOpen ? null : o.id)} />}
                    </div>
                  </td>
                </tr>,
                isOpen && (
                  <tr key={`${o.id}-n`} className="trip-note">
                    <td colSpan={10} className="muted small">{r.note} {r.computed_at && `(Tính lúc ${fmtDateTime(r.computed_at)}${r.computed_by_name ? ` bởi ${r.computed_by_name}` : ''})`}</td>
                  </tr>
                ),
              ];
            }))}
            {orders && !shown.length && <tr><td colSpan={10} className="muted">Không có đơn nào đã gán xe trong kỳ này.</td></tr>}
            {!orders && <tr><td colSpan={10} className="muted">Đang tải...</td></tr>}
          </tbody>
        </table>
      </div>
      {pick && (
        <PickupModal order={pick.o} trip={trips[pick.o.id]} onClose={() => setPick(null)}
          onSave={async (points) => {
            const name = await who();
            setPick(null);
            computeGroups([pick.g], { [pick.o.id]: points && { points, by: name } });
          }} />
      )}
    </>
  );
}

// Hộp chọn điểm lấy hàng: chọn 1 hoặc nhiều lần dừng (từ 5 phút) giữa lúc xong chuyến trước và lúc đến điểm trả đầu
function PickupModal({ order, trip, onClose, onSave }) {
  const opts = trip?.pickup_options || [];
  const keyOf = (x) => `${x.kind}|${x.from}`;
  const cur = new Set((trip?.pickups || []).map(keyOf));
  const [sel, setSel] = useState(() => new Set(cur));
  const toggle = (k) => setSel((s) => {
    const n = new Set(s);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  });
  return (
    <Modal title={`Điểm lấy hàng · ${orderCode(order.order_no)}`} onClose={onClose} width={640}>
      <p className="muted small" style={{ marginTop: 0 }}>
        Địa chỉ lấy hàng trên đơn: <strong>{order.pickup || '—'}</strong>. Tích các lần xe dừng để lấy hàng (1 hoặc nhiều điểm). Lựa chọn được giữ lại khi bấm tính lại.
      </p>
      <div className="pick-list" aria-label="Các lần xe dừng">
        {opts.map((x) => (
          <label key={keyOf(x)} className={`pick-opt${sel.has(keyOf(x)) ? ' on' : ''}`}>
            <input type="checkbox" checked={sel.has(keyOf(x))} onChange={() => toggle(keyOf(x))} />
            {x.kind === 'overnight' ? (
              <span><strong>Xếp hàng từ đêm</strong> · Rời chỗ đỗ {hmVN(x.to)}<span className="muted small">{addr(x)}{x.depot ? ' · Bãi xe' : ''}</span></span>
            ) : (
              <span>
                <strong>{hmVN(x.from)}–{hmVN(x.to)}</strong> · Dừng {duration(x.sec)}
                {x.depot && <span className="trip-tag">Bãi xe</span>}
                {x.lunch && <span className="trip-tag">Giờ trưa</span>}
                <span className="muted small">{addr(x)}</span>
              </span>
            )}
            {cur.has(keyOf(x)) && <span className="pill pill-muted">Đang dùng</span>}
          </label>
        ))}
        {!opts.length && <p className="muted small">Không có lần dừng nào từ 5 phút trong khoảng này. Bấm nút tính lại ở cột Ngày để lấy lại GPS.</p>}
      </div>
      <div className="modal-actions" style={{ marginTop: 14 }}>
        {trip?.pickup_manual && <button type="button" className="btn btn-outline" style={{ marginRight: 'auto' }} onClick={() => onSave(null)}>Để web tự tính</button>}
        <button type="button" className="btn btn-outline" onClick={onClose}>Huỷ</button>
        <button type="button" className="btn btn-primary" disabled={!sel.size} onClick={() => {
          onSave(opts.filter((y) => sel.has(keyOf(y))).map((y) => ({ kind: y.kind, at: Date.parse(y.from) })));
        }}>Lưu và tính lại</button>
      </div>
    </Modal>
  );
}
