// REQ-07 (giai đoạn 4): phân quyền trong database (RLS + trigger) theo 5 vai trò, chạy trên Postgres tạm.
// Đối chiếu: supabase/roles.sql (bảng phân quyền đầu file), docs/spec/don-hang.md REQ-01..04,
// docs/spec/chi-tien.md REQ-02..06, REQ-23, docs/spec/ngan-hang.md REQ-01..03, REQ-20, REQ-25, docs/adr/0006.
// Dữ liệu đều là dữ liệu giả.
import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, as, makeUser, errorOf } from './pg.js';

let db;
const u = {};
const id = {};

// Chạy câu lệnh với quyền chủ database (bỏ qua RLS) nhưng auth.uid() = Admin, để các trigger ghi đúng người tạo
async function setup(sql, params) {
  await db.exec(`select set_config('test.uid', '${u.admin}', false)`);
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec(`select set_config('test.uid', '', false)`);
  }
}
const q = async (who, sql, params) => as(db, who, async () => (await db.query(sql, params)));
const rows = async (who, sql, params) => (await q(who, sql, params)).rows;
const count = async (who, table, where = 'true') => (await rows(who, `select count(*)::int n from public.${table} where ${where}`))[0].n;

beforeAll(async () => {
  db = await freshDb();
  u.admin = await makeUser(db, { role: 'staff', name: 'Admin Test' });
  u.sales1 = await makeUser(db, { role: 'sales', name: 'Kinh Doanh Mot' });
  u.sales2 = await makeUser(db, { role: 'sales', name: 'Kinh Doanh Hai' });
  u.acc = await makeUser(db, { role: 'accountant', name: 'Ke Toan' });
  u.disp = await makeUser(db, { role: 'dispatcher', name: 'Dieu Phoi' });
  u.drvA = await makeUser(db, { role: 'driver', name: 'Lai Xe A', driverName: 'Tài xế A' });
  u.drvB = await makeUser(db, { role: 'driver', name: 'Lai Xe B', driverName: 'Tài xế B' });

  [{ id: id.veh }] = await setup(`insert into public.vehicles (plate) values ('99X-000.01') returning id`);
  [{ id: id.c1 }] = await setup(`insert into public.customers (name, phone, sales_user_id) values ('Khách của KD1', '0900000001', $1) returning id`, [u.sales1]);
  [{ id: id.c2 }] = await setup(`insert into public.customers (name, phone, sales_user_id) values ('Khách của KD2', '0900000002', $1) returning id`, [u.sales2]);
  const order = `insert into public.orders (customer_id, pickup, delivery, plate, driver, ship_date, fee) values ($1, 'Hà Nội', 'Hải Phòng', '99X-000.01', $2, current_date, 1000000) returning id`;
  [{ id: id.o1 }] = await setup(order, [id.c1, 'Tài xế A']);
  [{ id: id.o2 }] = await setup(order, [id.c2, 'Tài xế B']);
  [{ id: id.col1 }] = await setup(`insert into public.collections (customer_id, amount, method, collected_on) values ($1, 100000, 'cash', current_date) returning id`, [id.c1]);
  [{ id: id.col2 }] = await setup(`insert into public.collections (customer_id, amount, method, collected_on) values ($1, 100000, 'cash', current_date) returning id`, [id.c2]);
  [{ id: id.bank }] = await setup(`insert into public.bank_accounts (bank_name, account_number, account_name) values ('VCB', '0011223344', 'CTY TEST') returning id`);
  await setup(`insert into public.bank_transactions (bank_account_id, txn_time, amount, description, source_file) values ($1, now(), 500000, 'CK test', 'test.xlsx')`, [id.bank]);
}, 120_000);

