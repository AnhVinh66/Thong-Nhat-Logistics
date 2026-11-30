// Trạm "kiểm tra quy tắc an toàn" — chạy bằng `npm run check:arch`, và chạy tự động trước khi deploy.
// Kiểm tra 3 quy tắc ghi trong CLAUDE.md (mục Database) mà trước đây chỉ dựa vào trí nhớ:
//   (a) Không có khoá quản trị Supabase (service_role / sb_secret_) trong code.
//   (b) Bảng nào tạo trong supabase/*.sql cũng bật RLS và có ít nhất một policy.
//   (c) Bảng chạm tiền có trigger nhật ký thao tác zz_audit (xem supabase/quan-tri.sql).
// Có vi phạm thì in lý do bằng tiếng Việt và thoát với mã 1 (workflow deploy dừng lại).
// Kiểm tra trên nội dung file SQL trong repo, không kết nối database: nếu chưa chạy file SQL trong Supabase thì script không biết.

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const errors = [];
const warnings = [];

// Bảng chạm tiền: bắt buộc có nhật ký thao tác.
const MONEY_TABLES = [
  'orders', 'order_stops', 'collections', 'collection_items', 'expenses',
  'bank_accounts', 'bank_transactions', 'driver_pay', 'payroll_month',
  'vehicle_depreciation', 'vehicle_loan_interest', 'toll_passes', 'fuel_refills',
];
// Ngoại lệ đã biết, chỉ cảnh báo chứ không chặn. Ghi trong TECH_DEBT.md; bỏ khỏi đây khi đã thêm trigger.
const AUDIT_EXCEPTIONS = {
  fuel_refills: 'lần đổ dầu — thêm nhật ký ở giai đoạn 1 (bước 1.3)',
};

// ---------- (a) Khoá quản trị trong code ----------
const CODE_DIRS = ['app', 'components', 'lib', 'scripts', 'supabase', 'content'];
const CODE_EXT = /\.(m?js|jsx|ts|tsx|json|sql|md|ya?ml)$/;
const SKIP = new Set(['node_modules', '.next', 'out']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (CODE_EXT.test(e.name)) out.push(p);
  }
  return out;
}

const rel = (p) => path.relative(root, p).replaceAll('\\', '/');

function jwtRole(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return payload.role;
  } catch {
    return null;
  }
}

const codeFiles = [...CODE_DIRS.flatMap((d) => walk(path.join(root, d))), path.join(root, '.github', 'workflows')]
  .flatMap((p) => (fs.existsSync(p) && fs.statSync(p).isDirectory() ? walk(p) : [p]))
  .filter((p) => fs.existsSync(p) && p !== import.meta.filename);

