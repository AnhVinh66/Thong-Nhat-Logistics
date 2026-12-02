// Các truy vấn đo hiệu năng (scripts/perf/queries.mjs) phải chạy được trên cấu trúc database hiện tại,
// với quyền Admin (có RLS, thấy toàn bộ dữ liệu) — để workflow đo trên database thật không hỏng vì sai tên bảng / cột.
import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, as, makeUser } from './pg.js';
import { QUERIES } from '../../scripts/perf/queries.mjs';

let db;
let admin;
beforeAll(async () => {
  db = await freshDb();
  admin = await makeUser(db, { role: 'staff', name: 'Admin Test' });
}, 120_000);

describe('truy vấn đo hiệu năng', () => {
  it('có mục tiêu thời gian và mã không trùng', () => {
    expect(new Set(QUERIES.map((x) => x.id)).size).toBe(QUERIES.length);
    for (const x of QUERIES) expect(x.target).toBeGreaterThan(0);
  });

  for (const x of QUERIES) {
    it(`${x.id}: EXPLAIN ANALYZE chạy được với quyền Admin`, async () => {
      const r = await as(db, admin, () => db.query(`explain (analyze, format json) ${x.sql}`));
      const plan = r.rows[0]['QUERY PLAN'];
      expect(plan[0]['Execution Time']).toBeTypeOf('number');
    });
  }
});
