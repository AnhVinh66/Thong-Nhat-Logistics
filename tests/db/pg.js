// Postgres tạm (PGlite, chạy trong Node) để test database: nạp supabase/schema.sql với các phần tối thiểu
// của Supabase (auth, storage, vai trò anon / authenticated). Không kết nối Supabase thật.
// Dùng trong tests/db/*.test.js. Xem CLAUDE.md, mục test.
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
export const schemaSql = () => fs.readFileSync(path.join(ROOT, 'supabase', 'schema.sql'), 'utf8');

// Các phần Supabase có sẵn mà schema.sql dùng tới
const SUPABASE_STUBS = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create schema extensions;
  grant usage on schema extensions to anon, authenticated;
  create table auth.users (
    id uuid primary key default gen_random_uuid(), email text, encrypted_password text,
    raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}',
    created_at timestamptz default now(), updated_at timestamptz, last_sign_in_at timestamptz,
    email_confirmed_at timestamptz, aud text, role text, instance_id uuid, confirmation_token text,
    recovery_token text, email_change_token_new text, email_change text, is_sso_user boolean default false, deleted_at timestamptz
  );
  create table auth.identities (
    id uuid primary key default gen_random_uuid(), user_id uuid, provider_id text, identity_data jsonb, provider text,
    created_at timestamptz, updated_at timestamptz, last_sign_in_at timestamptz
  );
  -- Người đang đăng nhập = giá trị test.uid (đặt bằng hàm as() bên dưới)
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select coalesce(current_setting('test.role', true), 'anon') $$;
  grant usage on schema auth to anon, authenticated;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[], owner uuid, created_at timestamptz default now());
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text, metadata jsonb, created_at timestamptz default now());
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
  grant usage on schema storage to anon, authenticated;
`;

// Quyền bảng mặc định của Supabase (RLS mới là lớp chặn thật)
const SUPABASE_GRANTS = `
  grant usage on schema public to anon, authenticated;
  grant select, insert, update, delete on all tables in schema public to anon, authenticated;
  grant usage, select on all sequences in schema public to anon, authenticated;
  grant select, insert, update, delete on all tables in schema storage to authenticated;
`;

// Tạo database mới đã nạp schema.sql. Mất vài giây: gọi một lần trong beforeAll của mỗi file test.
export async function freshDb() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_STUBS);
  await db.exec(schemaSql());
  await db.exec(SUPABASE_GRANTS);
  return db;
}

// Chạy fn với tư cách một người dùng đã đăng nhập (uid = null: chưa đăng nhập, vai trò anon).
export async function as(db, uid, fn) {
  const role = uid ? 'authenticated' : 'anon';
  await db.exec(`select set_config('test.uid', '${uid || ''}', false), set_config('test.role', '${role}', false); set role ${role};`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('test.uid', '', false), set_config('test.role', '', false);`);
  }
}

// Tạo tài khoản đăng nhập + vai trò. role: staff | sales | accountant | dispatcher | driver
export async function makeUser(db, { role, name, driverName = null }) {
  const username = name.toLowerCase().replace(/\s+/g, '');
  const { rows } = await db.query(`insert into auth.users (email) values ($1) returning id`, [`${username}@thongnhat.local`]);
  const id = rows[0].id;
  await db.query(
    `insert into public.staff_roles (user_id, role, email, username, full_name, driver_name) values ($1, $2, $3, $4, $5, $6)`,
    [id, role, `${username}@thongnhat.local`, username, name, driverName]
  );
  return id;
}

// Chạy câu lệnh, trả về lỗi (null nếu không lỗi)
export async function errorOf(fn) {
  try {
    await fn();
    return null;
  } catch (e) {
    return e;
  }
}
