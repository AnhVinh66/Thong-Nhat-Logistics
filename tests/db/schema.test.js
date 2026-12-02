// REQ-08 (giai đoạn 4): supabase/schema.sql phải nạp được trọn vẹn vào một database trống,
// mọi bảng bật RLS, và chạy lại lần 2 vẫn an toàn (các file SQL của dự án đều phải chạy lại được).
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { freshDb, schemaSql } from './pg.js';

const SQL_DIR = path.resolve(import.meta.dirname, '..', '..', 'supabase');

describe('supabase/schema.sql', () => {
  let db;
  beforeAll(async () => {
    db = await freshDb();
  }, 120_000);

  it('nạp được trọn vẹn vào database trống', async () => {
    const { rows } = await db.query(`select count(*)::int n from pg_tables where schemaname = 'public'`);
    expect(rows[0].n).toBeGreaterThanOrEqual(30);
  });

  it('mọi bảng public đều bật RLS', async () => {
    const { rows } = await db.query(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity order by 1`);
    expect(rows.map((r) => r.tablename)).toEqual([]);
  });

  it('mọi bảng public đều có ít nhất một policy', async () => {
    const { rows } = await db.query(`
      select t.tablename from pg_tables t
      where t.schemaname = 'public' and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename)
      order by 1`);
    expect(rows.map((r) => r.tablename)).toEqual([]);
  });

  // TD-32: trước đây chạy lại báo lỗi view bank_transactions_v ("cannot drop columns from view").
  it('chạy lại lần 2 vẫn không lỗi (TD-32)', async () => {
    await expect(db.exec(schemaSql())).resolves.toBeDefined();
  }, 120_000);

  it('chạy lại riêng bank.sql, reconcile.sql rồi expenses.sql: không lỗi, view giữ đủ cột (TD-32)', async () => {
    for (const f of ['bank.sql', 'reconcile.sql', 'expenses.sql']) {
      await expect(db.exec(fs.readFileSync(path.join(SQL_DIR, f), 'utf8'))).resolves.toBeDefined();
    }
    const { rows } = await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'bank_transactions_v'`);
    const cols = rows.map((r) => r.column_name);
    for (const c of ['hash_code', 'direction', 'collection_id', 'expense_id', 'uploaded_by']) expect(cols).toContain(c);
  }, 120_000);

  it('chạy lại riêng bank.sql sau cùng: view bản đầy đủ không bị thay bằng bản thiếu cột', async () => {
    await db.exec(fs.readFileSync(path.join(SQL_DIR, 'bank.sql'), 'utf8'));
    const { rows } = await db.query(`select count(*)::int n from information_schema.columns where table_schema = 'public' and table_name = 'bank_transactions_v' and column_name = 'expense_id'`);
    expect(rows[0].n).toBe(1);
  });
});
