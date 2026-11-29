'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, vnd, expenseTypes } from '../../../lib/supabase';
import MoneyInput from '../../../components/staff/MoneyInput';
import { todayVN, monthStart, addMonth, monthLabel, lastDay, fetchAll, myName, pctOf, missingSql, SQL_HINT } from '../../../lib/mgmt';

// Kế hoạch & ngân sách (chỉ Admin): đặt kế hoạch doanh thu (cả công ty, từng xe), ngân sách chi phí theo loại,
// định mức dầu lít/100 km của từng xe; so với thực tế của tháng. Bảng plan_targets, cột vehicles.fuel_norm.

const COST_KEYS = ['salary', 'fuel', 'maintenance', 'toll', 'advertising', 'utilities', 'other'];

function Bar({ value, max }) {
  const p = max > 0 ? Math.min(value / max, 1.5) : 0;
  const tone = !max ? 'muted' : value > max ? 'err' : value >= max * 0.9 ? 'warn' : 'ok';
  return (
    <span className={`plan-bar plan-bar-${tone}`} aria-hidden="true">
      <span style={{ width: `${Math.min(p, 1) * 100}%` }} />
    </span>
  );
}

export default function Page() {
  const [month, setMonth] = useState(monthStart(todayVN()));
  const [vehicles, setVehicles] = useState([]);
  const [plan, setPlan] = useState({}); // "kind|key" -> chuỗi số
  const [saved, setSaved] = useState({});
  const [actual, setActual] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [norms, setNorms] = useState({});

  const load = useCallback(async () => {
    setActual(null);
    const to = lastDay(month);
    const [v, p, o, e, vm] = await Promise.all([
      supabase.from('vehicles').select('id, plate, fuel_norm').order('plate'),
      supabase.from('plan_targets').select('kind, key, amount').eq('month', month),
      fetchAll(() => supabase.from('orders').select('fee, plate').gte('ship_date', month).lte('ship_date', to)),
      fetchAll(() => supabase.from('expenses').select('type, amount, status').neq('type', 'advance').gte('expense_date', month).lte('expense_date', to)),
      supabase.rpc('mgmt_vehicle_month', { p_from: month, p_to: to }),
    ]);
    if (p.error) setErr(missingSql(p.error) ? SQL_HINT : 'Không tải được kế hoạch.');
    else setErr('');
    setVehicles(v.data || []);
    setNorms(Object.fromEntries((v.data || []).map((x) => [x.id, x.fuel_norm != null ? String(x.fuel_norm).replace('.', ',') : ''])));
    const pm = Object.fromEntries((p.data || []).map((r) => [`${r.kind}|${r.key}`, String(r.amount)]));
    setPlan(pm);
    setSaved(pm);
    const rev = { all: 0 };
    (o.data || []).forEach((r) => { rev.all += Number(r.fee); const id = (v.data || []).find((x) => x.plate === r.plate)?.id || 'none'; rev[id] = (rev[id] || 0) + Number(r.fee); });
    const cost = { all: 0 }; const pend = { all: 0 };
    (e.data || []).forEach((r) => {
      const t = COST_KEYS.includes(r.type) ? r.type : 'other';
      if (r.status === 'pending') { pend[t] = (pend[t] || 0) + Number(r.amount); pend.all += Number(r.amount); }
      else { cost[t] = (cost[t] || 0) + Number(r.amount); cost.all += Number(r.amount); }
    });
    const fuel = {};
    (vm.data || []).forEach((r) => { if (r.vehicle_id) fuel[r.vehicle_id] = { km: Number(r.km), litres: Number(r.fuel_litres) }; });
    setActual({ rev, cost, pend, fuel });
  }, [month]);
  useEffect(() => { load(); }, [load]);

  const today = todayVN();
  const isCur = month === monthStart(today);
  const days = +lastDay(month).slice(8, 10);
  const passed = isCur ? +today.slice(8, 10) : month < monthStart(today) ? days : 0;
  const forecast = (v) => (passed > 0 ? Math.round((v / passed) * days) : 0);
  const val = (k) => Number(plan[k] || 0);
  const dirty = useMemo(() => Object.keys({ ...plan, ...saved }).some((k) => (plan[k] || '') !== (saved[k] || '')), [plan, saved]);
  const set = (k) => (v) => setPlan((s) => ({ ...s, [k]: v }));
  const costSum = COST_KEYS.reduce((s, k) => s + val(`cost|${k}`), 0);
  const vehRevSum = vehicles.reduce((s, v) => s + val(`revenue|${v.id}`), 0);

  const save = async () => {
    setBusy(true); setMsg(null);
    const by = await myName();
    const up = [], del = [];
    Object.keys({ ...plan, ...saved }).forEach((k) => {
      if ((plan[k] || '') === (saved[k] || '')) return;
      const [kind, key] = k.split('|');
      if (plan[k] === '' || plan[k] == null) del.push({ kind, key });
      else up.push({ month, kind, key, amount: Number(plan[k]), updated_at: new Date().toISOString(), updated_by_name: by });
    });
    let error = null;
    if (up.length) error = (await supabase.from('plan_targets').upsert(up)).error;
    for (const d of del) if (!error) error = (await supabase.from('plan_targets').delete().eq('month', month).eq('kind', d.kind).eq('key', d.key)).error;
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.code === 'P0001' ? error.message : 'Không lưu được kế hoạch.' });
    setMsg({ ok: true, text: `Đã lưu kế hoạch ${monthLabel(month)}.` });
    load();
  };

  const copyPrev = async () => {
    const { data } = await supabase.from('plan_targets').select('kind, key, amount').eq('month', addMonth(month, -1));
    if (!data?.length) return setMsg({ ok: false, text: `${monthLabel(addMonth(month, -1))} chưa có kế hoạch để chép.` });
    setPlan((s) => ({ ...s, ...Object.fromEntries(data.map((r) => [`${r.kind}|${r.key}`, String(r.amount)])) }));
    setMsg({ ok: true, text: 'Đã chép kế hoạch tháng trước. Sửa lại nếu cần rồi bấm Lưu.' });
  };

  const saveNorm = async (v) => {
    const raw = (norms[v.id] || '').replace(',', '.');
    const n = raw === '' ? null : Number(raw);
    if (n != null && !(n > 0 && n < 100)) return setMsg({ ok: false, text: 'Định mức dầu phải trong khoảng 0–100 lít/100 km.' });
    if (n === (v.fuel_norm == null ? null : Number(v.fuel_norm))) return;
    const { error } = await supabase.from('vehicles').update({ fuel_norm: n }).eq('id', v.id);
    setMsg(error ? { ok: false, text: missingSql(error) ? SQL_HINT : 'Không lưu được định mức dầu.' } : { ok: true, text: `Đã lưu định mức dầu xe ${v.plate}.` });
    if (!error) setVehicles((list) => list.map((x) => (x.id === v.id ? { ...x, fuel_norm: n } : x)));
  };

  const a = actual || { rev: {}, cost: {}, pend: {}, fuel: {} };

  return (
    <>
      <div className="staff-head">
        <h1 style={{ fontSize: '1.8rem', margin: 0 }}>Kế hoạch &amp; ngân sách</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline" onClick={copyPrev}>Chép từ tháng trước</button>
          <button className="btn btn-primary" onClick={save} disabled={!dirty || busy}>{busy ? 'Đang lưu…' : dirty ? 'Lưu kế hoạch' : 'Đã lưu'}</button>
        </div>
      </div>

      <div className="period-bar">
        <div className="period-nav">
          <button type="button" className="btn btn-outline sm" onClick={() => setMonth((m) => addMonth(m, -1))} aria-label="Tháng trước">‹</button>
          <button type="button" className="btn btn-outline sm" onClick={() => setMonth((m) => addMonth(m, 1))} aria-label="Tháng sau">›</button>
          <button type="button" className="btn btn-outline sm" onClick={() => setMonth(monthStart(today))}>Tháng này</button>
        </div>
        <strong className="period-label">{monthLabel(month)}</strong>
        <span className="muted small">{isCur ? `Đã qua ${passed}/${days} ngày — "Dự báo" = thực tế chia số ngày đã qua × cả tháng` : passed ? 'Tháng đã kết thúc' : 'Tháng chưa tới'}</span>
      </div>

      {err && <p className="err" role="alert">{err}</p>}
      {msg && <p className={msg.ok ? 'ok-msg' : 'err'} role="status">{msg.text}</p>}

      <section className="plan-sec">
        <h2>Kế hoạch doanh thu</h2>
        <div className="table-wrap">
          <table className="staff-table bud-table">
            <thead><tr><th>Đối tượng</th><th className="num">Kế hoạch</th><th className="num">Thực tế</th><th>Tiến độ</th><th className="num">Đạt</th><th className="num">Dự báo cả tháng</th></tr></thead>
            <tbody>
              <tr className="plan-total">
                <td><strong>Cả công ty</strong></td>
                <td className="num"><MoneyInput className="plan-in" value={plan['revenue|all'] || ''} onChange={set('revenue|all')} placeholder={vehRevSum ? `= ${vehRevSum.toLocaleString('en-US')}` : '0'} aria-label="Kế hoạch doanh thu cả công ty" /></td>
                <td className="num"><strong>{vnd(a.rev.all || 0)}</strong></td>
                <td><Bar value={a.rev.all || 0} max={val('revenue|all') || vehRevSum} /></td>
                <td className="num">{pctOf(a.rev.all || 0, val('revenue|all') || vehRevSum)}</td>
                <td className="num">{passed ? vnd(forecast(a.rev.all || 0)) : '—'}</td>
              </tr>
              {vehicles.map((v) => {
                const k = `revenue|${v.id}`;
                return (
                  <tr key={v.id}>
                    <td>Xe {v.plate}</td>
                    <td className="num"><MoneyInput className="plan-in" value={plan[k] || ''} onChange={set(k)} placeholder="0" aria-label={`Kế hoạch doanh thu xe ${v.plate}`} /></td>
                    <td className="num">{vnd(a.rev[v.id] || 0)}</td>
                    <td><Bar value={a.rev[v.id] || 0} max={val(k)} /></td>
                    <td className="num">{pctOf(a.rev[v.id] || 0, val(k))}</td>
                    <td className="num">{passed ? vnd(forecast(a.rev[v.id] || 0)) : '—'}</td>
                  </tr>
                );
              })}
              {a.rev.none > 0 && <tr><td className="muted">Đơn chưa gắn xe</td><td /><td className="num">{vnd(a.rev.none)}</td><td /><td /><td /></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="plan-sec">
        <h2>Ngân sách chi phí</h2>
        <p className="muted small" style={{ marginTop: 0 }}>Thực tế = phiếu chi đã duyệt / đã thanh toán trong tháng (theo ngày chi, không tính phiếu Tạm ứng). Cột "Chờ duyệt" là phiếu sắp làm tăng chi phí.</p>
        <div className="table-wrap">
          <table className="staff-table bud-table">
            <thead><tr><th>Khoản chi</th><th className="num">Ngân sách</th><th className="num">Đã chi</th><th className="num">Chờ duyệt</th><th>Mức dùng</th><th className="num">Đã dùng</th><th className="num">Còn lại</th></tr></thead>
            <tbody>
              {COST_KEYS.map((t) => {
                const k = `cost|${t}`;
                const used = a.cost[t] || 0;
                const left = val(k) - used - (a.pend[t] || 0);
                return (
                  <tr key={t}>
                    <td>{expenseTypes[t] || t}</td>
                    <td className="num"><MoneyInput className="plan-in" value={plan[k] || ''} onChange={set(k)} placeholder="0" aria-label={`Ngân sách ${expenseTypes[t]}`} /></td>
                    <td className="num">{vnd(used)}</td>
                    <td className="num muted">{a.pend[t] ? vnd(a.pend[t]) : '—'}</td>
                    <td><Bar value={used + (a.pend[t] || 0)} max={val(k)} /></td>
                    <td className="num">{pctOf(used + (a.pend[t] || 0), val(k))}</td>
                    <td className="num">{val(k) ? <span className={left < 0 ? 'amt-out' : ''}>{left < 0 ? `Vượt ${vnd(-left)}` : vnd(left)}</span> : '—'}</td>
                  </tr>
                );
              })}
              <tr className="plan-total">
                <td><strong>Tổng chi phí</strong></td>
                <td className="num"><MoneyInput className="plan-in" value={plan['cost|all'] || ''} onChange={set('cost|all')} placeholder={costSum ? `= ${costSum.toLocaleString('en-US')}` : '0'} aria-label="Tổng ngân sách chi phí" /></td>
                <td className="num"><strong>{vnd(a.cost.all || 0)}</strong></td>
                <td className="num muted">{a.pend.all ? vnd(a.pend.all) : '—'}</td>
                <td><Bar value={(a.cost.all || 0) + (a.pend.all || 0)} max={val('cost|all') || costSum} /></td>
                <td className="num">{pctOf((a.cost.all || 0) + (a.pend.all || 0), val('cost|all') || costSum)}</td>
                <td className="num">{(val('cost|all') || costSum) ? vnd((val('cost|all') || costSum) - (a.cost.all || 0) - (a.pend.all || 0)) : '—'}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="plan-sec">
        <h2>Định mức dầu từng xe</h2>
        <p className="muted small" style={{ marginTop: 0 }}>Lít dầu cho 100 km. Thực tế = số lít trên phiếu chi nhiên liệu đã duyệt ÷ km chạy của các chuyến (trang Chuyến xe) × 100. Dùng cho Bảng điều hành và Trung tâm cảnh báo.</p>
        <div className="table-wrap">
          <table className="staff-table bud-table">
            <thead><tr><th>Xe</th><th className="num">Định mức (lít/100 km)</th><th className="num">Km tháng này</th><th className="num">Lít đã đổ</th><th className="num">Thực tế (lít/100 km)</th><th>So định mức</th></tr></thead>
            <tbody>
              {vehicles.map((v) => {
                const f = a.fuel[v.id] || { km: 0, litres: 0 };
                const real = f.km > 0 ? (f.litres / f.km) * 100 : null;
                const norm = v.fuel_norm != null ? Number(v.fuel_norm) : null;
                const over = real != null && norm ? real / norm - 1 : null;
                return (
                  <tr key={v.id}>
                    <td>{v.plate}</td>
                    <td className="num"><input className="plan-in plan-in-sm" inputMode="decimal" value={norms[v.id] || ''} onChange={(e) => setNorms((s) => ({ ...s, [v.id]: e.target.value.replace(/[^0-9,.]/g, '') }))} onBlur={() => saveNorm(v)} placeholder="VD: 14,5" aria-label={`Định mức dầu xe ${v.plate}`} /></td>
                    <td className="num">{f.km ? Math.round(f.km).toLocaleString('vi-VN') : '—'}</td>
                    <td className="num">{f.litres ? f.litres.toLocaleString('vi-VN') : '—'}</td>
                    <td className="num">{real != null ? real.toFixed(1).replace('.', ',') : '—'}</td>
                    <td>{over == null ? <span className="muted small">{norm ? 'Chưa đủ số km' : 'Chưa đặt định mức'}</span> : over > 0.05 ? <span className="pill pill-err">Vượt {(over * 100).toFixed(0)}%</span> : <span className="pill pill-ok">Trong mức</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
