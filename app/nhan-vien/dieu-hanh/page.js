'use client';

import Link from 'next/link';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { supabase, vnd, fmtDate } from '../../../lib/supabase';
import { computeDashboard } from '../../../lib/dashboard';
import { todayVN, monthStart, addMonth, monthLabel, monthShort, lastDay, fetchAll, signedVnd, pctOf, missingSql, SQL_HINT } from '../../../lib/mgmt';

// Bảng điều hành giám đốc (chỉ Admin). Phép tính: lib/dashboard.js (computeDashboard).

const delta = (a, b) => (b ? (a - b) / Math.abs(b) : null);
const pctText = (d) => (d == null ? '—' : `${d >= 0 ? '▲' : '▼'} ${Math.abs(d * 100).toFixed(1).replace('.', ',')}%`);
const num1 = (x) => (x == null ? '—' : x.toFixed(1).replace('.', ','));
const km0 = (x) => Math.round(x).toLocaleString('vi-VN');

function Delta({ value, good = 'up' }) {
  if (value == null) return <span className="muted">—</span>;
  const ok = good === 'up' ? value >= 0 : value <= 0;
  return <span className={ok ? 'amt-in' : 'amt-out'}>{pctText(value)}</span>;
}

export default function Page() {
  const [month, setMonth] = useState(monthStart(todayVN()));
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let dead = false;
    setD(null);
    const from = addMonth(month, -12);
    const to = lastDay(month);
    (async () => {
      const [vm, oh, pl, banks, aging, pay, ord, trips, cus, veh] = await Promise.all([
        supabase.rpc('mgmt_vehicle_month', { p_from: from, p_to: to }),
        supabase.rpc('mgmt_overhead_month', { p_from: from, p_to: to }),
        supabase.from('plan_targets').select('kind, key, amount').eq('month', month),
        supabase.rpc('mgmt_bank_balances'),
        supabase.rpc('receivable_aging'),
        fetchAll(() => supabase.from('expenses').select('amount, status').in('status', ['pending', 'approved'])),
        fetchAll(() => supabase.from('orders').select('id, order_no, customer_id, fee, plate, pickup, delivery, order_type, order_stops(customer_id, fee, address, position)').gte('ship_date', month).lte('ship_date', to)),
        fetchAll(() => supabase.from('order_trips').select('order_id, loaded_km, empty_km, return_km').gte('ship_date', month).lte('ship_date', to)),
        fetchAll(() => supabase.from('customers').select('id, customer_no, name')),
        supabase.from('vehicles').select('id, plate, fuel_norm'),
      ]);
      if (dead) return;
      if (vm.error) { setErr(missingSql(vm.error) ? SQL_HINT : vm.error.message || 'Không tải được số liệu.'); setD({ empty: true }); return; }
      setErr('');
      setD({
        vm: vm.data || [], oh: oh.data || [], plan: pl.data || [], banks: banks.data || [], aging: aging.data || [],
        pay: pay.data || [], orders: ord.data || [], trips: trips.error ? [] : trips.data,
        cus: new Map((cus.data || []).map((c) => [c.id, c])), veh: veh.data || [],
      });
    })();
    return () => { dead = true; };
  }, [month]);

  const today = todayVN();
  const isCur = month === monthStart(today);
  const daysInMonth = +lastDay(month).slice(8, 10);
  const daysPassed = isCur ? +today.slice(8, 10) : daysInMonth;

  const calc = useMemo(() => (!d || d.empty ? null : computeDashboard(d, month, daysPassed)), [d, month, daysPassed]);

  return (
    <>
      <div className="staff-head">
        <h1 className="page-title">Bảng điều hành</h1>
        <Link href="/nhan-vien/canh-bao/" className="btn btn-outline">Trung tâm cảnh báo →</Link>
      </div>
      <div className="period-bar">
        <div className="period-nav">
          <button type="button" className="btn btn-outline sm" onClick={() => setMonth((m) => addMonth(m, -1))} aria-label="Tháng trước">‹</button>
          <button type="button" className="btn btn-outline sm" onClick={() => setMonth((m) => addMonth(m, 1))} aria-label="Tháng sau">›</button>
          <button type="button" className="btn btn-outline sm" onClick={() => setMonth(monthStart(today))}>Tháng này</button>
        </div>
        <strong className="period-label">{monthLabel(month)}</strong>
        <span className="muted small">{isCur ? `Tháng đang chạy: số liệu đến hôm nay (${daysPassed}/${daysInMonth} ngày)` : ''} · Chỉ tính phiếu chi đã duyệt / đã thanh toán</span>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      {!calc ? (!err && <p className="muted">Đang tổng hợp số liệu…</p>) : <Dashboard c={calc} month={month} isCur={isCur} daysPassed={daysPassed} daysInMonth={daysInMonth} />}
    </>
  );
}

