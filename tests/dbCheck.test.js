import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { parse, compare, hintFiles, report } from '../scripts/db-check/compare.mjs';

const SQL_DIR = path.resolve(import.meta.dirname, '..', 'supabase');
const EXP = [
  'table|orders|rls',
  'column|orders.id|uuid',
  'column|orders.fee|bigint',
  'policy|orders.rbac select|SELECT',
  'trigger|orders.zz_audit|',
  'table|toll_passes|rls',
  'column|toll_passes.key|text',
  'function|restore_deleted(p_log bigint)|',
].join('\n');

describe('so sánh danh mục database (scripts/db-check/compare.mjs)', () => {
  it('giống hệt: ĐẠT', () => {
    const r = compare(EXP, EXP);
    expect(r.ok).toBe(true);
    expect(report(r, SQL_DIR)).toMatch(/ĐẠT/);
  });

  it('thiếu hàm: báo lỗi và gợi ý file SQL có nhắc tới', () => {
    const real = EXP.split('\n').filter((l) => !l.startsWith('function|restore_deleted')).join('\n');
    const r = compare(EXP, real);
    expect(r.ok).toBe(false);
    expect(r.missing.map((m) => m.name)).toEqual(['restore_deleted(p_log bigint)']);
    expect(hintFiles('restore_deleted(p_log bigint)', SQL_DIR)).toContain('khoi-phuc-ban-ghi.sql');
    expect(report(r, SQL_DIR)).toMatch(/THIẾU 1 đối tượng[\s\S]*khoi-phuc-ban-ghi\.sql/);
  });

  it('thiếu cả bảng: chỉ liệt kê bảng, không liệt kê từng cột của bảng đó', () => {
    const real = EXP.split('\n').filter((l) => !l.includes('toll_passes')).join('\n');
    const r = compare(EXP, real);
    expect(r.missing.map((m) => `${m.kind}|${m.name}`)).toEqual(['table|toll_passes']);
  });

  it('khác chi tiết (kiểu cột, RLS tắt): báo lỗi', () => {
    const real = EXP.replace('column|orders.fee|bigint', 'column|orders.fee|integer').replace('table|orders|rls', 'table|orders|no-rls');
    const r = compare(EXP, real);
    expect(r.ok).toBe(false);
    expect(r.different.map((d) => [d.name, d.detail, d.real])).toEqual([['orders', 'rls', 'no-rls'], ['orders.fee', 'bigint', 'integer']]);
  });

  it('database thật có thêm đối tượng: chỉ ghi chú, vẫn ĐẠT', () => {
    const r = compare(EXP, EXP + '\nfunction|viec_dang_lam_do()|\npolicy|storage.objects.supabase default|SELECT');
    expect(r.ok).toBe(true);
    expect(r.extra).toHaveLength(2);
    expect(report(r, SQL_DIR)).toMatch(/có THÊM 2 đối tượng/);
  });

  it('đọc được dòng có xuống dòng Windows và dòng trống', () => {
    expect(parse('table|a|rls\r\n\r\ncolumn|a.id|uuid\r\n').size).toBe(2);
  });
});
