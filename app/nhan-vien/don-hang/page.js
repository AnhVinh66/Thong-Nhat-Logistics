'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, vnd, orderCode, stopCode, customerCode, cusName, displayLogin } from '../../../lib/supabase';
import { roleLabel } from '../../../components/staff/Role';
import CusName from '../../../components/staff/CusName';
import MoneyInput from '../../../components/staff/MoneyInput';
import FeePopup from '../../../components/staff/FeePopup';
import { drivers as defaultDrivers } from '../../../lib/site';
import Modal from '../../../components/staff/Modal';
import DateInput from '../../../components/DateInput';
import { useRole } from '../../../components/staff/Role';
import RowActions, { ViewBtn, DeleteBtn } from '../../../components/staff/RowActions';
import DeliveryDocs, { docFilePaths, removeDocPaths } from '../../../components/staff/DeliveryDocs';
import { validateOrder, matchesText, saveErrorText, deleteErrorText } from '../../../lib/orderForm';
import { sumPaid } from '../../../lib/collectionLines';

const blankStop = { customer_id: '', address: '', cargo: '', weight: '', fee: '', toll_fee: '', parking_fee: '' };
const blank = {
  order_type: 'single',
  customer_id: '', pickup: '', delivery: '', cargo: '', weight: '', plate: '', driver: '', ship_date: '', fee: '', toll_fee: '', parking_fee: '',
  stops: [{ ...blankStop }, { ...blankStop }],
  oldStopIds: [],
};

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

const sortedStops = (r) => [...(r.order_stops || [])].sort((a, b) => a.position - b.position);

