// So danh mục database thật với danh mục mong đợi (supabase/schema.sql nạp trên Postgres tạm).
// Dùng trong workflow "Kiểm tra database thật" (.github/workflows/db-check.yml) và có test (tests/dbCheck.test.js).
//   node scripts/db-check/compare.mjs <expected.txt> <real.txt>
// In báo cáo Markdown. Thoát mã 1 nếu database thật THIẾU đối tượng hoặc KHÁC chi tiết (thường do quên chạy file SQL).
// Đối tượng database thật có THỪA (chưa có trong repo, vd. việc đang làm dở) chỉ ghi chú, không báo lỗi.
import fs from 'node:fs';
import path from 'node:path';

const KIND_VI = { table: 'Bảng', view: 'View', column: 'Cột', policy: 'Phân quyền (policy)', trigger: 'Trigger', function: 'Hàm' };

export function parse(text) {
  const map = new Map();
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const [kind, name, detail = ''] = line.split('|');
    map.set(`${kind}|${name}`, { kind, name, detail });
  }
  return map;
}

export function compare(expectedText, realText) {
  const exp = parse(expectedText);
  const real = parse(realText);
  const missing = [];
  const different = [];
  const extra = [];
  for (const [key, e] of exp) {
    const r = real.get(key);
    if (!r) missing.push(e);
    else if (r.detail !== e.detail) different.push({ ...e, real: r.detail });
  }
  for (const [key, r] of real) if (!exp.has(key)) extra.push(r);
  // Bảng thiếu thì không cần liệt kê từng cột / policy / trigger của bảng đó
  const missingTables = new Set(missing.filter((m) => m.kind === 'table').map((m) => m.name));
  const owner = (name) => name.split('.')[0];
  const compact = missing.filter((m) => m.kind === 'table' || !missingTables.has(owner(m.name)));
  return { missing: compact, different, extra, ok: compact.length === 0 && different.length === 0 };
}

// Tìm file SQL (trừ schema.sql) có nhắc tới đối tượng, để gợi ý nên chạy file nào
export function hintFiles(name, sqlDir) {
  if (!sqlDir || !fs.existsSync(sqlDir)) return [];
  const word = name.replace(/\(.*$/, '').split('.').pop();
  if (!word || word.length < 3) return [];
  const re = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  return fs.readdirSync(sqlDir)
    .filter((f) => f.endsWith('.sql') && f !== 'schema.sql')
    .filter((f) => re.test(fs.readFileSync(path.join(sqlDir, f), 'utf8')));
}

export function report(result, sqlDir) {
  const out = [];
  const row = (x, extraCol = '') => `| ${KIND_VI[x.kind] || x.kind} | \`${x.name}\` | ${x.detail || ''}${extraCol} |`;
  out.push('## Đối chiếu database thật với code (supabase/schema.sql)', '');
  if (result.ok) out.push('**ĐẠT:** database thật có đủ mọi bảng, cột, phân quyền, trigger, hàm như trong code.', '');
  if (result.missing.length) {
    out.push(`### ✗ Database thật THIẾU ${result.missing.length} đối tượng`, '', 'Thường do chưa chạy file SQL trên Supabase (runbook mục 3, 6).', '');
    out.push('| Loại | Tên | Chi tiết | File SQL có nhắc tới |', '|---|---|---|---|');
    for (const m of result.missing) out.push(row(m, ` | ${hintFiles(m.name, sqlDir).slice(-3).join(', ') || '—'}`));
    out.push('');
  }
  if (result.different.length) {
    out.push(`### ✗ ${result.different.length} đối tượng KHÁC chi tiết`, '');
    out.push('| Loại | Tên | Trong code | Database thật |', '|---|---|---|---|');
    for (const d of result.different) out.push(`| ${KIND_VI[d.kind] || d.kind} | \`${d.name}\` | ${d.detail} | ${d.real} |`);
    out.push('');
  }
  if (result.extra.length) {
    out.push(`### Ghi chú: database thật có THÊM ${result.extra.length} đối tượng chưa có trong code`, '',
      'Không phải lỗi nếu là việc đang làm dở (đã chạy file SQL nhưng chưa commit). Nếu không rõ nguồn gốc: kiểm tra ai đã tạo.', '');
    out.push('| Loại | Tên | Chi tiết |', '|---|---|---|');
    for (const x of result.extra.slice(0, 200)) out.push(row(x));
    if (result.extra.length > 200) out.push(`| … | còn ${result.extra.length - 200} dòng | |`);
    out.push('');
  }
  return out.join('\n');
}

if (process.argv[1]?.endsWith('compare.mjs')) {
  const [expectedFile, realFile] = process.argv.slice(2);
  const result = compare(fs.readFileSync(expectedFile, 'utf8'), fs.readFileSync(realFile, 'utf8'));
  console.log(report(result, path.resolve(import.meta.dirname, '..', '..', 'supabase')));
  process.exit(result.ok ? 0 : 1);
}
