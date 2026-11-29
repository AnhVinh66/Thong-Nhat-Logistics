'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, orderCode, stopCode, vnd } from '../../lib/supabase';
import Icon from '../Icon';
import DeliveryDocs, { uploadDocs } from './DeliveryDocs';
import InstallApp from './InstallApp';
import DriverBonus from './DriverBonus';
import ChangePassword from './ChangePassword';

const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const dmy = (iso) => (iso ? iso.split('-').reverse().join('/') : 'Chưa có ngày');
// Buổi chạy trong Kế hoạch chạy xe
const PERIOD = { am: 'Sáng', pm: 'Chiều', eve: 'Tối' };
const periodRank = (o) => ({ am: 0, pm: 1, eve: 2 })[o.trip_period] ?? 3;
const mapsUrl = (addr) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr || '')}`;

// Các điểm giao của một đơn (đơn 1 điểm cũng quy về một điểm)
function pointsOf(o) {
  if (o.order_type === 'multi') {
    return [...(o.order_stops || [])]
      .sort((a, b) => a.position - b.position)
      .map((s, i) => ({
        key: `${o.id}|${s.id}`, stopId: s.id, no: i + 1, code: stopCode(o.order_no, s.stop_no),
        name: s.customers?.name, phone: s.customers?.phone, address: s.address, cargo: s.cargo, weight: s.weight, fee: s.fee,
      }));
  }
  return [{
    key: `${o.id}|`, stopId: null, no: 1, code: orderCode(o.order_no),
    name: o.customers?.name, phone: o.customers?.phone, address: o.delivery, cargo: o.cargo, weight: o.weight,
  }];
}

// Theo dõi vị trí điện thoại. Chứng từ chỉ được chụp khi đã có vị trí (lưu kèm ảnh để biết xe giao ở đâu, lúc nào).
const GPS_MAX_AGE = 2 * 60000;
function useGps() {
  const [state, setState] = useState({ pos: null, err: '' });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setState({ pos: null, err: 'Điện thoại / trình duyệt này không hỗ trợ định vị.' });
      return undefined;
    }
    const ok = (p) => setState({ pos: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: Date.now() }, err: '' });
    const fail = (e) => setState((s) => ({
        pos: s.pos,
        err: e.code === 1
          ? 'Bạn chưa cho phép dùng vị trí. Vào cài đặt trình duyệt → Quyền vị trí → Cho phép, rồi bấm "Thử lại".'
          : 'Chưa lấy được vị trí. Bật GPS (Vị trí) trên điện thoại rồi bấm "Thử lại".',
    }));
    const opt = { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 };
    const id = navigator.geolocation.watchPosition(ok, fail, opt);
    // Xe đứng yên thì watchPosition ít báo lại: hỏi thêm mỗi phút để vị trí luôn mới
    const t = setInterval(() => navigator.geolocation.getCurrentPosition(ok, fail, opt), 60000);
    return () => {
      navigator.geolocation.clearWatch(id);
      clearInterval(t);
    };
  }, [tick]);
  const fresh = state.pos && Date.now() - state.pos.at < GPS_MAX_AGE ? state.pos : null;
  return { pos: fresh, err: fresh ? '' : state.err, waiting: !fresh && !state.err, retry: () => setTick((t) => t + 1) };
}

function ShotButton({ label, count, busy, noGps, onFiles }) {
  return (
    <label className={`drv-shot ${count ? 'has' : ''} ${busy ? 'busy' : ''} ${noGps ? 'nogps' : ''}`} aria-disabled={noGps || undefined}>
      <input type="file" accept="image/*" capture="environment" hidden disabled={busy || noGps}
        onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
      <Icon name="camera" size={26} />
      <span className="drv-shot-text">
        <strong>{busy ? 'Đang tải...' : label}</strong>
        <small>{noGps ? 'Cần bật vị trí' : count ? `Đã có ${count} ảnh` : 'Chưa có ảnh'}</small>
      </span>
    </label>
  );
}

export default function DriverApp({ driverName, email, onLogout }) {
  const [orders, setOrders] = useState([]);
  const [counts, setCounts] = useState({}); // "orderId|stopId" -> { bien_ban, bill }
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('now'); // now | old | bonus
  const [busyKey, setBusyKey] = useState('');
  const [toast, setToast] = useState(null);
  const [docsFor, setDocsFor] = useState(null);
  const [pwOpen, setPwOpen] = useState(false);
  const gps = useGps();

  const loadCounts = useCallback(async () => {
    const { data, error } = await supabase.from('delivery_photos').select('order_id, stop_id, kind');
    if (error) return;
    const m = {};
    data.forEach((p) => {
      const k = `${p.order_id}|${p.stop_id || ''}`;
      m[k] = m[k] || { bien_ban: 0, bill: 0 };
      m[k][p.kind] = (m[k][p.kind] || 0) + 1;
    });
    setCounts(m);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('orders')
      .select('id, order_no, order_type, pickup, delivery, cargo, weight, plate, truck, ship_date, fee, status, trip_period, trip_seq, customers(name, phone), order_stops(id, position, stop_no, address, cargo, weight, fee, status, customers(name, phone))')
      .order('ship_date', { ascending: true, nullsFirst: false });
    if (error) setErr('Không tải được danh sách chuyến. Bấm "Tải lại danh sách" bên dưới hoặc báo văn phòng.');
    else {
      setErr('');
      setOrders(data);
    }
    await loadCounts();
    setLoading(false);
  }, [loadCounts]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const list = useMemo(() => {
    const today = todayISO();
    const byPlan = (a, b) => (a.ship_date || '9999').localeCompare(b.ship_date || '9999') || periodRank(a) - periodRank(b) || (a.trip_seq ?? 1e9) - (b.trip_seq ?? 1e9) || a.order_no - b.order_no;
    const now = orders.filter((o) => !o.ship_date || o.ship_date >= today).sort(byPlan);
    const old = orders.filter((o) => o.ship_date && o.ship_date < today).reverse();
    return { now, old };
  }, [orders]);

  async function onFiles(order, point, kind, files) {
    if (!files?.length) return;
    if (!gps.pos) {
      setToast({ ok: false, text: 'Chưa lấy được vị trí. Bật vị trí (GPS) rồi chụp lại.' });
      return;
    }
    const key = `${point.key}|${kind}`;
    setBusyKey(key);
    const { ok, total } = await uploadDocs(order.id, point.stopId, kind, files, gps.pos);
    setBusyKey('');
    setToast(
      ok === total
        ? { ok: true, text: `Đã lưu ${ok} ảnh ${kind === 'bill' ? 'bill' : 'biên bản'} – ${point.name || 'điểm giao'}` }
        : { ok: false, text: 'Tải ảnh không thành công. Kiểm tra mạng rồi chụp lại.' }
    );
    loadCounts();
  }

  const shown = tab === 'now' ? list.now : list.old;

  return (
    <div className="drv">
      <header className="drv-top">
        <div>
          <p className="drv-hello">Xin chào,</p>
          <p className="drv-name">{driverName}</p>
        </div>
        <button className="drv-logout" onClick={onLogout} aria-label={`Đăng xuất tài khoản ${email}`}>Đăng xuất</button>
      </header>

      <div className="drv-tabs" role="tablist" aria-label="Danh sách chuyến">
        <button role="tab" aria-selected={tab === 'now'} className={tab === 'now' ? 'on' : ''} onClick={() => setTab('now')}>
          Chuyến cần chạy ({list.now.length})
        </button>
        <button role="tab" aria-selected={tab === 'old'} className={tab === 'old' ? 'on' : ''} onClick={() => setTab('old')}>
          Đã qua ({list.old.length})
        </button>
        <button role="tab" aria-selected={tab === 'bonus'} className={tab === 'bonus' ? 'on' : ''} onClick={() => setTab('bonus')}>
          Thưởng
        </button>
      </div>

      <main className="drv-main">
        {err && <p className="err" role="alert">{err}</p>}
        {tab === 'now' && !gps.pos && (
          <div className={`drv-gps ${gps.err ? 'bad' : ''}`} role="status">
            <Icon name="pin" size={20} />
            <span>{gps.err || 'Đang lấy vị trí điện thoại... Cần có vị trí mới chụp được chứng từ.'}</span>
            {gps.err && <button type="button" onClick={gps.retry}>Thử lại</button>}
          </div>
        )}
        {loading && !orders.length && <p className="drv-empty">Đang tải chuyến...</p>}
        {tab === 'bonus' && !loading && <DriverBonus orders={orders} />}
        {tab !== 'bonus' && !loading && !shown.length && (
          <p className="drv-empty">{tab === 'now' ? 'Hiện chưa có chuyến nào được giao cho bạn.' : 'Chưa có chuyến cũ.'}</p>
        )}

        {tab !== 'bonus' && shown.map((o) => {
          const points = pointsOf(o);
          return (
            <article className="drv-order" key={o.id}>
              <div className="drv-order-head">
                <strong>{orderCode(o.order_no)}</strong>
                <span>{dmy(o.ship_date)}</span>
              </div>
              <div className="drv-badges">
                <span className={`drv-period p-${o.trip_period || 'none'}`}>
                  {o.trip_period ? `Chạy ${PERIOD[o.trip_period].toLowerCase()}` : 'Chưa xếp buổi'}
                  {o.trip_seq ? ` · Chuyến ${o.trip_seq}` : ''}
                </span>
                <span className="drv-fee">Cước: <strong>{vnd(o.fee)}</strong></span>
              </div>
              <p className="drv-meta">
                <Icon name="truck" size={18} /> {o.plate || 'Chưa gán xe'}
              </p>
              <p className="drv-meta">
                <Icon name="box" size={18} /> <span><span className="muted">Lấy hàng:</span> {o.pickup}</span>
              </p>

              {points.map((p) => {
                const c = counts[p.key] || { bien_ban: 0, bill: 0 };
                const done = c.bien_ban > 0; // có biên bản giao nhận = điểm này đã giao xong
                return (
                  <section className={`drv-point ${done ? 'done' : ''}`} key={p.key}>
                    <div className="drv-point-head">
                      <span className="drv-no">{points.length > 1 ? p.code : 'Điểm giao'}</span>
                      {done && <span className="drv-done"><Icon name="check" size={16} /> Đã giao</span>}
                    </div>
                    <p className="drv-cus">{p.name}</p>
                    {p.address && (
                      <a className="drv-link" href={mapsUrl(p.address)} target="_blank" rel="noopener noreferrer">
                        <Icon name="pin" size={18} /> {p.address}
                      </a>
                    )}
                    {p.phone && (
                      <a className="drv-link" href={`tel:${p.phone}`}>
                        <Icon name="phone" size={18} /> {p.phone}
                      </a>
                    )}
                    {(p.cargo || p.weight) && <p className="drv-cargo">{[p.cargo, p.weight].filter(Boolean).join(' · ')}</p>}
                    {points.length > 1 && p.fee != null && <p className="drv-cargo">Cước điểm này: <strong>{vnd(p.fee)}</strong></p>}

                    <div className="drv-shots">
                      <ShotButton label="Chụp biên bản" count={c.bien_ban} busy={busyKey === `${p.key}|bien_ban`} noGps={!gps.pos}
                        onFiles={(f) => onFiles(o, p, 'bien_ban', f)} />
                      <ShotButton label="Chụp bill" count={c.bill} busy={busyKey === `${p.key}|bill`} noGps={!gps.pos}
                        onFiles={(f) => onFiles(o, p, 'bill', f)} />
                    </div>
                    {(c.bien_ban > 0 || c.bill > 0) && (
                      <button className="drv-view" onClick={() => setDocsFor({
                        orderId: o.id, stopId: p.stopId, title: `${p.code} · ${p.name || 'Điểm giao'}`,
                      })}>
                        <Icon name="image" size={18} /> Xem ảnh đã chụp
                      </button>
                    )}
                  </section>
                );
              })}
            </article>
          );
        })}

        {!loading && <button className="drv-reload" onClick={load}>Tải lại danh sách</button>}
        <button className="drv-reload drv-pw" onClick={() => setPwOpen(true)}>Đổi mật khẩu</button>
        <InstallApp compact />
      </main>

      {toast && <div className={`drv-toast ${toast.ok ? '' : 'bad'}`} role="status">{toast.text}</div>}

      {pwOpen && <ChangePassword email={email} onClose={() => setPwOpen(false)} />}

      {docsFor && (
        <DeliveryDocs
          orderId={docsFor.orderId}
          stopId={docsFor.stopId}
          title={docsFor.title}
          onClose={() => setDocsFor(null)}
          onChanged={loadCounts}
          requireGps
          gps={gps.pos}
        />
      )}
    </div>
  );
}