describe('Khách hàng và đơn hàng', () => {
  it('Kinh doanh chỉ thấy khách và đơn của mình', async () => {
    expect((await rows(u.sales1, `select id from public.customers`)).map((r) => r.id)).toEqual([id.c1]);
    expect((await rows(u.sales1, `select id from public.orders`)).map((r) => r.id)).toEqual([id.o1]);
    expect((await rows(u.sales2, `select id from public.orders`)).map((r) => r.id)).toEqual([id.o2]);
  });

  it('Admin, Kế toán, Điều phối thấy mọi khách và đơn', async () => {
    for (const who of [u.admin, u.acc, u.disp]) {
      expect(await count(who, 'customers')).toBe(2);
      expect(await count(who, 'orders')).toBe(2);
    }
  });

  it('Lái xe chỉ thấy chuyến (đơn) và khách của chuyến mình', async () => {
    expect((await rows(u.drvA, `select id from public.orders`)).map((r) => r.id)).toEqual([id.o1]);
    expect((await rows(u.drvB, `select id from public.orders`)).map((r) => r.id)).toEqual([id.o2]);
    expect((await rows(u.drvA, `select id from public.customers`)).map((r) => r.id)).toEqual([id.c1]);
  });

  it('Chưa đăng nhập không thấy gì', async () => {
    expect(await count(null, 'customers')).toBe(0);
    expect(await count(null, 'orders')).toBe(0);
  });

  const newOrder = (c) => `insert into public.orders (customer_id, pickup, delivery, plate, ship_date, fee) values ('${c}', 'A', 'B', '99X-000.01', current_date, 500000)`;

  it('Thêm đơn: Điều phối được; Kinh doanh chỉ cho khách mình; Kế toán, Lái xe không được (spec Đơn hàng REQ-03)', async () => {
    expect(await errorOf(() => q(u.disp, newOrder(id.c2)))).toBeNull();
    expect(await errorOf(() => q(u.sales1, newOrder(id.c1)))).toBeNull();
    expect((await errorOf(() => q(u.sales1, newOrder(id.c2))))?.code).toBe('42501');
    expect((await errorOf(() => q(u.acc, newOrder(id.c1))))?.code).toBe('42501');
    expect((await errorOf(() => q(u.drvA, newOrder(id.c1))))?.code).toBe('42501');
  });

  it('Sửa đơn: chỉ Admin, Điều phối (spec Đơn hàng REQ-04)', async () => {
    expect((await q(u.disp, `update public.orders set delivery = 'Hải Dương' where id = $1`, [id.o1])).affectedRows).toBe(1);
    expect((await q(u.acc, `update public.orders set delivery = 'X' where id = $1`, [id.o1])).affectedRows).toBe(0);
    expect((await q(u.sales1, `update public.orders set delivery = 'X' where id = $1`, [id.o1])).affectedRows).toBe(0);
    expect((await q(u.drvA, `update public.orders set delivery = 'X' where id = $1`, [id.o1])).affectedRows).toBe(0);
  });

  it('Xoá đơn: chỉ Admin (spec Đơn hàng REQ-04)', async () => {
    for (const who of [u.disp, u.acc, u.sales1]) {
      expect((await q(who, `delete from public.orders where id = $1`, [id.o2])).affectedRows).toBe(0);
    }
    expect(await count(u.admin, 'orders', `id = '${id.o2}'`)).toBe(1);
  });
});

describe('Thu tiền', () => {
  it('Kinh doanh chỉ thấy phiếu Thu của khách mình; Lái xe không thấy', async () => {
    expect((await rows(u.sales1, `select id from public.collections`)).map((r) => r.id)).toEqual([id.col1]);
    expect(await count(u.drvA, 'collections')).toBe(0);
    expect(await count(u.acc, 'collections')).toBe(2);
  });

  it('Chỉ Admin sửa / xoá phiếu Thu', async () => {
    for (const who of [u.acc, u.disp, u.sales1]) {
      expect((await q(who, `update public.collections set content = 'x' where id = $1`, [id.col1])).affectedRows).toBe(0);
      expect((await q(who, `delete from public.collections where id = $1`, [id.col1])).affectedRows).toBe(0);
    }
  });
});