function Dashboard({ c, month, isCur, daysPassed, daysInMonth }) {
  const { cur, prev, ly } = c;
  const margin = cur.revenue > 0 ? cur.profit / cur.revenue : null;
  const forecast = isCur && daysPassed ? Math.round((cur.revenue / daysPassed) * daysInMonth) : cur.revenue;
  return (
    <>
      {/* ---------- Lãi lỗ toàn công ty ---------- */}
      <div className="kpis exec-kpis">
        <div className="kpi">
          <span className="kpi-icon tone-ok"><span aria-hidden="true">₫</span></span>
          <span className="kpi-text">
            <span className="kpi-label">Doanh thu</span>
            <span className="kpi-value">{vnd(cur.revenue)}</span>
            <span className="kpi-sub">So tháng trước <Delta value={delta(cur.revenue, prev.revenue)} /> · cùng kỳ <Delta value={delta(cur.revenue, ly.revenue)} /></span>
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-icon tone-warn"><span aria-hidden="true">−</span></span>
          <span className="kpi-text">
            <span className="kpi-label">Tổng chi phí</span>
            <span className="kpi-value">{vnd(cur.cost)}</span>
            <span className="kpi-sub">Theo xe {vnd(cur.direct)} · chung {vnd(cur.overhead)} · <Delta value={delta(cur.cost, prev.cost)} good="down" /></span>
          </span>
        </div>
        <div className="kpi">
          <span className={`kpi-icon ${cur.profit < 0 ? 'tone-err' : 'tone-ok'}`}><span aria-hidden="true">=</span></span>
          <span className="kpi-text">
            <span className="kpi-label">{cur.profit < 0 ? 'Lỗ' : 'Lợi nhuận'}</span>
            <span className={`kpi-value ${cur.profit < 0 ? 'amt-out' : 'amt-in'}`}>{signedVnd(cur.profit, vnd)}</span>
            <span className="kpi-sub">Biên lợi nhuận {margin == null ? '—' : `${(margin * 100).toFixed(1).replace('.', ',')}%`} · tháng trước {signedVnd(prev.profit, vnd)}</span>
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-icon tone-navy"><span aria-hidden="true">◎</span></span>
          <span className="kpi-text">
            <span className="kpi-label">So kế hoạch doanh thu</span>
            <span className="kpi-value">{c.planRev ? pctOf(cur.revenue, c.planRev) : '—'}</span>
            <span className="kpi-sub">{c.planRev ? <>Kế hoạch {vnd(c.planRev)}{isCur && <> · dự báo {vnd(forecast)}</>}</> : <Link href="/nhan-vien/ngan-sach/" className="link-btn">Đặt kế hoạch tháng</Link>}</span>
          </span>
        </div>
      </div>

      <div className="exec-grid">
        <section className="exec-card exec-wide">
          <div className="exec-card-head">
            <h2>Doanh thu và chi phí 12 tháng</h2>
            <span className="viz-legend"><span className="viz-key viz-rev" />Doanh thu <span className="viz-key viz-cost" />Chi phí</span>
          </div>
          <TrendChart rows={c.trend} />
          <details className="exec-details">
            <summary>Xem bảng số liệu</summary>
            <div className="table-wrap">
              <table className="staff-table">
                <thead><tr><th>Tháng</th><th className="num">Số đơn</th><th className="num">Doanh thu</th><th className="num">Chi phí theo xe</th><th className="num">Chi phí chung</th><th className="num">Lợi nhuận</th><th className="num">Biên</th></tr></thead>
                <tbody>
                  {[...c.trend].reverse().map((r) => (
                    <tr key={r.m}>
                      <td>{monthLabel(r.m)}</td><td className="num">{r.orders}</td><td className="num">{vnd(r.revenue)}</td><td className="num">{vnd(r.direct)}</td>
                      <td className="num">{vnd(r.overhead)}</td><td className="num"><strong className={r.profit < 0 ? 'amt-out' : ''}>{signedVnd(r.profit, vnd)}</strong></td>
                      <td className="num">{pctOf(r.profit, r.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>

        <section className="exec-card">
          <div className="exec-card-head"><h2>Dòng tiền</h2><Link href="/nhan-vien/ngan-hang/" className="link-btn">Ngân hàng →</Link></div>
          <dl className="exec-dl">
            <dt>Số dư ngân hàng (theo sao kê)</dt><dd><strong>{vnd(c.cash.bank)}</strong></dd>
            <dt>Sắp thu — công nợ khách</dt><dd className="amt-in">{vnd(c.aging.debt)}</dd>
            <dt>Sắp chi — phiếu đã duyệt chưa trả</dt><dd className="amt-out">{vnd(c.cash.approved)}</dd>
            <dt>Phiếu chi đang chờ duyệt</dt><dd>{vnd(c.cash.pending)}</dd>
            <dt className="exec-dl-total">Số dư sau khi thu, chi hết</dt><dd className="exec-dl-total"><strong>{signedVnd(c.cash.bank + c.aging.debt - c.cash.approved - c.cash.pending, vnd)}</strong></dd>
          </dl>
        </section>

        <section className="exec-card">
          <div className="exec-card-head"><h2>Công nợ theo tuổi nợ</h2><Link href="/nhan-vien/khach-hang/?xem=tuoi-no" className="link-btn">Chi tiết →</Link></div>
          <div className="aging-bars">
            {[['Dưới 30 ngày', c.aging.a, 'ok'], ['30–60 ngày', c.aging.b, 'warn'], ['Trên 60 ngày', c.aging.c, 'err']].map(([label, v, tone]) => (
              <div key={label} className="aging-row">
                <span>{label}</span>
                <span className={`plan-bar plan-bar-${tone}`}><span style={{ width: `${c.aging.debt ? (v / c.aging.debt) * 100 : 0}%` }} /></span>
                <strong>{vnd(v)}</strong>
              </div>
            ))}
          </div>
          <p className="muted small m-t8">
            Tổng {vnd(c.aging.debt)}. {c.overLimit.length ? <span className="amt-out">{c.overLimit.length} khách vượt hạn mức nợ.</span> : 'Không khách nào vượt hạn mức.'}
          </p>
        </section>

        <section className="exec-card">
          <div className="exec-card-head"><h2>Đội xe</h2><Link href="/nhan-vien/chuyen-xe/" className="link-btn">Chuyến xe →</Link></div>
          <dl className="exec-dl">
            <dt>Xe có chạy / tổng số xe</dt><dd><strong>{c.fleet.used}/{c.fleet.count}</strong></dd>
            <dt>Tỷ lệ ngày xe chạy</dt><dd>{c.fleet.util == null ? '—' : `${Math.round(c.fleet.util * 100)}%`}</dd>
            <dt>Tổng km (theo chuyến)</dt><dd>{c.fleet.km ? `${km0(c.fleet.km)} km` : '—'}</dd>
            <dt>Tỷ lệ km rỗng</dt><dd className={c.fleet.empty > 0.35 ? 'amt-out' : ''}>{c.fleet.empty == null ? '—' : `${Math.round(c.fleet.empty * 100)}%`}</dd>
            <dt>Doanh thu / km</dt><dd>{c.fleet.revKm == null ? '—' : vnd(Math.round(c.fleet.revKm))}</dd>
            <dt>Chi phí / km</dt><dd>{c.fleet.costKm == null ? '—' : vnd(Math.round(c.fleet.costKm))}</dd>
          </dl>
          {!c.fleet.km && <p className="muted small m0">Chưa có km chuyến: bấm "Tính từ GPS" ở trang Chuyến xe để có số km.</p>}
        </section>

        <section className="exec-card">
          <div className="exec-card-head"><h2>Chi phí chung tháng này</h2><Link href="/nhan-vien/ngan-sach/" className="link-btn">Ngân sách →</Link></div>
          <dl className="exec-dl">
            {Object.entries(c.ohByType).sort((a, b) => b[1] - a[1]).map(([t, v]) => (<Fragment key={t}><dt>{OH_LABEL[t] || t}</dt><dd>{vnd(v)}</dd></Fragment>))}
            {!Object.keys(c.ohByType).length && <><dt>Chưa có phiếu chi chung</dt><dd>—</dd></>}
            <dt className="exec-dl-total">Tổng</dt><dd className="exec-dl-total"><strong>{vnd(cur.overhead)}</strong></dd>
          </dl>
          {c.planCost > 0 && <p className="muted small m0">Ngân sách tổng chi phí {vnd(c.planCost)} · đã dùng {pctOf(cur.cost - sumDep(c.vehicles), c.planCost)} (không tính khấu hao, lãi vay)</p>}
        </section>
      </div>

      {/* ---------- Lãi lỗ và hoà vốn từng xe ---------- */}
      <section className="exec-card exec-block">
        <div className="exec-card-head">
          <h2>Lãi lỗ và điểm hoà vốn từng xe</h2>
          <span className="muted small">Chi phí chung chia theo {c.byKm ? 'km chạy' : 'doanh thu (chưa có km chuyến)'}</span>
        </div>
        <div className="table-wrap">
          <table className="staff-table exec-table">
            <thead>
              <tr>
                <th>Xe</th><th className="num">Đơn / ngày chạy</th><th className="num">Doanh thu</th><th className="num">Biến phí</th><th className="num">Định phí</th>
                <th className="num">Lãi / lỗ</th><th className="num">Doanh thu hoà vốn</th><th className="num">Km · rỗng · thu/km</th><th className="num">Dầu (lít/100 km)</th>
              </tr>
            </thead>
            <tbody>
              {c.vehicles.map((v) => {
                const l100 = v.km > 0 && v.litres ? (v.litres / v.km) * 100 : null;
                const be = v.breakEven;
                return (
                  <tr key={v.id}>
                    <td className="nowrap"><strong>{v.plate}</strong></td>
                    <td className="num">{v.orders} · {v.days} ngày</td>
                    <td className="num">{vnd(v.rev)}</td>
                    <td className="num" title="Dầu, cầu đường, bảo dưỡng, khác">{vnd(v.variable)}</td>
                    <td className="num" title={`Khấu hao, lãi vay + chi phí chung được chia ${vnd(v.alloc)}`}>{vnd(v.fixed)}</td>
                    <td className="num"><strong className={v.profit < 0 ? 'amt-out' : 'amt-in'}>{signedVnd(v.profit, vnd)}</strong></td>
                    <td className="num">{be == null ? <span className="amt-out small">Chưa bù được biến phí</span> : <>{vnd(be)}<div className={`small ${v.rev >= be ? 'amt-in' : 'amt-out'}`}>{v.rev >= be ? 'Đã qua hoà vốn' : `Còn thiếu ${vnd(be - v.rev)}`}</div></>}</td>
                    <td className="num">{v.km ? <>{km0(v.km)} km<div className="muted small">rỗng {Math.round(((v.km - v.loaded) / v.km) * 100)}% · {vnd(Math.round(v.rev / v.km))}/km</div></> : '—'}</td>
                    <td className="num">{l100 == null ? '—' : <span className={v.norm && l100 > v.norm * 1.05 ? 'amt-out' : ''}>{num1(l100)}{v.norm ? <span className="muted small"> / {num1(v.norm)}</span> : ''}</span>}</td>
                  </tr>
                );
              })}
              {c.noVehicle > 0 && <tr><td className="muted">Đơn chưa gắn xe</td><td /><td className="num">{vnd(c.noVehicle)}</td><td colSpan={6} className="muted small">Chưa tính được chi phí — gắn xe cho đơn ở trang Đơn hàng</td></tr>}
              {!c.vehicles.length && <tr><td colSpan={9} className="muted ta-c">Chưa có số liệu xe trong tháng.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="muted small m-t8">Doanh thu hoà vốn = Định phí ÷ (1 − Biến phí ÷ Doanh thu): xe cần đạt mức doanh thu này trong tháng để không lỗ.</p>
      </section>

      {/* ---------- Khách hàng và tuyến ---------- */}
      <div className="exec-grid exec-grid-2">
        <TopTable title="Lãi theo khách hàng" rows={c.customers} first="Khách hàng" />
        <TopTable title="Lãi theo tuyến" rows={c.routes} first="Tuyến (tỉnh đi → tỉnh đến)" />
      </div>
      <p className="muted small">Chi phí của mỗi đơn = km chuyến × chi phí mỗi km của xe (đã gồm chi phí chung); đơn chưa có km thì chia theo tỷ lệ cước. Số liệu {monthLabel(month)}{isCur ? ` đến ${fmtDate(todayVN())}` : ''}.</p>
    </>
  );
}

const OH_LABEL = { salary: 'Lương nhân viên', advertising: 'Quảng cáo', utilities: 'Điện thoại, điện nước', other: 'Chi phí khác', maintenance: 'Bảo dưỡng (không gắn xe)', fuel: 'Nhiên liệu (không gắn xe)' };
const sumDep = (vs) => vs.reduce((s, v) => s + v.fixed - v.alloc, 0);

function TopTable({ title, rows, first }) {
  const [mode, setMode] = useState('top');
  const list = mode === 'top' ? rows.slice(0, 10) : [...rows].reverse().slice(0, 10);
  return (
    <section className="exec-card">
      <div className="exec-card-head">
        <h2>{title}</h2>
        <div className="seg seg-sm" role="radiogroup" aria-label={title}>
          <button type="button" role="radio" aria-checked={mode === 'top'} className={mode === 'top' ? 'on' : ''} onClick={() => setMode('top')}>Lãi nhất</button>
          <button type="button" role="radio" aria-checked={mode === 'low'} className={mode === 'low' ? 'on' : ''} onClick={() => setMode('low')}>Lỗ / lãi thấp nhất</button>
        </div>
      </div>
      <div className="table-wrap">
        <table className="staff-table">
          <thead><tr><th>{first}</th><th className="num">Đơn</th><th className="num">Doanh thu</th><th className="num">Lãi / lỗ</th><th className="num">Biên</th></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.key || r.label}>
                <td>{r.label}</td>
                <td className="num">{r.orders}</td>
                <td className="num">{vnd(r.rev)}</td>
                <td className="num"><strong className={r.profit < 0 ? 'amt-out' : 'amt-in'}>{signedVnd(Math.round(r.profit), vnd)}</strong></td>
                <td className="num">{pctOf(r.profit, r.rev)}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={5} className="muted ta-c">Chưa có đơn hàng trong tháng.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// Cột đôi Doanh thu / Chi phí theo tháng; rê chuột vào cột để xem số và lợi nhuận
function TrendChart({ rows }) {
  const [hover, setHover] = useState(null);
  const W = 760, H = 220, L = 64, B = 26, T = 10;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.revenue, r.cost)));
  const step = (() => { const raw = max / 4; const p = 10 ** Math.floor(Math.log10(raw)); return Math.ceil(raw / p) * p; })();
  const top = step * 4;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const slot = (W - L) / rows.length;
  const bw = Math.min(18, slot / 3);
  const short = (v) => (v >= 1e9 ? `${(v / 1e9).toFixed(1).replace('.', ',')} tỷ` : v >= 1e6 ? `${Math.round(v / 1e6)} tr` : v ? `${Math.round(v / 1e3)}k` : '0');
  const h = hover != null ? rows[hover] : null;
  return (
    <div className="viz-trend">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Biểu đồ doanh thu và chi phí 12 tháng">
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <line x1={L} x2={W} y1={y(step * i)} y2={y(step * i)} className="viz-grid" />
            <text x={L - 8} y={y(step * i) + 4} textAnchor="end" className="viz-axis">{short(step * i)}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const x = L + slot * i + slot / 2;
          return (
            <g key={r.m} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={L + slot * i} y={T} width={slot} height={H - T - B} className={`viz-hit ${hover === i ? 'on' : ''}`} />
              <path d={barPath(x - bw - 1, y(r.revenue), bw, y(0))} className="viz-rev" />
              <path d={barPath(x + 1, y(r.cost), bw, y(0))} className="viz-cost" />
              <text x={x} y={H - 8} textAnchor="middle" className="viz-axis">{monthShort(r.m)}</text>
            </g>
          );
        })}
      </svg>
      {h && (
        <div className="viz-tip" style={{ left: `${((L + slot * hover + slot / 2) / W) * 100}%` }}>
          <strong>{monthLabel(h.m)}</strong>
          <span><i className="viz-key viz-rev" />Doanh thu {vnd(h.revenue)}</span>
          <span><i className="viz-key viz-cost" />Chi phí {vnd(h.cost)}</span>
          <span>{h.profit < 0 ? 'Lỗ' : 'Lãi'} {signedVnd(h.profit, vnd)} · {h.orders} đơn</span>
        </div>
      )}
    </div>
  );
}
// Cột bo góc 4px ở đầu, đáy phẳng trên trục
function barPath(x, yTop, w, y0) {
  const hgt = y0 - yTop;
  if (hgt <= 0.5) return '';
  const r = Math.min(4, w / 2, hgt);
  return `M${x},${y0}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + w - r}Q${x + w},${yTop} ${x + w},${yTop + r}V${y0}Z`;
}
