'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabase, vnd, cusName, fmtDate, orderCode } from '../../lib/supabase';
import { todayVN, daysAgo, missingSql, SQL_HINT } from '../../lib/mgmt';

// Công nợ theo tuổi nợ (dưới 30, 30–60, trên 60 ngày, tính từ ngày vận chuyển) và hạn mức nợ từng khách.
// Số liệu do database tính (receivable_aging / receivable_lines trong supabase/quan-tri.sql), theo đúng quyền xem khách.
export default function AgingTable({ customers, staffById = {} }) {
  const [rows, setRows] = useState(null);
  const [lines, setLines] = useState([]);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);
  const [only, setOnly] = useState('');

  useEffect(() => {
    Promise.all([supabase.rpc('receivable_aging'), supabase.rpc('receivable_lines')]).then(([a, l]) => {
      if (a.error) { setErr(missingSql(a.error) ? SQL_HINT : 'Không tính được tuổi nợ.'); setRows([]); return; }
      setErr('');
      setRows(a.data || []);
      setLines(l.data || []);
    });
  }, []);

  const byId = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const list = useMemo(() => (rows || [])
    .map((r) => ({ ...r, c: byId.get(r.customer_id), over: r.credit_limit != null && Number(r.debt) > Number(r.credit_limit) }))
    .filter((r) => r.c && (!only || (only === 'over' ? r.over : only === 'd60' ? Number(r.d60) > 0 : true)))
    .sort((a, b) => Number(b.d60) - Number(a.d60) || Number(b.debt) - Number(a.debt)), [rows, byId, only]);
  const tot = list.reduce((s, r) => ({ debt: s.debt + Number(r.debt), a: s.a + Number(r.d0_30), b: s.b + Number(r.d30_60), c: s.c + Number(r.d60) }), { debt: 0, a: 0, b: 0, c: 0 });
  const today = todayVN();

  return (
    <>
      <div className="kpis" style={{ marginBottom: 14, gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <div className="kpi"><span className="kpi-icon tone-navy"><span aria-hidden="true">₫</span></span><span className="kpi-text"><span className="kpi-label">Tổng công nợ</span><span className="kpi-value">{vnd(tot.debt)}</span><span className="kpi-sub">{list.length} khách còn nợ</span></span></div>
        <div className="kpi"><span className="kpi-icon tone-ok"><span aria-hidden="true">&lt;30</span></span><span className="kpi-text"><span className="kpi-label">Dưới 30 ngày</span><span className="kpi-value">{vnd(tot.a)}</span><span className="kpi-sub">{tot.debt ? Math.round((tot.a / tot.debt) * 100) : 0}% tổng nợ</span></span></div>
        <div className="kpi"><span className="kpi-icon tone-warn"><span aria-hidden="true">30+</span></span><span className="kpi-text"><span className="kpi-label">30–60 ngày</span><span className="kpi-value">{vnd(tot.b)}</span><span className="kpi-sub">{tot.debt ? Math.round((tot.b / tot.debt) * 100) : 0}% tổng nợ</span></span></div>
        <div className="kpi"><span className="kpi-icon tone-err"><span aria-hidden="true">60+</span></span><span className="kpi-text"><span className="kpi-label">Trên 60 ngày</span><span className={`kpi-value ${tot.c ? 'amt-out' : ''}`}>{vnd(tot.c)}</span><span className="kpi-sub">{tot.debt ? Math.round((tot.c / tot.debt) * 100) : 0}% tổng nợ</span></span></div>
      </div>
      <div className="period-bar">
        <select aria-label="Lọc" value={only} onChange={(e) => setOnly(e.target.value)}>
          <option value="">Mọi khách còn nợ</option>
          <option value="d60">Có nợ trên 60 ngày</option>
          <option value="over">Vượt hạn mức nợ</option>
        </select>
        <span className="muted small">Tuổi nợ tính từ ngày vận chuyển của đơn (chưa có thì ngày tạo đơn). Bấm một khách để xem từng đơn còn nợ.</span>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="table-wrap">
        <table className="staff-table aging-table">
          <thead>
            <tr>
              <th>Khách hàng</th><th>Phụ trách</th><th className="num">Dưới 30 ngày</th><th className="num">30–60 ngày</th><th className="num">Trên 60 ngày</th>
              <th className="num">Tổng nợ</th><th className="num">Hạn mức nợ</th><th>Đơn cũ nhất</th>
            </tr>
          </thead>
          <tbody>
            {rows === null && <tr><td colSpan={8} className="muted">Đang tính…</td></tr>}
            {list.map((r) => {
              const isOpen = open === r.customer_id;
              const mine = isOpen ? lines.filter((l) => l.customer_id === r.customer_id).sort((a, b) => String(a.ship_day).localeCompare(String(b.ship_day))) : [];
              return [
                <tr key={r.customer_id} className="row-click" onClick={() => setOpen(isOpen ? null : r.customer_id)}>
                  <td><strong>{cusName(r.c)}</strong> <span className="muted small">{isOpen ? '▴' : '▾'}</span></td>
                  <td className="muted small">{staffById[r.c.sales_user_id]?.name || '—'}</td>
                  <td className="num">{Number(r.d0_30) ? vnd(r.d0_30) : '—'}</td>
                  <td className="num">{Number(r.d30_60) ? <span className="sum-warn">{vnd(r.d30_60)}</span> : '—'}</td>
                  <td className="num">{Number(r.d60) ? <strong className="amt-out">{vnd(r.d60)}</strong> : '—'}</td>
                  <td className="num"><strong>{vnd(r.debt)}</strong></td>
                  <td className="num">
                    {r.credit_limit == null ? <span className="muted">Không giới hạn</span> : <>{vnd(r.credit_limit)}{r.over && <div><span className="pill pill-err">Vượt {vnd(r.debt - r.credit_limit)}</span></div>}</>}
                  </td>
                  <td className="nowrap">{fmtDate(r.oldest_day)}<div className="muted small">{daysAgo(String(r.oldest_day), today)} ngày</div></td>
                </tr>,
                isOpen && (
                  <tr key={`${r.customer_id}-d`} className="aging-detail">
                    <td colSpan={8}>
                      <table className="staff-table">
                        <thead><tr><th>Đơn</th><th>Ngày vận chuyển</th><th className="num">Tuổi nợ</th><th className="num">Cước</th><th className="num">Đã thu</th><th className="num">Còn nợ</th></tr></thead>
                        <tbody>
                          {mine.map((l) => (
                            <tr key={l.order_id}>
                              <td>{orderCode(l.order_no)}</td><td>{fmtDate(l.ship_day)}</td>
                              <td className="num"><span className={l.age_days > 60 ? 'amt-out' : l.age_days >= 30 ? 'sum-warn' : ''}>{l.age_days} ngày</span></td>
                              <td className="num">{vnd(l.fee)}</td><td className="num">{vnd(l.paid)}</td><td className="num"><strong>{vnd(l.debt)}</strong></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                ),
              ];
            })}
            {rows && !list.length && <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 24 }}>Không có khách nào còn nợ.</td></tr>}
            {list.length > 0 && (
              <tr className="plan-total">
                <td colSpan={2}><strong>Tổng</strong></td><td className="num">{vnd(tot.a)}</td><td className="num">{vnd(tot.b)}</td><td className="num">{vnd(tot.c)}</td><td className="num"><strong>{vnd(tot.debt)}</strong></td><td colSpan={2} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