export default function Page() {
  const { addOrder, editOrder, deleteOrder } = useRole();
  const [fStatus, setFStatus] = useState(''); // '' | incomplete | done
  const [fSales, setFSales] = useState(''); // '' | 'none' | user_id nhân viên phụ trách khách
  const [fPay, setFPay] = useState(''); // '' | paid | part | none | debt
  const [fFrom, setFFrom] = useState('');
  const [fTo, setFTo] = useState('');
  const [staffList, setStaffList] = useState([]);
  useEffect(() => {
    supabase.from('staff_roles').select('user_id, full_name, email, role').in('role', ['staff', 'sales', 'accountant', 'dispatcher'])
      .then(({ data }) => setStaffList((data || []).map((u) => ({ ...u, name: u.full_name || displayLogin(u.email) }))
        .sort((a, b) => (a.role === 'sales' ? 0 : 1) - (b.role === 'sales' ? 0 : 1) || a.name.localeCompare(b.name, 'vi'))));
  }, []);
  const [rows, setRows] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [pickups, setPickups] = useState([]);
  const [drivers, setDrivers] = useState(defaultDrivers);
  const [pickMsg, setPickMsg] = useState(null); // { ok: bool, text }
  const [pickNew, setPickNew] = useState(false); // đang gõ điểm lấy hàng mới (chưa có trong danh sách)
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);
  const [formErr, setFormErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [photoCounts, setPhotoCounts] = useState({}); // "orderId|stopId" -> số ảnh
  const [docsFor, setDocsFor] = useState(null); // { orderId, stopId, title }
  const [paid, setPaid] = useState({ byOrder: {}, byStop: {} }); // tiền đã thu theo đơn / theo đơn con (docs/spec/thu-tien.md)

  const loadCounts = useCallback(async () => {
    const { data, error } = await supabase.from('delivery_photos').select('order_id, stop_id');
    if (error) return;
    const m = {};
    data.forEach((p) => {
      const k = `${p.order_id}|${p.stop_id || ''}`;
      m[k] = (m[k] || 0) + 1;
    });
    setPhotoCounts(m);
  }, []);

  const loadPaid = useCallback(async () => {
    const { data, error } = await supabase.from('collection_items').select('order_id, stop_id, amount');
    if (error) return;
    const { byOrder, byStop } = sumPaid(data);
    setPaid({ byOrder, byStop });
  }, []);

  const load = useCallback(async () => {
    loadCounts();
    loadPaid();
    // Tài xế = các tài khoản có vai trò Lái xe (cộng thêm danh sách mặc định trong lib/site.js)
    supabase.from('staff_roles').select('driver_name').eq('role', 'driver').then(({ data, error }) => {
      if (error || !data) return;
      const names = data.map((d) => d.driver_name).filter(Boolean);
      setDrivers([...new Set([...names, ...defaultDrivers])].sort((a, b) => a.localeCompare(b, 'vi')));
    });
    setLoading(true);
    const [o, c, v, p] = await Promise.all([
      supabase
        .from('orders')
        .select('*, customers(customer_no, name, phone, sales_user_id), order_stops(*, customers(customer_no, name, phone, sales_user_id))')
        .order('created_at', { ascending: false }),
      supabase.from('customers').select('id, customer_no, name, phone').order('name'),
      supabase.from('vehicles').select('plate, payload_tons, volume_cbm').order('plate'),
      supabase.from('pickup_points').select('address').order('address'),
    ]);
    if (!v.error) setVehicles(v.data);
    if (!p.error) setPickups(p.data.map((x) => x.address));
    if (o.error || c.error) {
      setErr(
        o.error?.message?.includes('order_stops') || o.error?.code === 'PGRST200'
          ? 'Chưa có bảng điểm trả hàng. Hãy chạy file supabase/multi-stop.sql trong Supabase SQL Editor.'
          : 'Không tải được dữ liệu đơn hàng.'
      );
    } else {
      setErr('');
      setRows(o.data);
      setCustomers(c.data);
    }
    setLoading(false);
  }, [loadCounts, loadPaid]);

  useEffect(() => {
    load();
  }, [load]);

  // Mở từ trang Tổng quan: ?q=DH0012 (lọc sẵn đơn) hoặc ?new=1 (mở form tạo đơn)
  const [wantNew, setWantNew] = useState(false);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get('q')) setQ(p.get('q'));
    if (p.get('new') === '1') setWantNew(true);
  }, []);
  useEffect(() => {
    if (!wantNew || !customers.length) return;
    setWantNew(false);
    if (addOrder) openEdit(null); // vai trò không được thêm đơn (Kế toán) thì không mở form
    window.history.replaceState(null, '', window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantNew, customers.length, addOrder]);

  const shown = useMemo(() => {
    const s = q.trim();
    // Khách hàng của đơn (đơn nhiều điểm: khách của mọi điểm trả)
    const owners = (r) => (r.order_type === 'multi' ? (r.order_stops || []).map((st) => st.customers?.sales_user_id || null) : [r.customers?.sales_user_id || null]);
    const payOf = (r) => {
      const fee = Number(r.fee || 0);
      const got = Number(paid.byOrder[r.id] || 0);
      return got >= fee && fee > 0 ? 'paid' : got > 0 ? 'part' : 'none';
    };
    const list = rows.filter((r) => {
      if (fStatus && (r.status || 'incomplete') !== fStatus) return false;
      if (fSales && !owners(r).some((o) => (fSales === 'none' ? !o : o === fSales))) return false;
      if (fPay) {
        const st = payOf(r);
        if (fPay === 'debt' ? st === 'paid' : st !== fPay) return false;
      }
      if (fFrom && (!r.ship_date || r.ship_date < fFrom)) return false;
      if (fTo && (!r.ship_date || r.ship_date > fTo)) return false;
      return true;
    });
    if (!s) return list;
    return list.filter((r) => {
      const fields = [orderCode(r.order_no), cusName(r.customers), r.pickup, r.delivery, r.cargo, r.plate, r.driver];
      sortedStops(r).forEach((st) => fields.push(stopCode(r.order_no, st.stop_no), cusName(st.customers), st.address, st.cargo));
      return matchesText(fields, s);
    });
  }, [rows, q, fStatus, fSales, fPay, fFrom, fTo, paid]);

  const anyFilter = !!(q || fStatus || fSales || fPay || fFrom || fTo);
  const clearFilters = () => { setQ(''); setFStatus(''); setFSales(''); setFPay(''); setFFrom(''); setFTo(''); };
  const totalFee = useMemo(() => shown.reduce((a, r) => a + Number(r.fee), 0), [shown]);

  const setField = (k) => (e) => setEditing((s) => ({ ...s, [k]: e.target.value }));
  const setStop = (i, k) => (e) =>
    setEditing((s) => ({ ...s, stops: s.stops.map((st, j) => (j === i ? { ...st, [k]: e.target.value } : st)) }));
  const setStopVal = (i, k) => (v) => setEditing((s) => ({ ...s, stops: s.stops.map((st, j) => (j === i ? { ...st, [k]: v } : st)) }));
  const addStop = () => setEditing((s) => ({ ...s, stops: [...s.stops, { ...blankStop }] }));
  const removeStop = (i) => {
    const st = editing.stops[i];
    // Đơn con đã có tiền Thu thì không bỏ được (docs/spec/thu-tien.md R9)
    const got = st.id ? Number(paid.byStop[st.id] || 0) : 0;
    if (got > 0) {
      return window.alert(`${stopCode(editing.order_no, st.stop_no)} đã có phiếu Thu ${vnd(got)}. Hãy sửa hoặc xoá phiếu Thu ở mục Thu tiền trước khi bỏ điểm trả này.`);
    }
    const n = st.id ? photoCounts[`${editing.id}|${st.id}`] || 0 : 0;
    if (n && !window.confirm(`Điểm trả #${i + 1} đã có ${n} ảnh chứng từ. Khi lưu đơn, các ảnh này sẽ bị xoá. Tiếp tục?`)) return;
    setEditing((s) => ({ ...s, stops: s.stops.filter((_, j) => j !== i) }));
  };

  async function savePickup() {
    const address = (editing?.pickup || '').trim();
    if (!address) return setPickMsg({ ok: false, text: 'Nhập điểm lấy hàng trước khi lưu.' });
    if (pickups.some((x) => x.toLowerCase() === address.toLowerCase())) {
      return setPickMsg({ ok: true, text: 'Điểm lấy hàng này đã có trong danh sách.' });
    }
    const { error } = await supabase.from('pickup_points').insert({ address });
    if (error) {
      return setPickMsg({
        ok: false,
        text: error.code === '23505'
          ? 'Điểm lấy hàng này đã có trong danh sách.'
          : 'Không lưu được. Hãy chạy supabase/pickup-points.sql trên Supabase rồi thử lại.',
      });
    }
    setPickups((s) => [...s, address].sort((a, b) => a.localeCompare(b, 'vi')));
    setPickNew(false);
    setPickMsg({ ok: true, text: 'Đã lưu điểm lấy hàng.' });
  }

  function openEdit(r) {
    setFormErr('');
    setPickMsg(null);
    setPickNew(false);
    if (!r) return setEditing({ ...blank, stops: [{ ...blankStop }, { ...blankStop }] });
    const stops = sortedStops(r).map((st) => ({
      id: st.id,
      stop_no: st.stop_no,
      customer_id: st.customer_id,
      origCustomer: st.customer_id,
      address: st.address,
      cargo: st.cargo || '',
      weight: st.weight || '',
      fee: String(st.fee),
      toll_fee: Number(st.toll_fee) > 0 ? String(st.toll_fee) : '',
      parking_fee: Number(st.parking_fee) > 0 ? String(st.parking_fee) : '',
      hadFees: Number(st.toll_fee || 0) + Number(st.parking_fee || 0) > 0,
    }));
    setEditing({
      id: r.id,
      order_no: r.order_no,
      order_type: r.order_type || 'single',
      customer_id: r.customer_id || '',
      origCustomer: r.customer_id || '',
      pickup: r.pickup || '',
      delivery: r.delivery || '',
      cargo: r.cargo || '',
      weight: r.weight || '',
      plate: r.plate || '',
      driver: r.driver || '',
      ship_date: r.ship_date || '',
      fee: String(r.fee),
      toll_fee: Number(r.toll_fee) > 0 ? String(r.toll_fee) : '',
      parking_fee: Number(r.parking_fee) > 0 ? String(r.parking_fee) : '',
      hadFees: Number(r.toll_fee || 0) + Number(r.parking_fee || 0) > 0,
      stops: stops.length ? stops : [{ ...blankStop }],
      oldStopIds: sortedStops(r).map((st) => st.id),
      truck: r.truck,
    });
  }

  async function save(e) {
    e.preventDefault();
    setFormErr('');
    const multi = editing.order_type === 'multi';
    const invalid = validateOrder(editing);
    if (invalid) return setFormErr(invalid);
    // Đơn / đơn con đã có tiền Thu: không đổi khách, không hạ cước dưới số đã thu (docs/spec/thu-tien.md R10)
    if (editing.id) {
      const guard = (code, got, oldCus, newCus, fee) => {
        if (!got) return null;
        if (oldCus !== newCus) return `${code} đã có phiếu Thu ${vnd(got)}: không đổi được khách hàng. Hãy sửa phiếu Thu trước.`;
        if (Number(fee) < got) return `${code}: cước không được thấp hơn số đã thu (${vnd(got)}).`;
        return null;
      };
      const msgs = multi
        ? editing.stops.filter((st) => st.id).map((st) => guard(stopCode(editing.order_no, st.stop_no), Number(paid.byStop[st.id] || 0), st.origCustomer, st.customer_id, st.fee))
        : [guard(orderCode(editing.order_no), Number(paid.byOrder[editing.id] || 0), editing.origCustomer, editing.customer_id, editing.fee)];
      const bad = msgs.find(Boolean);
      if (bad) return setFormErr(bad);
    }

    let stops = [];
    let tollSum = 0;
    let parkSum = 0;
    let fee = 0;
    if (multi) {
      stops = editing.stops.map((st, i) => ({
        position: i,
        customer_id: st.customer_id,
        address: st.address.trim(),
        cargo: st.cargo.trim() || null,
        weight: st.weight.trim() || null,
        fee: Number(st.fee || 0),
        // Chỉ gửi cột phí khi có phát sinh (hoặc điểm này từng có phí) để không phụ thuộc việc đã chạy order-fees.sql chưa
        ...(Number(st.toll_fee || 0) > 0 || Number(st.parking_fee || 0) > 0 || st.hadFees
          ? { toll_fee: Number(st.toll_fee || 0), parking_fee: Number(st.parking_fee || 0) }
          : {}),
      }));
      fee = stops.reduce((a, st) => a + st.fee, 0);
      tollSum = stops.reduce((a, st) => a + (st.toll_fee || 0), 0);
      parkSum = stops.reduce((a, st) => a + (st.parking_fee || 0), 0);
    } else {
      fee = Number(editing.fee);
      tollSum = Number(editing.toll_fee || 0);
      parkSum = Number(editing.parking_fee || 0);
    }

    // Đơn mới: cảnh báo nếu khách đang nợ vượt (hoặc sẽ vượt) hạn mức nợ Admin đặt (supabase/quan-tri.sql).
    // Không kiểm tra được thì vẫn cho tạo đơn, kèm cảnh báo sau khi tạo (REQ-21).
    let creditWarn = null;
    if (!editing.id) {
      const add = {};
      if (multi) stops.forEach((st) => (add[st.customer_id] = (add[st.customer_id] || 0) + Number(st.fee || 0)));
      else add[editing.customer_id] = fee;
      const { data: cr, error: crErr } = await supabase.rpc('customer_credit', { p_customers: Object.keys(add) });
      if (crErr) creditWarn = 'Lưu ý: chưa kiểm tra được hạn mức nợ của khách (lỗi kết nối hoặc chưa chạy supabase/quan-tri.sql). Hãy tự kiểm tra công nợ của khách.';
      const over = (cr || []).filter((c) => c.credit_limit != null && Number(c.debt) + add[c.customer_id] > Number(c.credit_limit));
      if (over.length) {
        const text = over.map((c) => {
          const name = cusName(customers.find((x) => x.id === c.customer_id)) || 'Khách hàng';
          return `• ${name}: đang nợ ${vnd(c.debt)}${Number(c.debt_60) ? ` (quá 60 ngày ${vnd(c.debt_60)})` : ''}, thêm đơn này ${vnd(add[c.customer_id])} → ${vnd(Number(c.debt) + add[c.customer_id])}, vượt hạn mức ${vnd(c.credit_limit)}.`;
        }).join('\n');
        if (!window.confirm(`CẢNH BÁO VƯỢT HẠN MỨC NỢ\n\n${text}\n\nVẫn tạo đơn hàng?`)) return;
      }
    }

    setBusy(true);
    const veh = vehicles.find((x) => x.plate === editing.plate);
    const payload = {
      order_type: editing.order_type,
      customer_id: multi ? null : editing.customer_id,
      pickup: editing.pickup.trim(),
      delivery: multi ? null : editing.delivery.trim(),
      cargo: multi ? null : editing.cargo?.trim() || null,
      weight: multi ? null : editing.weight?.trim() || null,
      truck: veh ? `Xe ${Number(veh.payload_tons)} tấn` : editing.truck || null,
      plate: editing.plate || null,
      driver: editing.driver?.trim() || null,
      ship_date: editing.ship_date || null,
      fee,
      ...(tollSum > 0 || parkSum > 0 || editing.hadFees ? { toll_fee: tollSum, parking_fee: parkSum } : {}),
    };

    let failed = false;
    let failErr = null; // lỗi database đầu tiên, để báo đúng lý do (REQ-25)
    const fail = (error) => { failed = true; failErr = failErr || error; };
    let doneMsg = null;
    let warnMsg = null;
    if (!editing.id) {
      const ins = await supabase.from('orders').insert(payload).select('id, order_no').single();
      if (ins.error) fail(ins.error);
      else if (multi) {
        // Database tự cấp số hiệu 1, 2, 3... cho từng điểm trả theo đúng thứ tự gửi lên
        const s = await supabase.from('order_stops').insert(stops.map((st) => ({ ...st, order_id: ins.data.id }))).select('stop_no');
        if (s.error) {
          await supabase.from('orders').delete().eq('id', ins.data.id); // hoàn tác để không để lại đơn dở dang
          fail(s.error);
        } else {
          const codes = (s.data || []).map((x) => x.stop_no).sort((a, b) => a - b).map((n) => stopCode(ins.data.order_no, n));
          doneMsg = `Đã tạo ${orderCode(ins.data.order_no)} gồm ${codes.join(', ')}.`;
        }
      } else {
        doneMsg = `Đã tạo ${orderCode(ins.data.order_no)}.`;
      }
    } else if (!multi) {
      const up = await supabase.from('orders').update(payload).eq('id', editing.id).select('id');
      if (up.error) fail(up.error);
      else if (!up.data?.length) fail({ code: '42501' }); // bị chặn quyền: database không báo lỗi nhưng không sửa dòng nào
      if (!failed) doneMsg = `Đã lưu ${orderCode(editing.order_no)}.`;
    } else {
      // Giữ nguyên mã các điểm trả đã có (để không mất ảnh chứng từ gắn với điểm đó):
      // cập nhật điểm cũ, thêm điểm mới, cập nhật đơn, cuối cùng mới xoá các điểm đã bỏ.
      const withIds = stops.map((st, i) => ({ ...st, id: editing.stops[i].id }));
      for (const { id, ...fields } of withIds.filter((x) => x.id)) {
        const u = await supabase.from('order_stops').update(fields).eq('id', id).select('id');
        if (u.error || !u.data?.length) {
          fail(u.error || { code: '42501' });
          break;
        }
      }
      const fresh = withIds.filter((x) => !x.id).map(({ id, ...f }) => ({ ...f, order_id: editing.id }));
      let newCodes = [];
      if (!failed && fresh.length) {
        const s = await supabase.from('order_stops').insert(fresh).select('stop_no');
        if (s.error) fail(s.error);
        else newCodes = (s.data || []).map((x) => x.stop_no).sort((a, b) => a - b).map((n) => stopCode(editing.order_no, n));
      }
      if (!failed) {
        const up = await supabase.from('orders').update(payload).eq('id', editing.id).select('id');
        if (up.error || !up.data?.length) fail(up.error || { code: '42501' });
      }
      if (!failed) doneMsg = `Đã lưu ${orderCode(editing.order_no)}.${newCodes.length ? ` Điểm trả mới: ${newCodes.join(', ')}.` : ''}`;
      if (!failed) {
        const kept = withIds.map((x) => x.id).filter(Boolean);
        const removed = editing.oldStopIds.filter((id) => !kept.includes(id));
        if (removed.length) {
          const paths = await docFilePaths({ stopIds: removed });
          const d = await supabase.from('order_stops').delete().in('id', removed).select('id');
          if (d.error || (d.data || []).length < removed.length) {
            warnMsg = d.error?.code === '23503'
              ? `Đã lưu ${orderCode(editing.order_no)}, nhưng điểm trả đã bỏ đã có phiếu Thu nên chưa xoá được. Hãy sửa phiếu Thu trước.`
              : `Đã lưu ${orderCode(editing.order_no)}, nhưng chưa xoá được điểm trả đã bỏ. Vui lòng mở lại đơn và kiểm tra.`;
          } else {
            await removeDocPaths(paths);
          }
        }
      }
    }

    setBusy(false);
    if (failed) return setFormErr(saveErrorText(failErr));
    setEditing(null);
    if (warnMsg) setNotice({ ok: false, text: warnMsg });
    else if (creditWarn) setNotice({ ok: false, text: `${doneMsg} ${creditWarn}` });
    else if (doneMsg) setNotice({ ok: true, text: doneMsg });
    load();
  }

  async function remove(r) {
    if (!window.confirm(`Xoá đơn hàng ${orderCode(r.order_no)} và toàn bộ ảnh chứng từ của đơn? Thao tác này không thể hoàn tác.`)) return;
    const paths = await docFilePaths({ orderId: r.id });
    const { data, error } = await supabase.from('orders').delete().eq('id', r.id).select('id');
    if (error || !data?.length) {
      load();
      return window.alert(deleteErrorText(error));
    }
    await removeDocPaths(paths);
    load();
  }

  const multi = editing?.order_type === 'multi';
  const liveTotal = editing && multi ? editing.stops.reduce((a, st) => a + Number(st.fee || 0), 0) : 0;
  // Điểm lấy hàng: ô chọn giống ô Xe; chọn "Nhập điểm lấy hàng mới" để gõ địa chỉ khác rồi bấm + để lưu lại
  const pickupField = (label) => {
    const v = editing.pickup || '';
    const saved = pickups.includes(v);
    const typing = pickNew || !pickups.length;
    return (
      <div className="field">
        <label htmlFor="o-from">{label}</label>
        <div className="input-plus">
          {typing ? (
            <input
              id="o-from"
              value={v}
              autoFocus={pickNew}
              onChange={(e) => { setPickMsg(null); setField('pickup')(e); }}
              placeholder="Nhập địa chỉ lấy hàng mới"
              autoComplete="off"
            />
          ) : (
            <select
              id="o-from"
              value={v}
              onChange={(e) => {
                setPickMsg(null);
                if (e.target.value === '__new') { setPickNew(true); setEditing((s) => ({ ...s, pickup: '' })); }
                else setEditing((s) => ({ ...s, pickup: e.target.value }));
              }}
            >
              <option value="">— Chọn điểm lấy hàng —</option>
              {v && !saved && <option value={v}>{v} (chưa lưu)</option>}
              {pickups.map((x) => <option key={x} value={x}>{x}</option>)}
              <option value="__new">＋ Nhập điểm lấy hàng mới…</option>
            </select>
          )}
          <button
            type="button"
            className="btn btn-outline plus-btn"
            onClick={savePickup}
            disabled={!v.trim() || saved}
            aria-label="Lưu điểm lấy hàng này vào danh sách"
            title={saved ? 'Điểm này đã có trong danh sách' : 'Lưu điểm lấy hàng này vào danh sách'}
          >+</button>
        </div>
        {typing && pickups.length > 0 && (
          <button type="button" className="link-btn" onClick={() => { setPickNew(false); setPickMsg(null); setEditing((s) => ({ ...s, pickup: '' })); }}>
            ← Chọn từ danh sách điểm đã lưu
          </button>
        )}
        {pickMsg && <p className={pickMsg.ok ? 'ok-msg' : 'err'} role="status">{pickMsg.text}</p>}
      </div>
    );
  };

  const customerOptions = (
    <>
      <option value="">Chọn khách hàng</option>
      {customers.map((c) => <option key={c.id} value={c.id}>{customerCode(c.customer_no)} – {c.name} – {c.phone}</option>)}
    </>
  );

  return (
    <>
      <div className="staff-head">
        <h1 style={{ fontSize: '1.8rem', margin: 0 }}>Đơn hàng</h1>
        {addOrder && <button
          className="btn btn-primary"
          onClick={() => openEdit(null)}
          disabled={!customers.length}
          title={!customers.length ? 'Hãy thêm khách hàng trước' : undefined}
        >
          + Thêm đơn hàng
        </button>}
      </div>
      {!loading && !customers.length && <p className="muted">Cần có ít nhất một khách hàng trước khi tạo đơn hàng.</p>}

      <div className="toolbar">
        <input aria-label="Tìm kiếm" placeholder="Tìm theo mã đơn, khách, tuyến, biển số, tài xế..." value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Trạng thái đơn hàng" value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
          <option value="">Mọi trạng thái</option>
          <option value="incomplete">Chưa hoàn thành</option>
          <option value="done">Hoàn thành</option>
        </select>
        <select aria-label="Nhân viên kinh doanh phụ trách khách" value={fSales} onChange={(e) => setFSales(e.target.value)}>
          <option value="">Mọi nhân viên kinh doanh</option>
          {staffList.map((u) => <option key={u.user_id} value={u.user_id}>{u.name} – {roleLabel[u.role]}</option>)}
          <option value="none">Khách chưa giao cho ai</option>
        </select>
        <select aria-label="Tình trạng thu tiền" value={fPay} onChange={(e) => setFPay(e.target.value)}>
          <option value="">Mọi tình trạng thu</option>
          <option value="paid">Đã thu đủ</option>
          <option value="part">Thu một phần</option>
          <option value="none">Chưa thu</option>
          <option value="debt">Còn nợ (chưa thu hoặc thu thiếu)</option>
        </select>
        <span className="date-filter">Từ <DateInput aria-label="Ngày vận chuyển từ" value={fFrom} onChange={setFFrom} /></span>
        <span className="date-filter">Đến <DateInput aria-label="Ngày vận chuyển đến" value={fTo} onChange={setFTo} /></span>
        {anyFilter && <button type="button" className="btn btn-outline sm" onClick={clearFilters}>Xoá bộ lọc</button>}
      </div>
      {anyFilter && <p className="muted small" style={{ margin: '-4px 0 10px' }}>Đang lọc: {shown.length} / {rows.length} đơn hàng. Lọc thời gian theo ngày vận chuyển.</p>}

      {err && <p className="err" role="alert">{err}</p>}
      {notice && <p className={notice.ok ? 'ok-msg' : 'err'} role="status" style={{ marginBottom: 10 }}>{notice.text}</p>}
      <div className="table-wrap">
        <table className="fleet-table staff-table">
          <thead>
            <tr>
              <th>Mã</th><th>Khách hàng</th><th>Tuyến</th><th>Hàng</th><th>Xe / Tài xế</th><th>Ngày</th><th>Trạng thái</th>
              <th className="num">Cước</th><th aria-label="Thao tác"></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const isMulti = r.order_type === 'multi';
              const stops = sortedStops(r);
              return (
                <Fragment key={r.id}>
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
                          onClick={() => setDocsFor({ orderId: r.id, stopId: null, title: `Chứng từ giao hàng – ${orderCode(r.order_no)}` })}
                        >
                          Chứng từ ({photoCounts[`${r.id}|`] || 0})
                        </button>
                      )}
                      {editOrder && <span className="act-edit"><ViewBtn onClick={() => openEdit(r)} label={`Xem / sửa đơn ${orderCode(r.order_no)}`} /></span>}
                      {deleteOrder && <span className="act-del"><DeleteBtn onClick={() => remove(r)} label={`Xoá đơn ${orderCode(r.order_no)}`} /></span>}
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
                          onClick={() => setDocsFor({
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
            })}
            {!loading && !shown.length && <tr><td colSpan={9} className="muted">Chưa có đơn hàng nào.</td></tr>}
            {loading && <tr><td colSpan={9} className="muted">Đang tải...</td></tr>}
          </tbody>
          {shown.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={7}><strong>Tổng ({shown.length} đơn)</strong></td>
                <td className="num"><strong>{vnd(totalFee)}</strong></td>
                <td></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {docsFor && (
        <DeliveryDocs
          orderId={docsFor.orderId}
          stopId={docsFor.stopId}
          title={docsFor.title}
          onClose={() => setDocsFor(null)}
          onChanged={load}
        />
      )}

      {editing && (
        <Modal title={editing.id ? `Sửa đơn hàng ${orderCode(editing.order_no)}` : 'Thêm đơn hàng'} onClose={() => setEditing(null)}>
          <form className="form" onSubmit={save} noValidate>
            <div>
              <p style={{ margin: '0 0 6px', fontWeight: 600 }}>Kiểu đơn hàng</p>
              {editing.id ? (
                <p style={{ margin: 0 }}><span className="tag">{multi ? 'Trả hàng nhiều điểm' : 'Trả hàng 1 điểm'}</span></p>
              ) : (
                <div className="seg" role="radiogroup" aria-label="Kiểu đơn hàng">
                  {[['single', 'Trả hàng 1 điểm'], ['multi', 'Trả hàng nhiều điểm']].map(([v, label]) => (
                    <button
                      type="button"
                      key={v}
                      role="radio"
                      aria-checked={editing.order_type === v}
                      className={editing.order_type === v ? 'on' : ''}
                      onClick={() => setEditing((s) => ({ ...s, order_type: v }))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!multi && (
              <div className="field">
                <label htmlFor="o-cus">Khách hàng *</label>
                <select id="o-cus" value={editing.customer_id} onChange={setField('customer_id')}>{customerOptions}</select>
              </div>
            )}

            {multi ? (
              pickupField('Điểm lấy hàng (chung cho cả đơn) *')
            ) : (
              <div className="grid-2">
                {pickupField('Điểm lấy hàng *')}
                <div className="field"><label htmlFor="o-to">Điểm đến *</label><input id="o-to" value={editing.delivery} onChange={setField('delivery')} /></div>
              </div>
            )}

            {!multi && (
              <div className="grid-2">
                <div className="field"><label htmlFor="o-cargo">Loại hàng</label><input id="o-cargo" value={editing.cargo || ''} onChange={setField('cargo')} /></div>
                <div className="field"><label htmlFor="o-weight">Khối lượng</label><input id="o-weight" value={editing.weight || ''} onChange={setField('weight')} placeholder="VD: 3 tấn, 10 khối" /></div>
              </div>
            )}

            <div className="grid-2">
              <div className="field">
                <label htmlFor="o-plate">Xe (biển số – tải trọng)</label>
                <select id="o-plate" value={editing.plate || ''} onChange={setField('plate')}>
                  <option value="">Chưa chọn</option>
                  {editing.plate && !vehicles.some((x) => x.plate === editing.plate) && <option value={editing.plate}>{editing.plate}</option>}
                  {vehicles.map((x) => (
                    <option key={x.plate} value={x.plate}>
                      {x.plate}{x.payload_tons != null ? ` – ${Number(x.payload_tons)} tấn` : ''}{x.volume_cbm != null ? ` (${Number(x.volume_cbm)} CBM)` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="o-driver">Tài xế</label>
                <select id="o-driver" value={editing.driver || ''} onChange={setField('driver')}>
                  <option value="">Chưa chọn</option>
                  {editing.driver && !drivers.includes(editing.driver) && <option value={editing.driver}>{editing.driver}</option>}
                  {drivers.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            </div>

            {multi ? (
              <div className="field"><label htmlFor="o-date">Ngày vận chuyển *</label><DateInput id="o-date" value={editing.ship_date || ''} onChange={(v) => setEditing((s) => ({ ...s, ship_date: v }))} /></div>
            ) : (
              <div className="grid-2">
                <div className="field"><label htmlFor="o-date">Ngày vận chuyển *</label><DateInput id="o-date" value={editing.ship_date || ''} onChange={(v) => setEditing((s) => ({ ...s, ship_date: v }))} /></div>
                <div className="field"><label htmlFor="o-fee">Cước phí (đồng) *</label><MoneyInput id="o-fee" value={editing.fee} onChange={(v) => setEditing((s) => ({ ...s, fee: v }))} placeholder="VD: 3,500,000" /></div>
              </div>
            )}

            {!multi && (
              <div className="fee-row">
                <span className="label-like">Phí phát sinh tại điểm trả</span>
                <FeePopup idPrefix="o-toll" label="Phí cầu đường" value={editing.toll_fee} onChange={(v) => setEditing((s) => ({ ...s, toll_fee: v }))} />
                <FeePopup idPrefix="o-park" label="Phí bến bãi" value={editing.parking_fee} onChange={(v) => setEditing((s) => ({ ...s, parking_fee: v }))} />
              </div>
            )}

            {multi && (
              <>
                <div className="stops-head">
                  <h3 style={{ margin: 0 }}>Các điểm trả hàng ({editing.stops.length})</h3>
                </div>
                {editing.stops.map((st, i) => (
                  <fieldset className="stop-card" key={i}>
                    <legend>
                      Điểm trả #{i + 1}
                      {editing.id && st.stop_no ? <span className="stop-code">{stopCode(editing.order_no, st.stop_no)}</span> : <span className="muted small"> · mã đơn con cấp khi lưu</span>}
                    </legend>
                    <div className="field">
                      <label htmlFor={`s-cus-${i}`}>Khách hàng *</label>
                      <select id={`s-cus-${i}`} value={st.customer_id} onChange={setStop(i, 'customer_id')}>{customerOptions}</select>
                    </div>
                    <div className="field">
                      <label htmlFor={`s-addr-${i}`}>Địa chỉ trả hàng *</label>
                      <input id={`s-addr-${i}`} value={st.address} onChange={setStop(i, 'address')} />
                    </div>
                    <div className="grid-3" style={{ gap: 12 }}>
                      <div className="field"><label htmlFor={`s-cargo-${i}`}>Loại hàng</label><input id={`s-cargo-${i}`} value={st.cargo} onChange={setStop(i, 'cargo')} /></div>
                      <div className="field"><label htmlFor={`s-w-${i}`}>Khối lượng</label><input id={`s-w-${i}`} value={st.weight} onChange={setStop(i, 'weight')} placeholder="VD: 2 tấn" /></div>
                      <div className="field"><label htmlFor={`s-fee-${i}`}>Cước phí (đồng) *</label><MoneyInput id={`s-fee-${i}`} value={st.fee} onChange={setStopVal(i, 'fee')} placeholder="VD: 3,500,000" /></div>
                    </div>
                    <div className="fee-row">
                      <span className="label-like">Phí phát sinh tại điểm này</span>
                      <FeePopup idPrefix={`s-toll-${i}`} label="Phí cầu đường" value={st.toll_fee} onChange={setStopVal(i, 'toll_fee')} />
                      <FeePopup idPrefix={`s-park-${i}`} label="Phí bến bãi" value={st.parking_fee} onChange={setStopVal(i, 'parking_fee')} />
                    </div>
                    {editing.stops.length > 1 && (
                      <button type="button" className="btn btn-danger sm" style={{ justifySelf: 'start' }} onClick={() => removeStop(i)}>
                        Xoá điểm này
                      </button>
                    )}
                  </fieldset>
                ))}
                <button type="button" className="btn btn-outline" onClick={addStop}>+ Thêm điểm</button>
                <p style={{ margin: 0 }}>Tổng cước cả đơn: <strong>{vnd(liveTotal)}</strong></p>
              </>
            )}

            {formErr && <p className="err" role="alert">{formErr}</p>}
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={() => setEditing(null)}>Huỷ</button>
              <button className="btn btn-primary" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