describe('Chi tiền', () => {
  const add = (who, amount) =>
    q(who, `insert into public.expenses (type, amount, method, content, created_by_name) values ('other', $1, 'cash', 'chi test', 'x') returning id`, [amount]).then((r) => r.rows[0].id);

  it('Điều phối, Kinh doanh chỉ thấy phiếu mình lập; Admin, Kế toán thấy hết; Lái xe không lập được', async () => {
    id.eDisp = await add(u.disp, 500000);
    id.eSales = await add(u.sales1, 300000);
    expect((await rows(u.disp, `select id from public.expenses`)).map((r) => r.id)).toEqual([id.eDisp]);
    expect((await rows(u.sales1, `select id from public.expenses`)).map((r) => r.id)).toEqual([id.eSales]);
    expect(await count(u.acc, 'expenses')).toBeGreaterThanOrEqual(2);
    expect((await errorOf(() => add(u.drvA, 1000)))?.code).toBe('42501');
  });

  it('Không lập được phiếu đứng tên người khác', async () => {
    const e = await errorOf(() => q(u.disp, `insert into public.expenses (type, amount, method, content, created_by) values ('other', 1000, 'cash', 'x', $1)`, [u.acc]));
    expect(e?.code).toBe('42501');
  });

  it('Kế toán duyệt phiếu dưới hạn mức của người khác: được', async () => {
    expect(await errorOf(() => q(u.acc, `update public.expenses set status = 'approved' where id = $1`, [id.eDisp]))).toBeNull();
  });

  it('Kế toán không tự duyệt phiếu mình lập (spec Chi tiền REQ-05)', async () => {
    const mine = await add(u.acc, 100000);
    const e = await errorOf(() => q(u.acc, `update public.expenses set status = 'approved' where id = $1`, [mine]));
    expect(e?.message).toMatch(/tự duyệt/);
  });

  it('Kế toán không duyệt phiếu từ hạn mức trở lên; Admin duyệt được (spec Chi tiền REQ-05)', async () => {
    const big = await add(u.disp, 2_000_000);
    const e = await errorOf(() => q(u.acc, `update public.expenses set status = 'approved' where id = $1`, [big]));
    expect(e?.message).toMatch(/Admin duyệt/);
    expect(await errorOf(() => q(u.admin, `update public.expenses set status = 'approved' where id = $1`, [big]))).toBeNull();
  });

  it('Phiếu đã duyệt không sửa được số tiền (spec Chi tiền REQ-12)', async () => {
    const e = await errorOf(() => q(u.acc, `update public.expenses set amount = 1 where id = $1`, [id.eDisp]));
    expect(e?.message).toMatch(/không sửa được/);
  });

  it('Điều phối không duyệt được phiếu của chính mình', async () => {
    const own = await add(u.disp, 1000);
    await errorOf(() => q(u.disp, `update public.expenses set status = 'approved' where id = $1`, [own])); // bị chặn: báo lỗi hoặc 0 dòng
    expect((await rows(u.admin, `select status from public.expenses where id = $1`, [own]))[0].status).toBe('pending');
  });
});

describe('Ngân hàng', () => {
  it('Chỉ Admin, Kế toán xem sao kê; mọi vai trò văn phòng xem danh sách tài khoản', async () => {
    expect(await count(u.acc, 'bank_transactions')).toBe(1);
    expect(await count(u.admin, 'bank_transactions')).toBe(1);
    for (const who of [u.disp, u.sales1, u.drvA]) expect(await count(who, 'bank_transactions')).toBe(0);
    for (const who of [u.disp, u.sales1]) expect(await count(who, 'bank_accounts')).toBe(1);
    expect(await count(u.drvA, 'bank_accounts')).toBe(0);
  });

  it('Không ai sửa được số tiền sao kê, không ai xoá được sao kê (spec Ngân hàng REQ-20, REQ-25)', async () => {
    const e = await errorOf(() => q(u.admin, `update public.bank_transactions set amount = 1`));
    expect(e?.message).toMatch(/không sửa được/);
    expect((await q(u.admin, `delete from public.bank_transactions`)).affectedRows).toBe(0);
    expect(await count(u.admin, 'bank_transactions')).toBe(1);
  });

  it('Không xoá được tài khoản ngân hàng đang có giao dịch (spec Ngân hàng REQ-06)', async () => {
    const e = await errorOf(() => q(u.admin, `delete from public.bank_accounts where id = $1`, [id.bank]));
    expect(e?.message).toMatch(/không xoá được/);
  });
});

describe('Nhật ký thao tác và khoá sổ', () => {
  it('Thao tác được ghi nhật ký; chỉ Admin đọc được', async () => {
    expect(await count(u.admin, 'audit_log')).toBeGreaterThan(0);
    for (const who of [u.acc, u.disp, u.sales1, u.drvA]) expect(await count(who, 'audit_log')).toBe(0);
  });

  it('Không ai thêm / sửa / xoá được nhật ký, kể cả Admin (docs/adr/0006)', async () => {
    expect((await errorOf(() => q(u.admin, `insert into public.audit_log (tbl, action) values ('x', 'insert')`)))?.code).toBe('42501');
    expect((await q(u.admin, `update public.audit_log set tbl = 'x'`)).affectedRows).toBe(0);
    expect((await q(u.admin, `delete from public.audit_log`)).affectedRows).toBe(0);
  });

  it('Chỉ Admin khoá sổ; tháng đã khoá thì không sửa được số tiền phiếu chi (spec Chi tiền REQ-23)', async () => {
    const month = `date_trunc('month', current_date)::date`;
    expect((await errorOf(() => q(u.acc, `insert into public.period_locks (month) values (${month})`)))?.code).toBe('42501');
    expect(await errorOf(() => q(u.admin, `insert into public.period_locks (month) values (${month})`))).toBeNull();
    const pending = (await rows(u.acc, `select id from public.expenses where status = 'pending' limit 1`))[0].id;
    const e = await errorOf(() => q(u.acc, `update public.expenses set amount = 12345 where id = $1`, [pending]));
    expect(e?.message).toMatch(/khoá sổ/);
  });
});
