// Thu tiền theo từng đơn con (docs/spec/thu-tien.md). Hàm thuần, test ở tests/collectionLines.test.js.
import { orderCode, stopCode } from './codes';

// Cộng tiền đã thu theo đơn con (stop_id) và theo đơn (order_id).
// items: khoản Thu { order_id, stop_id, amount, collection_id }. skipCollectionId: bỏ qua phiếu đang sửa.
export function sumPaid(items, skipCollectionId = null) {
  const byStop = {};
  const byOrder = {}; // tổng mọi khoản Thu của đơn (cả đơn con)
  const byOrderOnly = {}; // khoản Thu không gắn đơn con (đơn 1 điểm)
  for (const i of items || []) {
    if (skipCollectionId && i.collection_id === skipCollectionId) continue;
    const a = Number(i.amount || 0);
    byOrder[i.order_id] = (byOrder[i.order_id] || 0) + a;
    if (i.stop_id) byStop[i.stop_id] = (byStop[i.stop_id] || 0) + a;
    else byOrderOnly[i.order_id] = (byOrderOnly[i.order_id] || 0) + a;
  }
  return { byStop, byOrder, byOrderOnly };
}

// Danh sách dòng để gắn Thu / xem công nợ của MỘT khách: đơn 1 điểm = 1 dòng; đơn nhiều điểm = mỗi đơn con của khách 1 dòng.
// orders: đơn liên quan tới khách, kèm order_stops(id, customer_id, address, fee, stop_no).
// Trả mỗi dòng: { key, id (đơn), stop_id, order_no, code, parent, multi, ship_date, route, fee, paid, debt, remaining }.
// key = stop_id (đơn con) hoặc id đơn (đơn 1 điểm): dùng làm khoá khi chọn dòng.
export function customerLines(orders, customerId, items, skipCollectionId = null) {
  const { byStop, byOrderOnly } = sumPaid(items, skipCollectionId);
  const rows = [];
  for (const o of orders || []) {
    const base = { id: o.id, order_no: o.order_no, parent: orderCode(o.order_no), ship_date: o.ship_date };
    if (o.order_type === 'multi') {
      const mine = (o.order_stops || []).filter((s) => s.customer_id === customerId).sort((a, b) => a.stop_no - b.stop_no);
      for (const s of mine) {
        rows.push(line({ ...base, key: s.id, stop_id: s.id, multi: true, code: stopCode(o.order_no, s.stop_no), route: `${o.pickup} → ${s.address}`, fee: Number(s.fee || 0), paid: byStop[s.id] || 0 }));
      }
    } else if (o.customer_id === customerId) {
      rows.push(line({ ...base, key: o.id, stop_id: null, multi: false, code: orderCode(o.order_no), route: `${o.pickup} → ${o.delivery}`, fee: Number(o.fee || 0), paid: byOrderOnly[o.id] || 0 }));
    }
  }
  return rows;
}

const line = (r) => ({ ...r, debt: r.fee - r.paid, remaining: Math.max(0, r.fee - r.paid) });

// Khoản Thu gửi lên database từ các dòng đã chọn. sel: { [key]: 'số tiền' }.
// Trả { items } hoặc { error } (câu báo lỗi tiếng Việt).
export function buildItems(rows, sel) {
  const items = [];
  for (const r of rows) {
    if (sel[r.key] === undefined) continue;
    const a = Number(sel[r.key] || 0);
    if (!(a > 0)) return { error: `Đơn ${r.code}: vui lòng nhập số tiền thu.` };
    if (a > r.remaining) return { error: `Đơn ${r.code}: số tiền thu vượt quá số còn thiếu (${r.remaining.toLocaleString('vi-VN')} đ).` };
    items.push({ order_id: r.id, stop_id: r.stop_id, amount: a });
  }
  return { items };
}

// Chọn sẵn các dòng của phiếu đang sửa: khoản Thu có đơn con thì khớp theo đơn con, không thì theo đơn.
export function preselect(rows, editItems) {
  const keys = new Set(rows.map((r) => r.key));
  const pre = {};
  for (const i of editItems || []) {
    const k = i.stop_id || i.order_id;
    if (keys.has(k)) pre[k] = String(Number(pre[k] || 0) + Number(i.amount));
  }
  return pre;
}