for (const file of codeFiles) {
  const text = fs.readFileSync(file, 'utf8');
  if (/sb_secret_[A-Za-z0-9_-]{8,}/.test(text)) {
    errors.push(`${rel(file)}: có khoá bí mật Supabase (sb_secret_…). Xoá khỏi code và đổi khoá mới trong Supabase.`);
  }
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g)) {
    if (jwtRole(m[0]) === 'service_role') {
      errors.push(`${rel(file)}: có khoá service_role của Supabase. Xoá khỏi code và đổi khoá mới trong Supabase.`);
    }
  }
  // Code chạy trên trình duyệt / Edge Function không được đọc khoá service_role từ biến môi trường.
  if (/(process\.env|Deno\.env\.get\()\s*\.?\s*\(?['"]?SUPABASE_SERVICE_ROLE_KEY/.test(text)) {
    errors.push(`${rel(file)}: đọc SUPABASE_SERVICE_ROLE_KEY. Dự án không dùng khoá service_role (xem CLAUDE.md, mục Database).`);
  }
}

// ---------- (b) RLS + policy, (c) nhật ký ----------
const sqlDir = path.join(root, 'supabase');
const sqlFiles = fs.readdirSync(sqlDir).filter((f) => f.endsWith('.sql'));

const created = new Map(); // bảng -> file tạo đầu tiên
const rls = new Set();
const policy = new Set();
const audited = new Set();

const name = (s) => s.toLowerCase().replace(/^public\./, '').replaceAll('"', '');

for (const f of sqlFiles) {
  // Bỏ chú thích -- … để không bắt nhầm chữ trong chú thích
  const sql = fs.readFileSync(path.join(sqlDir, f), 'utf8').replace(/--[^\n]*/g, '');

  for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?((?:public\.)?"?[a-z_][a-z0-9_]*"?)\s*\(/gi)) {
    const t = name(m[1]);
    if (!created.has(t)) created.set(t, f);
  }
  for (const m of sql.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?((?:public\.)?"?[a-z_][a-z0-9_]*"?)\s+enable\s+row\s+level\s+security/gi)) {
    rls.add(name(m[1]));
  }
  for (const m of sql.matchAll(/create\s+policy\s+(?:"[^"]*"|[a-z_]\w*)\s+on\s+((?:public\.)?"?[a-z_][a-z0-9_]*"?)/gi)) {
    policy.add(name(m[1]));
  }
  for (const m of sql.matchAll(/create\s+trigger\s+zz_audit\b[\s\S]*?\bon\s+((?:public\.)?"?[a-z_][a-z0-9_]*"?)/gi)) {
    audited.add(name(m[1]));
  }

  // Khối do $$ … $$ lặp qua danh sách bảng: foreach t in array array['a', 'b'] loop … format('… public.%I …', t)
  for (const block of sql.matchAll(/do\s+\$\$([\s\S]*?)\$\$/gi)) {
    const body = block[1];
    const list = body.match(/foreach\s+\w+\s+in\s+array\s+array\s*\[([\s\S]*?)\]/i);
    if (list) {
      const tables = [...list[1].matchAll(/'([a-z_][a-z0-9_]*)'/gi)].map((x) => x[1].toLowerCase());
      if (/enable\s+row\s+level\s+security/i.test(body)) tables.forEach((t) => rls.add(t));
      if (/create\s+policy[^']*on\s+public\.%I/i.test(body)) tables.forEach((t) => policy.add(t));
    }
    // Danh sách bảng gắn nhật ký: select * from (values ('orders', 'insert or …', ''), …) … zz_audit
    if (/zz_audit/.test(body)) {
      for (const x of body.matchAll(/\(\s*'([a-z_][a-z0-9_]*)'\s*,\s*'(?:insert|update|delete)/gi)) audited.add(x[1].toLowerCase());
    }
  }
}

for (const [t, f] of created) {
  if (!rls.has(t)) errors.push(`Bảng "${t}" (tạo trong supabase/${f}) chưa bật RLS: thêm "alter table public.${t} enable row level security;".`);
  if (!policy.has(t)) errors.push(`Bảng "${t}" (tạo trong supabase/${f}) chưa có policy nào: viết policy theo vai trò (xem supabase/roles.sql).`);
}

for (const t of MONEY_TABLES) {
  if (!created.has(t) || audited.has(t)) continue;
  if (AUDIT_EXCEPTIONS[t]) warnings.push(`Bảng "${t}" chưa có nhật ký thao tác (ngoại lệ đã biết: ${AUDIT_EXCEPTIONS[t]}).`);
  else errors.push(`Bảng chạm tiền "${t}" chưa có nhật ký thao tác: thêm vào danh sách trigger zz_audit trong supabase/quan-tri.sql.`);
}

// ---------- Kết quả ----------
console.log(`Đã kiểm tra ${codeFiles.length} file code, ${sqlFiles.length} file SQL, ${created.size} bảng.`);
for (const w of warnings) console.log(`  Cảnh báo: ${w}`);
if (errors.length) {
  console.error(`\nVI PHẠM QUY TẮC AN TOÀN (${errors.length}):`);
  for (const e of errors) console.error(`  - ${e}`);
  console.error('\nĐã dừng: sửa các mục trên rồi push lại.');
  process.exit(1);
}
console.log('Đạt: không có khoá quản trị trong code; mọi bảng đều có RLS và policy; bảng chạm tiền có nhật ký.');
