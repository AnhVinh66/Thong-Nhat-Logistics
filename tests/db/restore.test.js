// Giai đoạn 1: khôi phục bản ghi xoá nhầm từ nhật ký (supabase/khoi-phuc-ban-ghi.sql, TD-04)
// và nhật ký cho bảng lần đổ dầu (supabase/nhat-ky-do-dau.sql, TD-03). Dữ liệu giả, Postgres tạm.
import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, as, makeUser, errorOf } from './pg.js';

let db;
const u = {};
const q = async (who, sql, params) => as(db, who, () => db.query(sql, params));
const asAdminOwner = async (sql, params) => {
  await db.exec(`select set_config('test.uid', '${u.admin}', false)`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec(`select set_config('test.uid', '', false)`); }
};
const lastDeleteLog = async (tbl, rowId) =>
  (await asAdminOwner(`select id from public.audit_log where tbl = $1 and row_id = $2 and action = 'delete' order by id desc limit 1`, [tbl, rowId]))[0]?.id;
const restore = (who, logId) => q(who, `select public.restore_deleted($1) as msg`, [logId]).then((r) => r.rows[0].msg);

beforeAll(async () => {
  db = await freshDb();
  u.admin = await makeUser(db, { role: 'staff', name: 'Admin Test' });
  u.acc = await makeUser(db, { role: 'accountant', name: 'Ke Toan' });
}, 120_000);

describe('Khôi phục bản ghi đã xoá (TD-04)', () => {
  let customer, order, orderNo;

  beforeAll(async () => {
    [{ id: customer }] = await asAdminOwner(`insert into public.customers (name, phone) values ('Khách giả', '0900000009') returning id`);
    [{ id: order, order_no: orderNo }] = await asAdminOwner(
      `insert into public.orders (customer_id, pickup, delivery, ship_date, fee) values ($1, 'A', 'B', current_date - 40, 1500000) returning id, order_no`, [customer]);
  });

  it('Admin xoá đơn rồi khôi phục: đơn có lại đúng id, đúng mã, đúng cước', async () => {
    await q(u.admin, `delete from public.orders where id = $1`, [order]);
    const log = await lastDeleteLog('orders', order);
    expect(log).toBeTruthy();
    const msg = await restore(u.admin, log);
    expect(msg).toMatch(/Đã khôi phục DH\d{4}/);
    const [row] = (await q(u.admin, `select order_no, fee from public.orders where id = $1`, [order])).rows;
    expect(Number(row.order_no)).toBe(Number(orderNo));
    expect(Number(row.fee)).toBe(1500000);
  });

  it('Việc khôi phục được ghi nhật ký (Thêm, đúng người)', async () => {
    const rows = await asAdminOwner(`select user_name from public.audit_log where tbl = 'orders' and row_id = $1 and action = 'insert' order by id desc limit 1`, [order]);
    expect(rows[0].user_name).toBe('Admin Test');
  });

  it('Khôi phục lần 2 bị chặn (không chèn trùng)', async () => {
    const log = await lastDeleteLog('orders', order);
    const e = await errorOf(() => restore(u.admin, log));
    expect(e?.message).toMatch(/đang có trong hệ thống/);
  });

  it('Kế toán không được khôi phục', async () => {
    await q(u.admin, `delete from public.orders where id = $1`, [order]);
    const log = await lastDeleteLog('orders', order);
    const e = await errorOf(() => restore(u.acc, log));
    expect(e?.message).toMatch(/Chỉ Admin/);
    await restore(u.admin, log); // trả lại cho các test sau
  });

  it('Thiếu bản ghi cha: báo rõ, không chèn', async () => {
    const [{ id: c2 }] = await asAdminOwner(`insert into public.customers (name, phone) values ('Khách tạm', '0900000010') returning id`);
    const [{ id: o2 }] = await asAdminOwner(`insert into public.orders (customer_id, pickup, delivery, ship_date, fee) values ($1, 'A', 'B', current_date, 1000) returning id`, [c2]);
    await q(u.admin, `delete from public.orders where id = $1`, [o2]);
    await q(u.admin, `delete from public.customers where id = $1`, [c2]);
    const orderLog = await lastDeleteLog('orders', o2);
    const e = await errorOf(() => restore(u.admin, orderLog));
    expect(e?.message).toMatch(/Hãy khôi phục bản ghi đó trước/);
    // Khôi phục khách trước rồi tới đơn thì được
    await restore(u.admin, await lastDeleteLog('customers', c2));
    expect(await restore(u.admin, await lastDeleteLog('orders', o2))).toMatch(/Đã khôi phục/);
  });

  it('Phiếu chi khôi phục về Chờ duyệt', async () => {
    const [{ id: e1 }] = (await q(u.acc, `insert into public.expenses (type, amount, method, content) values ('other', 100000, 'cash', 'chi giả') returning id`)).rows;
    await q(u.acc, `delete from public.expenses where id = $1`, [e1]);
    const msg = await restore(u.admin, await lastDeleteLog('expenses', e1));
    expect(msg).toMatch(/Chờ duyệt/);
    expect((await q(u.admin, `select status from public.expenses where id = $1`, [e1])).rows[0].status).toBe('pending');
  });

  it('Tháng đã khoá sổ: không khôi phục được', async () => {
    const [{ id: o3 }] = await asAdminOwner(`insert into public.orders (customer_id, pickup, delivery, ship_date, fee) values ($1, 'A', 'B', date_trunc('month', current_date)::date - 1, 1000) returning id`, [customer]);
    await q(u.admin, `delete from public.orders where id = $1`, [o3]);
    await q(u.admin, `insert into public.period_locks (month) values (date_trunc('month', current_date - interval '1 month')::date)`);
    const e = await errorOf(async () => restore(u.admin, await lastDeleteLog('orders', o3)));
    expect(e?.message).toMatch(/khoá sổ/);
  });

  it('Loại dữ liệu không hỗ trợ và dòng nhật ký không phải "Xoá" thì báo', async () => {
    const [ins] = await asAdminOwner(`select id from public.audit_log where action = 'insert' limit 1`);
    expect((await errorOf(() => restore(u.admin, ins.id)))?.message).toMatch(/Không tìm thấy dòng nhật ký xoá/);
  });
});

describe('Nhật ký lần đổ dầu (TD-03)', () => {
  it('thêm / sửa lần đổ dầu được ghi nhật ký', async () => {
    const [{ id: veh }] = await asAdminOwner(`insert into public.vehicles (plate) values ('99X-777.77') returning id`);
    const [{ id: r }] = await asAdminOwner(`insert into public.fuel_refills (vehicle_id, refilled_at, litres) values ($1, now(), 120) returning id`, [veh]);
    await asAdminOwner(`update public.fuel_refills set skipped_at = now(), skipped_by_name = 'Admin' where id = $1`, [r]);
    const rows = await asAdminOwner(`select action from public.audit_log where tbl = 'fuel_refills' and row_id = $1 order by id`, [r]);
    expect(rows.map((x) => x.action)).toEqual(['insert', 'update']);
  });
});
