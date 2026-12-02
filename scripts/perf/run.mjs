// Đo thời gian các truy vấn nặng (scripts/perf/queries.mjs) trên database THẬT, không lưu gì:
// mỗi truy vấn chạy trong một giao dịch (READ ONLY, trừ hàm có bảng tạm) rồi luôn ROLLBACK, với quyền một tài khoản Admin (có RLS) nếu được.
//   node scripts/perf/run.mjs "<chuỗi kết nối>"      (cần psql bản 17: scripts/backup/install-pg-client.sh)
// In bảng Markdown. Chỉ thoát mã 1 khi truy vấn LỖI; chậm hơn mục tiêu chỉ đánh dấu ⚠ (xem docs/kien-truc.md mục 7).
import { spawnSync } from 'node:child_process';
import { QUERIES } from './queries.mjs';

const PSQL = process.env.PSQL || '/usr/lib/postgresql/17/bin/psql';
const DB_URL = process.argv[2];
if (!DB_URL) {
  console.error('Thiếu chuỗi kết nối.');
  process.exit(2);
}

function psql(input) {
  const args = [DB_URL, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'];
  // PSQL=*.mjs: chạy thử với psql giả lập bằng Node (không dùng trên GitHub)
  const [cmd, argv] = PSQL.endsWith('.mjs') ? [process.execPath, [PSQL, ...args]] : [PSQL, args];
  const r = spawnSync(cmd, argv, { input, encoding: 'utf8', maxBuffer: 64 << 20 });
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || r.error?.message || `psql thoát mã ${r.status}`).trim() };
}

// Tài khoản Admin đầu tiên để chạy truy vấn với RLS như người dùng thật
const adminRes = psql(`select user_id from public.staff_roles where role = 'staff' order by created_at limit 1;`);
const admin = adminRes.ok && /^[0-9a-f-]{36}$/.test(adminRes.out) ? adminRes.out : null;

function asAdmin() {
  if (!admin) return '';
  const claims = JSON.stringify({ sub: admin, role: 'authenticated' });
  return `set local role authenticated;
do $$ begin
  perform set_config('request.jwt.claim.sub', '${admin}', true);
  perform set_config('request.jwt.claims', '${claims}', true);
end $$;`;
}

// Các bước quét cả bảng lớn trong kế hoạch chạy: gợi ý thêm index
function seqScans(node, out = []) {
  if (!node) return out;
  if (node['Node Type'] === 'Seq Scan' && (node['Actual Rows'] || 0) * (node['Actual Loops'] || 1) >= 5000) {
    out.push(`${node['Relation Name']} (${Math.round((node['Actual Rows'] || 0) * (node['Actual Loops'] || 1)).toLocaleString('vi-VN')} dòng)`);
  }
  for (const child of node.Plans || []) seqScans(child, out);
  return out;
}

let rlsNote = admin ? 'Chạy với quyền Admin (có RLS)' : 'Không tìm thấy tài khoản Admin: chạy bằng quyền chủ database (không có RLS)';
const rows = [];
let failed = 0;
for (const q of QUERIES) {
  // Luôn ROLLBACK ở cuối: không lưu gì. READ ONLY trừ hàm có tạo bảng tạm (tempTable).
  const body = (role) => `${q.tempTable ? 'begin;' : 'begin read only;'}\n${role}\nexplain (analyze, buffers, format json) ${q.sql};\nrollback;\n`;
  let r = psql(body(asAdmin()));
  if (!r.ok && admin && /permission denied to set role|must be member of role/i.test(r.err)) {
    rlsNote = 'Không đổi được sang vai trò authenticated: chạy bằng quyền chủ database (không có RLS)';
    r = psql(body(''));
  }
  if (!r.ok) {
    failed++;
    rows.push(`| ${q.name} | — | ${q.target} | ✗ lỗi: ${r.err.split('\n')[0].slice(0, 160)} | |`);
    continue;
  }
  const plan = JSON.parse(r.out.slice(r.out.indexOf('[')))[0];
  const ms = plan['Execution Time'] + (plan['Planning Time'] || 0);
  const scans = seqScans(plan.Plan);
  rows.push(`| ${q.name} | ${ms.toFixed(0)} | ${q.target} | ${ms <= q.target ? '✓' : '⚠ chậm hơn mục tiêu'} | ${scans.join(', ') || '—'} |`);
}

// Dòng trống bắt buộc giữa tiêu đề, danh sách và bảng, nếu không GitHub không vẽ thành bảng
console.log('## Đo hiệu năng trên database thật');
console.log('');
console.log(`- ${rlsNote}. Mỗi truy vấn chạy trong một giao dịch rồi huỷ (ROLLBACK), không thay đổi dữ liệu.`);
console.log('- Thời gian = thời gian database xử lý (chưa gồm đường truyền tới trình duyệt và thời gian vẽ trang).');
console.log('');
console.log('| Truy vấn | Thời gian (ms) | Mục tiêu (ms) | Kết quả | Quét cả bảng lớn (gợi ý index) |');
console.log('|---|---:|---:|---|---|');
for (const r of rows) console.log(r);
process.exit(failed ? 1 : 0);
