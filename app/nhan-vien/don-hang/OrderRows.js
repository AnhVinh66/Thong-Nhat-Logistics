'use client';

// Một đơn hàng trong bảng: dòng đơn (đơn cha) và các dòng đơn con của đơn nhiều điểm.
import { Fragment } from 'react';
import { vnd, orderCode, stopCode, cusName } from '../../../lib/supabase';
import CusName from '../../../components/staff/CusName';
import { ViewBtn, DeleteBtn } from '../../../components/staff/RowActions';

// Các điểm trả theo đúng thứ tự nhập
export const sortedStops = (r) => [...(r.order_stops || [])].sort((a, b) => a.position - b.position);

// Đã thu bao nhiêu / còn lại (chỉ hiện khi đơn đã có phiếu Thu)
function PaidInfo({ fee, paid }) {
  const p = Number(paid || 0);
  if (!p) return null;
  const left = Number(fee || 0) - p;
  return (
    <span className="paid-info">
      <span className="paid-ok">Đã thu {vnd(p)}</span>
      {left > 0 ? <span className="paid-left">Còn {vnd(left)}</span> : <span className="paid-ok">Đã thu đủ</span>}
    </span>
  );
}

// Phí cầu đường / bến bãi hiển thị dưới cước (chỉ khi có phát sinh)
function Extras({ toll, park }) {
  const t = Number(toll || 0);
  const k = Number(park || 0);
  if (!t && !k) return null;
  return (
    <span className="extras">
      {t > 0 && <span>Cầu đường {vnd(t)}</span>}
      {k > 0 && <span>Bến bãi {vnd(k)}</span>}
    </span>
  );
}

// paid: { byOrder, byStop } tiền đã thu; photoCounts: "orderId|stopId" -> số ảnh chứng từ.
// onDocs({ orderId, stopId, title }) mở cửa sổ chứng từ.
export default function OrderRows({ r, paid, photoCounts, editOrder, deleteOrder, onEdit, onDelete, onDocs }) {
  const isMulti = r.order_type === 'multi';
  const stops = sortedStops(r);
  return (
    <Fragment>
      <tr className={isMulti ? 'has-stops' : undefined}>
        <td><strong>{orderCode(r.order_no)}</strong></td>
        <td>
          {isMulti ? (
            <><span className="tag">Nhiều điểm</span><div className="muted small">{stops.length} điểm trả</div></>
          ) : (
            <><CusName c={r.customers} /><div className="muted small">{r.customers?.phone}</div></>
          )}
        </td>
        <td>{r.pickup}<div className="muted small">{isMulti ? `→ ${stops.length} điểm trả hàng` : `→ ${r.delivery}`}</div></td>
        <td>{!isMulti && r.cargo}{!isMulti && r.weight && <div className="muted small">{r.weight}</div>}</td>
        <td>{r.truck}{(r.plate || r.driver) && <div className="muted small">{[r.plate, r.driver].filter(Boolean).join(' · ')}</div>}</td>
        <td>{r.ship_date ? r.ship_date.split('-').reverse().join('/') : ''}</td>
        <td className="o-status">
          <span className={`st-pill ${r.status === 'done' ? 'st-paid' : 'st-pending'}`}>{r.status === 'done' ? 'Hoàn thành' : 'Chưa hoàn thành'}</span>
        </td>
        <td className="num">
          {vnd(r.fee)}
          <Extras toll={r.toll_fee} park={r.parking_fee} />
          <PaidInfo fee={r.fee} paid={paid.byOrder[r.id]} />
        </td>
        <td className="actions"><div className="act-grid">
          {!isMulti && (
            <button
              className={`btn sm act-docs ${photoCounts[`${r.id}|`] ? 'btn-docs-has' : 'btn-docs'}`}
              onClick={() => onDocs({ orderId: r.id, stopId: null, title: `Chứng từ giao hàng – ${orderCode(r.order_no)}` })}
            >
              Chứng từ ({photoCounts[`${r.id}|`] || 0})
            </button>
          )}
          {editOrder && <span className="act-edit"><ViewBtn onClick={() => onEdit(r)} label={`Xem / sửa đơn ${orderCode(r.order_no)}`} /></span>}
          {deleteOrder && <span className="act-del"><DeleteBtn onClick={() => onDelete(r)} label={`Xoá đơn ${orderCode(r.order_no)}`} /></span>}
        </div></td>
      </tr>
      {isMulti && stops.map((st, si) => (
        <tr key={st.id} className={`stop-row ${si === stops.length - 1 ? 'stop-row-last' : ''}`}>
          <td><span className="stop-code">{stopCode(r.order_no, st.stop_no)}</span></td>
          <td><CusName c={st.customers} /><div className="muted small">{st.customers?.phone}</div></td>
          <td><span className="muted">→</span> {st.address}</td>
          <td>{st.cargo}{st.weight && <div className="muted small">{st.weight}</div>}</td>
          <td></td>
          <td></td>
          <td className="o-status">
            <span className={`st-pill ${st.status === 'done' ? 'st-paid' : 'st-pending'}`}>{st.status === 'done' ? 'Hoàn thành' : 'Chưa hoàn thành'}</span>
          </td>
          <td className="num">
            {vnd(st.fee)}
            <Extras toll={st.toll_fee} park={st.parking_fee} />
            <PaidInfo fee={st.fee} paid={paid.byStop[st.id]} />
          </td>
          <td className="actions"><div className="act-grid">
            <button
              className={`btn sm act-docs ${photoCounts[`${r.id}|${st.id}`] ? 'btn-docs-has' : 'btn-docs'}`}
              onClick={() => onDocs({
                orderId: r.id,
                stopId: st.id,
                title: `Chứng từ – ${stopCode(r.order_no, st.stop_no)} (${cusName(st.customers)})`,
              })}
            >
              Chứng từ ({photoCounts[`${r.id}|${st.id}`] || 0})
            </button>
          </div></td>
        </tr>
      ))}
    </Fragment>
  );
}
