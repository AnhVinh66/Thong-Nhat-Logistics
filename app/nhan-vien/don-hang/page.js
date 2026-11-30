'use client';

// Trang Đơn hàng (docs/spec/don-hang.md): tải dữ liệu, tìm kiếm, bộ lọc, bảng đơn, xoá đơn.
// Cửa sổ Thêm / Sửa đơn: OrderForm.js. Dòng đơn trong bảng: OrderRows.js.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, vnd, orderCode, stopCode, cusName, displayLogin } from '../../../lib/supabase';
import { roleLabel, useRole } from '../../../components/staff/Role';
import { drivers as defaultDrivers } from '../../../lib/site';
import DateInput from '../../../components/DateInput';
import DeliveryDocs, { docFilePaths, removeDocPaths } from '../../../components/staff/DeliveryDocs';
import { matchesText, deleteErrorText } from '../../../lib/orderForm';
import { sumPaid } from '../../../lib/collectionLines';
import OrderRows, { sortedStops } from './OrderRows';
import OrderForm from './OrderForm';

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
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [formRow, setFormRow] = useState(undefined); // undefined = đóng form; null = thêm đơn mới; đơn = sửa đơn đó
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
    if (addOrder) setFormRow(null); // vai trò không được thêm đơn (Kế toán) thì không mở form
    window.history.replaceState(null, '', window.location.pathname);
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

  return (
    <>
      <div className="staff-head">
        <h1 style={{ fontSize: '1.8rem', margin: 0 }}>Đơn hàng</h1>
        {addOrder && <button
          className="btn btn-primary"
          onClick={() => setFormRow(null)}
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
            {shown.map((r) => (
              <OrderRows
                key={r.id}
                r={r}
                paid={paid}
                photoCounts={photoCounts}
                editOrder={editOrder}
                deleteOrder={deleteOrder}
                onEdit={setFormRow}
                onDelete={remove}
                onDocs={setDocsFor}
              />
            ))}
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

      {formRow !== undefined && (
        <OrderForm
          key={formRow?.id || 'new'}
          row={formRow}
          customers={customers}
          vehicles={vehicles}
          pickups={pickups}
          setPickups={setPickups}
          drivers={drivers}
          paid={paid}
          photoCounts={photoCounts}
          onClose={() => setFormRow(undefined)}
          onSaved={(n) => {
            setFormRow(undefined);
            if (n) setNotice(n);
            load();
          }}
        />
      )}
    </>
  );
}
