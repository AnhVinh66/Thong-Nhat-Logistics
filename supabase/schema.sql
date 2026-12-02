-- !!! Nếu đã chạy driver-role.sql: sau khi chạy file này PHẢI chạy lại driver-role.sql,
-- !!! nếu không lái xe sẽ xem được toàn bộ dữ liệu.
-- Chạy toàn bộ file này trong Supabase: SQL Editor -> New query -> Run.
-- QUAN TRỌNG: sau đó vào Authentication -> Sign In / Providers và TẮT "Allow new users to sign up",
-- nếu không bất kỳ ai cũng có thể tự đăng ký và xem dữ liệu. Tài khoản nhân viên do bạn tạo thủ công
-- tại Authentication -> Users -> Add user.

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  phone text not null,
  email text,
  address text,
  company text,
  tax_code text,
  type text not null default 'le' check (type in ('le', 'doanh_nghiep', 'dai_ly')),
  note text
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no bigint generated always as identity,
  created_at timestamptz not null default now(),
  customer_id uuid not null references public.customers (id) on delete restrict,
  pickup text not null,
  delivery text not null,
  cargo text,
  weight text,
  truck text,
  plate text,
  driver text,
  ship_date date,
  fee bigint not null default 0 check (fee >= 0),
  paid bigint not null default 0 check (paid >= 0),
  debt bigint generated always as (fee - paid) stored
);

create index if not exists orders_customer_idx on public.orders (customer_id);
create index if not exists orders_ship_date_idx on public.orders (ship_date desc);

alter table public.customers enable row level security;
alter table public.orders enable row level security;

-- Chỉ người đã đăng nhập (nhân viên) mới đọc/ghi được. Người chưa đăng nhập (anon) không có quyền nào.
drop policy if exists "staff full access" on public.customers;
create policy "staff full access" on public.customers
  for all to authenticated using (true) with check (true);

drop policy if exists "staff full access" on public.orders;
create policy "staff full access" on public.orders
  for all to authenticated using (true) with check (true);

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  plate text not null unique,
  volume_cbm numeric(8, 2) check (volume_cbm >= 0),
  payload_tons numeric(8, 2) check (payload_tons >= 0),
  length_m numeric(6, 2) check (length_m >= 0),
  width_m numeric(6, 2) check (width_m >= 0),
  height_m numeric(6, 2) check (height_m >= 0)
);

alter table public.vehicles enable row level security;

drop policy if exists "staff full access" on public.vehicles;
create policy "staff full access" on public.vehicles
  for all to authenticated using (true) with check (true);

-- Dữ liệu ban đầu
insert into public.vehicles (plate, volume_cbm, payload_tons, length_m, width_m, height_m) values
  ('29E-373.03', 14, 3.5, 4.31, 1.94, 1.85),
  ('29E-196.04', 14, 3.5, 4.31, 1.94, 1.85),
  ('29E-378.23', 25, 7.7, 6.30, 2.12, 2.05)
on conflict (plate) do nothing;

-- ===== Đơn hàng trả hàng nhiều điểm =====

-- Đơn nhiều điểm không có một khách hàng / một điểm đến duy nhất
alter table public.orders alter column customer_id drop not null;
alter table public.orders alter column delivery drop not null;
alter table public.orders add column if not exists order_type text not null default 'single';

alter table public.orders drop constraint if exists orders_type_check;
alter table public.orders add constraint orders_type_check check (
  order_type in ('single', 'multi')
  and (order_type <> 'single' or (customer_id is not null and delivery is not null))
);

-- Các điểm trả hàng của đơn nhiều điểm (mỗi điểm có khách hàng, địa chỉ, hàng và cước riêng)
create table if not exists public.order_stops (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  position int not null default 0,
  customer_id uuid not null references public.customers (id) on delete restrict,
  address text not null,
  cargo text,
  weight text,
  fee bigint not null default 0 check (fee >= 0)
);

create index if not exists order_stops_order_idx on public.order_stops (order_id);
create index if not exists order_stops_customer_idx on public.order_stops (customer_id);

alter table public.order_stops enable row level security;

drop policy if exists "staff full access" on public.order_stops;
create policy "staff full access" on public.order_stops
  for all to authenticated using (true) with check (true);

-- ===== Mã đơn con cho điểm trả =====

alter table public.order_stops add column if not exists stop_no integer;
alter table public.orders add column if not exists last_stop_no integer not null default 0;

-- Đánh số cho các điểm trả đã có (theo thứ tự trong đơn)
update public.order_stops s
   set stop_no = r.rn
  from (
    select id, row_number() over (partition by order_id order by position, id) as rn
    from public.order_stops
    where stop_no is null
  ) r
 where s.id = r.id and s.stop_no is null
   and not exists (select 1 from public.order_stops x where x.order_id = s.order_id and x.stop_no is not null);

-- Đơn đã có số hiệu lẫn điểm chưa có số: đánh tiếp sau số lớn nhất
do $$
declare
  o record;
  s record;
  n integer;
begin
  for o in select distinct order_id from public.order_stops where stop_no is null loop
    select coalesce(max(stop_no), 0) into n from public.order_stops where order_id = o.order_id;
    for s in select id from public.order_stops where order_id = o.order_id and stop_no is null order by position, id loop
      n := n + 1;
      update public.order_stops set stop_no = n where id = s.id;
    end loop;
  end loop;
end $$;

-- Bộ đếm của đơn = số hiệu lớn nhất đã cấp
update public.orders o
   set last_stop_no = greatest(o.last_stop_no, coalesce((select max(s.stop_no) from public.order_stops s where s.order_id = o.id), 0));

alter table public.order_stops alter column stop_no set not null;
create unique index if not exists order_stops_order_stopno_key on public.order_stops (order_id, stop_no);

-- Cấp số hiệu khi thêm điểm trả: tăng bộ đếm của đơn (khoá dòng đơn nên không trùng khi nhiều người cùng thêm)
create or replace function public.order_stops_assign_no() returns trigger
language plpgsql as $$
begin
  if new.stop_no is null then
    update public.orders set last_stop_no = last_stop_no + 1 where id = new.order_id returning last_stop_no into new.stop_no;
  else
    update public.orders set last_stop_no = greatest(last_stop_no, new.stop_no) where id = new.order_id;
  end if;
  return new;
end;
$$;

drop trigger if exists order_stops_assign on public.order_stops;
create trigger order_stops_assign before insert on public.order_stops
  for each row execute function public.order_stops_assign_no();

-- Số hiệu không đổi sau khi đã cấp
create or replace function public.order_stops_keep_no() returns trigger
language plpgsql as $$
begin
  if new.stop_no is distinct from old.stop_no then
    raise exception 'Không được đổi số hiệu của điểm trả (mã đơn con đã cấp).';
  end if;
  return new;
end;
$$;

drop trigger if exists order_stops_keep on public.order_stops;
create trigger order_stops_keep before update on public.order_stops
  for each row execute function public.order_stops_keep_no();

-- ===== Phí cầu đường và bến bãi =====

alter table public.orders add column if not exists toll_fee bigint not null default 0 check (toll_fee >= 0);
alter table public.orders add column if not exists parking_fee bigint not null default 0 check (parking_fee >= 0);
alter table public.order_stops add column if not exists toll_fee bigint not null default 0 check (toll_fee >= 0);
alter table public.order_stops add column if not exists parking_fee bigint not null default 0 check (parking_fee >= 0);

-- ===== Điểm lấy hàng đã lưu =====

create table if not exists public.pickup_points (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  address text not null unique
);

alter table public.pickup_points enable row level security;

drop policy if exists "staff full access" on public.pickup_points;
create policy "staff full access" on public.pickup_points
  for all to authenticated using (true) with check (true);

-- ===== Ảnh chứng từ giao hàng =====

-- Kho ảnh riêng tư (không công khai), tối đa 10 MB/ảnh, chỉ nhận file ảnh
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('delivery-docs', 'delivery-docs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Chỉ nhân viên đã đăng nhập mới xem / tải lên / xoá ảnh trong kho này
drop policy if exists "staff read delivery docs" on storage.objects;
create policy "staff read delivery docs" on storage.objects
  for select to authenticated using (bucket_id = 'delivery-docs');

drop policy if exists "staff upload delivery docs" on storage.objects;
create policy "staff upload delivery docs" on storage.objects
  for insert to authenticated with check (bucket_id = 'delivery-docs');

drop policy if exists "staff delete delivery docs" on storage.objects;
create policy "staff delete delivery docs" on storage.objects
  for delete to authenticated using (bucket_id = 'delivery-docs');

-- Danh sách ảnh: thuộc đơn nào, điểm trả nào (để trống = đơn 1 điểm), loại ảnh gì
create table if not exists public.delivery_photos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  order_id uuid not null references public.orders (id) on delete cascade,
  stop_id uuid references public.order_stops (id) on delete cascade,
  kind text not null check (kind in ('bien_ban', 'bill')),
  path text not null unique,
  uploaded_by uuid default auth.uid()
);

create index if not exists delivery_photos_order_idx on public.delivery_photos (order_id);
create index if not exists delivery_photos_stop_idx on public.delivery_photos (stop_id);

alter table public.delivery_photos enable row level security;

drop policy if exists "staff full access" on public.delivery_photos;
create policy "staff full access" on public.delivery_photos
  for all to authenticated using (true) with check (true);

-- ===== Thu tiền =====

-- ---------- Mã khách hàng (khách cũ được đánh mã tự động) ----------
alter table public.customers add column if not exists customer_no bigint generated by default as identity;
create unique index if not exists customers_customer_no_key on public.customers (customer_no);

-- ---------- Phiếu Thu ----------
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  collection_no bigint generated always as identity,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_by_name text,
  customer_id uuid not null references public.customers (id) on delete restrict,
  amount bigint not null check (amount > 0),
  method text not null check (method in ('cash', 'transfer')),
  collected_on date not null,
  content text
);
create index if not exists collections_customer_idx on public.collections (customer_id);
create index if not exists collections_date_idx on public.collections (collected_on desc);

-- Phiếu Thu được phân bổ vào những đơn hàng nào, bao nhiêu tiền
create table if not exists public.collection_items (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references public.collections (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete restrict,
  amount bigint not null check (amount > 0)
);
create index if not exists collection_items_collection_idx on public.collection_items (collection_id);
create index if not exists collection_items_order_idx on public.collection_items (order_id);

-- Ảnh bill thu tiền
create table if not exists public.collection_photos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  collection_id uuid not null references public.collections (id) on delete cascade,
  path text not null unique
);
create index if not exists collection_photos_collection_idx on public.collection_photos (collection_id);

-- ---------- Chặn thu quá số tiền của khách trong đơn ----------
create or replace function public.check_collection_item() returns trigger
language plpgsql as $$
declare
  cust uuid;
  fee_total bigint;
  paid_total bigint;
begin
  select customer_id into cust from public.collections where id = new.collection_id;
  -- Cước của khách trong đơn: đơn 1 điểm = cước đơn; đơn nhiều điểm = tổng cước các điểm trả của khách
  fee_total :=
    coalesce((select sum(s.fee) from public.order_stops s where s.order_id = new.order_id and s.customer_id = cust), 0)
    + coalesce((select o.fee from public.orders o where o.id = new.order_id and o.order_type = 'single' and o.customer_id = cust), 0);
  if fee_total = 0 then
    raise exception 'Đơn hàng này không thuộc khách hàng đã chọn.';
  end if;
  select coalesce(sum(i.amount), 0) into paid_total
  from public.collection_items i
  join public.collections c on c.id = i.collection_id
  where i.order_id = new.order_id and c.customer_id = cust and i.id <> new.id;
  if paid_total + new.amount > fee_total then
    raise exception 'Số tiền thu vượt quá số còn thiếu của đơn hàng (còn thiếu % đ).', (fee_total - paid_total);
  end if;
  return new;
end;
$$;

drop trigger if exists collection_items_check on public.collection_items;
create trigger collection_items_check before insert or update on public.collection_items
  for each row execute function public.check_collection_item();

-- ---------- Sửa phiếu Thu: chạy trọn vẹn trong một giao dịch (lỗi thì không thay đổi gì) ----------
alter table public.collections add column if not exists updated_at timestamptz;
alter table public.collections add column if not exists updated_by_name text;

create or replace function public.update_collection(
  p_id uuid, p_customer uuid, p_amount bigint, p_method text, p_date date, p_content text, p_items jsonb, p_by text
) returns void
language plpgsql as $fn$
begin
  update public.collections
     set customer_id = p_customer, amount = p_amount, method = p_method, collected_on = p_date,
         content = p_content, updated_at = now(), updated_by_name = p_by
   where id = p_id;
  if not found then
    raise exception 'Không tìm thấy phiếu Thu (có thể đã bị xoá hoặc bạn không có quyền).';
  end if;
  delete from public.collection_items where collection_id = p_id;
  insert into public.collection_items (collection_id, order_id, amount)
  select p_id, (x ->> 'order_id')::uuid, (x ->> 'amount')::bigint
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x;
end;
$fn$;

revoke execute on function public.update_collection(uuid, uuid, bigint, text, date, text, jsonb, text) from public, anon;
grant execute on function public.update_collection(uuid, uuid, bigint, text, date, text, jsonb, text) to authenticated;

-- ---------- Kho ảnh bill (riêng tư, 10 MB/ảnh, chỉ ảnh) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('collection-bills', 'collection-bills', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ---------- Quyền: chỉ văn phòng (nếu đã có hàm is_staff) hoặc mọi tài khoản đăng nhập (dự án chưa có vai trò) ----------
do $$
declare
  t text;
  cond text := case when to_regprocedure('public.is_staff()') is not null then 'public.is_staff()' else 'true' end;
  op text;
begin
  foreach t in array array['collections', 'collection_items', 'collection_photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "staff full access" on public.%I', t);
    execute format('drop policy if exists "staff all" on public.%I', t);
    execute format('create policy "staff all" on public.%I for all to authenticated using (%s) with check (%s)', t, cond, cond);
  end loop;

  foreach op in array array['select', 'insert', 'delete'] loop
    execute format('drop policy if exists %I on storage.objects', 'collection bills ' || op);
  end loop;
  execute format('create policy "collection bills select" on storage.objects for select to authenticated using (bucket_id = ''collection-bills'' and %s)', cond);
  execute format('create policy "collection bills insert" on storage.objects for insert to authenticated with check (bucket_id = ''collection-bills'' and %s)', cond);
  execute format('create policy "collection bills delete" on storage.objects for delete to authenticated using (bucket_id = ''collection-bills'' and %s)', cond);
end $$;

-- ===== Giao dịch ngân hàng =====

-- ---------- Tài khoản ngân hàng ----------
create table if not exists public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  bank_name text not null,
  account_number text not null,
  account_name text not null,
  note text,
  statement_mapping jsonb, -- cách đọc file sao kê của ngân hàng này (nhớ lại cho lần tải sau)
  unique (bank_name, account_number)
);

-- ---------- Giao dịch (mỗi dòng sao kê) ----------
-- amount > 0: tiền vào, amount < 0: tiền ra.
-- Chống trùng: cùng tài khoản + cùng ngày giờ phút giây + cùng số tiền thì chỉ lưu một lần.
-- seq chỉ dùng cho sao kê KHÔNG có giờ phút giây (chỉ có ngày): đánh số các giao dịch cùng ngày, cùng số tiền
-- để không bị coi là trùng; sao kê có giờ luôn có seq = 0.
create table if not exists public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  bank_account_id uuid not null references public.bank_accounts (id) on delete cascade,
  txn_time timestamptz not null,
  has_time boolean not null default true,
  seq integer not null default 0,
  amount bigint not null check (amount <> 0),
  balance bigint,
  description text,
  customer_id uuid references public.customers (id) on delete set null,
  uploaded_by_name text,
  source_file text,
  unique (bank_account_id, txn_time, amount, seq)
);
create index if not exists bank_txn_account_time_idx on public.bank_transactions (bank_account_id, txn_time desc);
create index if not exists bank_txn_customer_idx on public.bank_transactions (customer_id);

-- ---------- Khung nhìn có Mã Hash và hướng giao dịch ----------
-- Mã Hash dạng THU_20261116_21021998_83645000_STT_1 (THU/CHI, ngày, số tài khoản, số tiền, số thứ tự trong ngày cùng số tiền)
-- Chạy lại file này sau expenses.sql: view đang có thêm cột của file chạy sau thì giữ nguyên, không báo lỗi
-- "cannot drop columns from view" (TECH_DEBT TD-32).
do $$ begin
  create or replace view public.bank_transactions_v with (security_invoker = true) as
  select
    t.*,
    case when t.amount > 0 then 'in' else 'out' end as direction,
    (case when t.amount > 0 then 'THU' else 'CHI' end)
      || '_' || to_char(t.txn_time at time zone 'Asia/Ho_Chi_Minh', 'YYYYMMDD')
      || '_' || regexp_replace(a.account_number, '\D', '', 'g')
      || '_' || abs(t.amount)::text
      || '_STT_' || (row_number() over (
           partition by t.bank_account_id, (t.txn_time at time zone 'Asia/Ho_Chi_Minh')::date, t.amount
           order by t.txn_time, t.seq, t.created_at, t.id))::text as hash_code
  from public.bank_transactions t
  join public.bank_accounts a on a.id = t.bank_account_id;
exception when invalid_table_definition then
  raise notice 'Giữ nguyên bank_transactions_v (bản đầy đủ hơn từ file chạy sau).';
end $$;

revoke all on public.bank_transactions_v from anon;
grant select on public.bank_transactions_v to authenticated;

-- ---------- Tổng quan từng tài khoản ----------
create or replace function public.bank_overview()
returns table (bank_account_id uuid, txn_count bigint, total_in bigint, total_out bigint, last_time timestamptz, last_balance bigint)
language sql stable security invoker set search_path = public as $$
  select a.id,
         count(t.id),
         coalesce(sum(t.amount) filter (where t.amount > 0), 0)::bigint,
         coalesce(-sum(t.amount) filter (where t.amount < 0), 0)::bigint,
         max(t.txn_time),
         (select t2.balance from public.bank_transactions t2
           where t2.bank_account_id = a.id and t2.balance is not null
           order by t2.txn_time desc, t2.seq desc, t2.created_at desc limit 1)
  from public.bank_accounts a
  left join public.bank_transactions t on t.bank_account_id = a.id
  group by a.id;
$$;

-- ---------- Tổng tiền vào / ra theo bộ lọc của trang chi tiết ----------
create or replace function public.bank_totals(
  p_account uuid, p_from timestamptz default null, p_to timestamptz default null,
  p_q text default null, p_status text default 'all'
) returns table (txn_count bigint, total_in bigint, total_out bigint)
language sql stable security invoker set search_path = public as $$
  select count(*),
         coalesce(sum(amount) filter (where amount > 0), 0)::bigint,
         coalesce(-sum(amount) filter (where amount < 0), 0)::bigint
  from public.bank_transactions
  where bank_account_id = p_account
    and (p_from is null or txn_time >= p_from)
    and (p_to is null or txn_time < p_to)
    and (p_q is null or p_q = '' or description ilike '%' || p_q || '%')
    and (p_status = 'all' or (p_status = 'matched' and customer_id is not null) or (p_status = 'unmatched' and customer_id is null));
$$;

revoke execute on function public.bank_overview() from public, anon;
revoke execute on function public.bank_totals(uuid, timestamptz, timestamptz, text, text) from public, anon;
grant execute on function public.bank_overview() to authenticated;
grant execute on function public.bank_totals(uuid, timestamptz, timestamptz, text, text) to authenticated;

-- ---------- Quyền: chỉ văn phòng (nếu đã có hàm is_staff) hoặc mọi tài khoản đăng nhập ----------
do $$
declare
  t text;
  cond text := case when to_regprocedure('public.is_staff()') is not null then 'public.is_staff()' else 'true' end;
begin
  foreach t in array array['bank_accounts', 'bank_transactions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "staff full access" on public.%I', t);
    execute format('drop policy if exists "staff all" on public.%I', t);
    execute format('create policy "staff all" on public.%I for all to authenticated using (%s) with check (%s)', t, cond, cond);
  end loop;
end $$;

-- ===== Đối soát lệnh Thu với sao kê =====
-- Một lệnh Thu "khớp" khi có MỘT dòng sao kê TIỀN VÀO thoả cả 3 điều kiện:
--   1) đúng ngân hàng (tài khoản),  2) đúng tổng số tiền của lệnh Thu,  3) đúng ngày/tháng/năm (giờ Việt Nam).
-- Mỗi dòng sao kê chỉ gắn với tối đa một lệnh Thu (có chỉ mục duy nhất chặn gắn trùng).
-- Hệ thống tự đối soát lại khi tạo / sửa / xoá lệnh Thu và mỗi khi thêm dòng sao kê mới.

-- ---------- Cột liên kết ----------
-- Các cột này có thể chưa có nếu trước đây bạn chạy bản cũ của collections.sql
alter table public.collections add column if not exists updated_at timestamptz;
alter table public.collections add column if not exists updated_by_name text;
alter table public.collections add column if not exists bank_account_id uuid references public.bank_accounts (id) on delete set null;
alter table public.collections add column if not exists bank_transaction_id uuid references public.bank_transactions (id) on delete set null;
create unique index if not exists collections_bank_txn_key on public.collections (bank_transaction_id) where bank_transaction_id is not null;
create index if not exists collections_match_idx on public.collections (bank_account_id, amount) where bank_transaction_id is null;
create index if not exists bank_txn_match_idx on public.bank_transactions (bank_account_id, amount);

-- ---------- Trước khi lưu lệnh Thu: giữ liên kết nếu vẫn đúng, nếu không thì tìm dòng sao kê còn trống ----------
create or replace function public.collections_match_before() returns trigger
language plpgsql as $$
declare
  t uuid;
begin
  -- Tiền mặt (hoặc chưa chọn ngân hàng) thì không đối soát được với sao kê
  if new.method <> 'transfer' or new.bank_account_id is null then
    new.bank_transaction_id := null;
    return new;
  end if;

  if new.bank_transaction_id is not null then
    if exists (
      select 1 from public.bank_transactions b
      where b.id = new.bank_transaction_id
        and b.bank_account_id = new.bank_account_id
        and b.amount = new.amount
        and (b.txn_time at time zone 'Asia/Ho_Chi_Minh')::date = new.collected_on
    ) then
      return new; -- vẫn khớp đủ 3 điều kiện
    end if;
    new.bank_transaction_id := null; -- sửa làm mất khớp -> bỏ liên kết cũ
  end if;

  select b.id into t
  from public.bank_transactions b
  where b.bank_account_id = new.bank_account_id
    and b.amount = new.amount
    and (b.txn_time at time zone 'Asia/Ho_Chi_Minh')::date = new.collected_on
    and not exists (select 1 from public.collections x where x.bank_transaction_id = b.id and x.id <> new.id)
  order by (b.customer_id is not distinct from new.customer_id) desc, b.txn_time, b.seq, b.created_at
  limit 1;

  new.bank_transaction_id := t;
  return new;
end;
$$;

drop trigger if exists collections_match on public.collections;
create trigger collections_match before insert or update on public.collections
  for each row execute function public.collections_match_before();

-- ---------- Khi có dòng sao kê mới / dòng sao kê vừa được giải phóng: gắn cho lệnh Thu đang chờ ----------
create or replace function public.try_match_txn(p_txn uuid) returns void
language plpgsql as $$
declare
  b public.bank_transactions;
  cid uuid;
begin
  select * into b from public.bank_transactions where id = p_txn;
  if not found or b.amount <= 0 then return; end if;
  if exists (select 1 from public.collections where bank_transaction_id = p_txn) then return; end if;

  select c.id into cid
  from public.collections c
  where c.bank_transaction_id is null
    and c.method = 'transfer'
    and c.bank_account_id = b.bank_account_id
    and c.amount = b.amount
    and c.collected_on = (b.txn_time at time zone 'Asia/Ho_Chi_Minh')::date
  order by (c.customer_id is not distinct from b.customer_id) desc, c.created_at
  limit 1;

  if cid is not null then
    update public.collections set bank_transaction_id = p_txn where id = cid; -- trigger BEFORE xác nhận lại
  end if;
end;
$$;

create or replace function public.bank_txn_after_insert() returns trigger
language plpgsql as $$
begin
  perform public.try_match_txn(new.id);
  return new;
end;
$$;

drop trigger if exists bank_txn_match on public.bank_transactions;
create trigger bank_txn_match after insert on public.bank_transactions
  for each row execute function public.bank_txn_after_insert();

-- Lệnh Thu bị xoá hoặc đổi sang dòng sao kê khác: dòng sao kê cũ được giải phóng cho lệnh Thu khác
create or replace function public.collections_after_change() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.bank_transaction_id is not null then perform public.try_match_txn(old.bank_transaction_id); end if;
  elsif old.bank_transaction_id is not null and old.bank_transaction_id is distinct from new.bank_transaction_id then
    perform public.try_match_txn(old.bank_transaction_id);
  end if;
  return null;
end;
$$;

drop trigger if exists collections_after on public.collections;
create trigger collections_after after update or delete on public.collections
  for each row execute function public.collections_after_change();

-- ---------- Sửa phiếu Thu (thêm ngân hàng) ----------
drop function if exists public.update_collection(uuid, uuid, bigint, text, date, text, jsonb, text);

create or replace function public.update_collection(
  p_id uuid, p_customer uuid, p_amount bigint, p_method text, p_date date, p_content text, p_items jsonb, p_by text,
  p_bank uuid default null
) returns void
language plpgsql as $fn$
begin
  update public.collections
     set customer_id = p_customer, amount = p_amount, method = p_method, collected_on = p_date,
         content = p_content, bank_account_id = p_bank, updated_at = now(), updated_by_name = p_by
   where id = p_id;
  if not found then
    raise exception 'Không tìm thấy phiếu Thu (có thể đã bị xoá hoặc bạn không có quyền).';
  end if;
  delete from public.collection_items where collection_id = p_id;
  insert into public.collection_items (collection_id, order_id, amount)
  select p_id, (x ->> 'order_id')::uuid, (x ->> 'amount')::bigint
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x;
end;
$fn$;

revoke execute on function public.update_collection(uuid, uuid, bigint, text, date, text, jsonb, text, uuid) from public, anon;
grant execute on function public.update_collection(uuid, uuid, bigint, text, date, text, jsonb, text, uuid) to authenticated;

-- ---------- Khung nhìn giao dịch: thêm lệnh Thu đã khớp ----------
-- Chạy lại file này sau expenses.sql: view đang có thêm cột của file chạy sau thì giữ nguyên, không báo lỗi
-- "cannot drop columns from view" (TECH_DEBT TD-32).
do $$ begin
  create or replace view public.bank_transactions_v with (security_invoker = true) as
  select
    t.*,
    case when t.amount > 0 then 'in' else 'out' end as direction,
    (case when t.amount > 0 then 'THU' else 'CHI' end)
      || '_' || to_char(t.txn_time at time zone 'Asia/Ho_Chi_Minh', 'YYYYMMDD')
      || '_' || regexp_replace(a.account_number, '\D', '', 'g')
      || '_' || abs(t.amount)::text
      || '_STT_' || (row_number() over (
           partition by t.bank_account_id, (t.txn_time at time zone 'Asia/Ho_Chi_Minh')::date, t.amount
           order by t.txn_time, t.seq, t.created_at, t.id))::text as hash_code,
    c.id as collection_id,
    c.collection_no as collection_no
  from public.bank_transactions t
  join public.bank_accounts a on a.id = t.bank_account_id
  left join public.collections c on c.bank_transaction_id = t.id;
exception when invalid_table_definition then
  raise notice 'Giữ nguyên bank_transactions_v (bản đầy đủ hơn từ file chạy sau).';
end $$;

revoke all on public.bank_transactions_v from anon;
grant select on public.bank_transactions_v to authenticated;

-- ---------- Tổng tiền theo bộ lọc: trạng thái theo lệnh Thu đã khớp ----------
create or replace function public.bank_totals(
  p_account uuid, p_from timestamptz default null, p_to timestamptz default null,
  p_q text default null, p_status text default 'all'
) returns table (txn_count bigint, total_in bigint, total_out bigint)
language sql stable security invoker set search_path = public as $$
  select count(*),
         coalesce(sum(t.amount) filter (where t.amount > 0), 0)::bigint,
         coalesce(-sum(t.amount) filter (where t.amount < 0), 0)::bigint
  from public.bank_transactions t
  where t.bank_account_id = p_account
    and (p_from is null or t.txn_time >= p_from)
    and (p_to is null or t.txn_time < p_to)
    and (p_q is null or p_q = '' or t.description ilike '%' || p_q || '%')
    and (p_status = 'all'
         or (p_status = 'matched' and exists (select 1 from public.collections c where c.bank_transaction_id = t.id))
         or (p_status = 'unmatched' and t.amount > 0 and not exists (select 1 from public.collections c where c.bank_transaction_id = t.id)));
$$;

-- ---------- Đối soát ngay các lệnh Thu đã có (nếu đã chọn ngân hàng) ----------
update public.collections set updated_at = updated_at
 where method = 'transfer' and bank_account_id is not null and bank_transaction_id is null;

-- ===== Chi tiền =====
-- ---------- Phiếu chi ----------
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_no bigint generated always as identity,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_by_name text,
  expense_date date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  type text not null check (type in ('salary', 'maintenance', 'fuel', 'advertising', 'utilities', 'other', 'advance')),
  vehicle_id uuid references public.vehicles (id) on delete restrict,
  amount bigint not null check (amount > 0),
  method text not null check (method in ('cash', 'transfer')),
  bank_account_id uuid references public.bank_accounts (id) on delete set null,
  bank_transaction_id uuid references public.bank_transactions (id) on delete set null,
  content text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'paid')),
  approved_at timestamptz,
  approved_by_name text,
  paid_at timestamptz,
  paid_by_name text,
  updated_at timestamptz,
  updated_by_name text,
  check (type not in ('maintenance', 'fuel') or vehicle_id is not null)
);
create index if not exists expenses_date_idx on public.expenses (expense_date desc);
create index if not exists expenses_status_idx on public.expenses (status);
create unique index if not exists expenses_bank_txn_key on public.expenses (bank_transaction_id) where bank_transaction_id is not null;
create index if not exists expenses_match_idx on public.expenses (bank_account_id, amount) where bank_transaction_id is null;

create table if not exists public.expense_photos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  path text not null unique
);
create index if not exists expense_photos_expense_idx on public.expense_photos (expense_id);

-- ---------- Quy trình duyệt và khoá chỉnh sửa ----------
-- Hợp lệ: Chờ duyệt -> Đã duyệt -> Đã thanh toán; hoàn lại từng bước (Đã thanh toán -> Đã duyệt -> Chờ duyệt).
-- Chỉ phiếu "Chờ duyệt" mới sửa / xoá được (ảnh hóa đơn thì thêm bớt được ở mọi trạng thái).
create or replace function public.expenses_a_guard() returns trigger
language plpgsql as $$
declare
  core_changed boolean;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'pending' then
      raise exception 'Chỉ xoá được phiếu chi đang ở trạng thái Chờ duyệt. Hãy hoàn phiếu về Chờ duyệt trước.';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.approved_at := null; new.approved_by_name := null;
    new.paid_at := null; new.paid_by_name := null;
    return new;
  end if;

  core_changed :=
    new.amount is distinct from old.amount or new.method is distinct from old.method
    or new.expense_date is distinct from old.expense_date or new.type is distinct from old.type
    or new.vehicle_id is distinct from old.vehicle_id or new.bank_account_id is distinct from old.bank_account_id
    or new.content is distinct from old.content;

  if new.status is distinct from old.status then
    if not ((old.status = 'pending' and new.status = 'approved')
         or (old.status = 'approved' and new.status in ('paid', 'pending'))
         or (old.status = 'paid' and new.status = 'approved')) then
      raise exception 'Không thể chuyển phiếu chi từ trạng thái % sang %.', old.status, new.status;
    end if;
    if core_changed then
      raise exception 'Không thể vừa đổi trạng thái vừa sửa nội dung phiếu chi.';
    end if;
    if new.status = 'approved' then
      new.approved_at := now();
      new.paid_at := null; new.paid_by_name := null;
    elsif new.status = 'paid' then
      new.paid_at := now();
    else -- về Chờ duyệt
      new.approved_at := null; new.approved_by_name := null;
      new.paid_at := null; new.paid_by_name := null;
    end if;
  elsif core_changed and old.status <> 'pending' then
    raise exception 'Phiếu chi đã duyệt hoặc đã thanh toán, không sửa được. Hãy hoàn phiếu về Chờ duyệt trước.';
  end if;
  return new;
end;
$$;

drop trigger if exists expenses_a_guard on public.expenses;
create trigger expenses_a_guard before insert or update or delete on public.expenses
  for each row execute function public.expenses_a_guard();

-- ---------- Đối chiếu sao kê: dòng sao kê TIỀN RA, cùng ngân hàng, số tiền và ngày ----------
create or replace function public.expenses_b_match() returns trigger
language plpgsql as $$
declare
  t uuid;
begin
  if new.method <> 'transfer' or new.bank_account_id is null then
    new.bank_transaction_id := null;
    return new;
  end if;

  if new.bank_transaction_id is not null then
    if exists (
      select 1 from public.bank_transactions b
      where b.id = new.bank_transaction_id
        and b.bank_account_id = new.bank_account_id
        and b.amount = -new.amount
        and (b.txn_time at time zone 'Asia/Ho_Chi_Minh')::date = new.expense_date
    ) then
      return new;
    end if;
    new.bank_transaction_id := null;
  end if;

  select b.id into t
  from public.bank_transactions b
  where b.bank_account_id = new.bank_account_id
    and b.amount = -new.amount
    and (b.txn_time at time zone 'Asia/Ho_Chi_Minh')::date = new.expense_date
    and not exists (select 1 from public.expenses x where x.bank_transaction_id = b.id and x.id <> new.id)
  order by b.txn_time, b.seq, b.created_at
  limit 1;

  new.bank_transaction_id := t;
  return new;
end;
$$;

drop trigger if exists expenses_b_match on public.expenses;
create trigger expenses_b_match before insert or update on public.expenses
  for each row execute function public.expenses_b_match();

create or replace function public.try_match_txn_out(p_txn uuid) returns void
language plpgsql as $$
declare
  b public.bank_transactions;
  eid uuid;
begin
  select * into b from public.bank_transactions where id = p_txn;
  if not found or b.amount >= 0 then return; end if;
  if exists (select 1 from public.expenses where bank_transaction_id = p_txn) then return; end if;

  select e.id into eid
  from public.expenses e
  where e.bank_transaction_id is null
    and e.method = 'transfer'
    and e.bank_account_id = b.bank_account_id
    and e.amount = -b.amount
    and e.expense_date = (b.txn_time at time zone 'Asia/Ho_Chi_Minh')::date
  order by e.created_at
  limit 1;

  if eid is not null then
    update public.expenses set bank_transaction_id = p_txn where id = eid;
  end if;
end;
$$;

-- Dòng sao kê mới: thử gắn cho lệnh Thu (tiền vào) hoặc phiếu chi (tiền ra)
create or replace function public.bank_txn_after_insert() returns trigger
language plpgsql as $$
begin
  if new.amount > 0 then
    perform public.try_match_txn(new.id);
  else
    perform public.try_match_txn_out(new.id);
  end if;
  return new;
end;
$$;

create or replace function public.expenses_after_change() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.bank_transaction_id is not null then perform public.try_match_txn_out(old.bank_transaction_id); end if;
  elsif old.bank_transaction_id is not null and old.bank_transaction_id is distinct from new.bank_transaction_id then
    perform public.try_match_txn_out(old.bank_transaction_id);
  end if;
  return null;
end;
$$;

drop trigger if exists expenses_after on public.expenses;
create trigger expenses_after after update or delete on public.expenses
  for each row execute function public.expenses_after_change();

-- ---------- Khung nhìn giao dịch: thêm phiếu chi đã khớp ----------
-- Bản đầy đủ nhất của view: xoá rồi tạo lại để chạy lại luôn đúng (view dùng t.*, bảng sao kê có thể đã thêm cột) — TD-32.
drop view if exists public.bank_transactions_v;
create or replace view public.bank_transactions_v with (security_invoker = true) as
select
  t.*,
  case when t.amount > 0 then 'in' else 'out' end as direction,
  (case when t.amount > 0 then 'THU' else 'CHI' end)
    || '_' || to_char(t.txn_time at time zone 'Asia/Ho_Chi_Minh', 'YYYYMMDD')
    || '_' || regexp_replace(a.account_number, '\D', '', 'g')
    || '_' || abs(t.amount)::text
    || '_STT_' || (row_number() over (
         partition by t.bank_account_id, (t.txn_time at time zone 'Asia/Ho_Chi_Minh')::date, t.amount
         order by t.txn_time, t.seq, t.created_at, t.id))::text as hash_code,
  c.id as collection_id,
  c.collection_no as collection_no,
  e.id as expense_id,
  e.expense_no as expense_no
from public.bank_transactions t
join public.bank_accounts a on a.id = t.bank_account_id
left join public.collections c on c.bank_transaction_id = t.id
left join public.expenses e on e.bank_transaction_id = t.id;

revoke all on public.bank_transactions_v from anon;
grant select on public.bank_transactions_v to authenticated;

-- ---------- Tổng tiền theo bộ lọc: "Đã khớp" gồm cả lệnh Thu (tiền vào) và phiếu chi (tiền ra) ----------
create or replace function public.bank_totals(
  p_account uuid, p_from timestamptz default null, p_to timestamptz default null,
  p_q text default null, p_status text default 'all'
) returns table (txn_count bigint, total_in bigint, total_out bigint)
language sql stable security invoker set search_path = public as $$
  select count(*),
         coalesce(sum(t.amount) filter (where t.amount > 0), 0)::bigint,
         coalesce(-sum(t.amount) filter (where t.amount < 0), 0)::bigint
  from public.bank_transactions t
  where t.bank_account_id = p_account
    and (p_from is null or t.txn_time >= p_from)
    and (p_to is null or t.txn_time < p_to)
    and (p_q is null or p_q = '' or t.description ilike '%' || p_q || '%')
    and (p_status = 'all'
         or (p_status = 'matched' and (exists (select 1 from public.collections c where c.bank_transaction_id = t.id)
                                    or exists (select 1 from public.expenses e where e.bank_transaction_id = t.id)))
         or (p_status = 'unmatched' and not exists (select 1 from public.collections c where c.bank_transaction_id = t.id)
                                    and not exists (select 1 from public.expenses e where e.bank_transaction_id = t.id)));
$$;

-- ---------- Kho ảnh hóa đơn (riêng tư, 10 MB/ảnh) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expense-docs', 'expense-docs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ---------- Quyền: chỉ văn phòng (nếu đã có hàm is_staff) hoặc mọi tài khoản đăng nhập ----------
do $$
declare
  t text;
  cond text := case when to_regprocedure('public.is_staff()') is not null then 'public.is_staff()' else 'true' end;
  op text;
begin
  foreach t in array array['expenses', 'expense_photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "staff full access" on public.%I', t);
    execute format('drop policy if exists "staff all" on public.%I', t);
    execute format('create policy "staff all" on public.%I for all to authenticated using (%s) with check (%s)', t, cond, cond);
  end loop;

  foreach op in array array['select', 'insert', 'delete'] loop
    execute format('drop policy if exists %I on storage.objects', 'expense docs ' || op);
  end loop;
  execute format('create policy "expense docs select" on storage.objects for select to authenticated using (bucket_id = ''expense-docs'' and %s)', cond);
  execute format('create policy "expense docs insert" on storage.objects for insert to authenticated with check (bucket_id = ''expense-docs'' and %s)', cond);
  execute format('create policy "expense docs delete" on storage.objects for delete to authenticated using (bucket_id = ''expense-docs'' and %s)', cond);
end $$;

-- ===== Thống kê theo xe =====
create index if not exists orders_plate_idx on public.orders (plate);
create index if not exists expenses_vehicle_idx on public.expenses (vehicle_id);

-- p_from / p_to: khoảng ngày (gồm cả hai đầu); để trống = tất cả thời gian.
--   * Đơn hàng tính theo NGÀY VẬN CHUYỂN (đơn chưa có ngày vận chuyển chỉ nằm trong "tất cả thời gian").
--   * Chi phí tính theo NGÀY CHI của phiếu chi loại nhiên liệu / bảo dưỡng gắn với xe.
-- p_include_pending: false = chỉ tính phiếu chi đã duyệt hoặc đã thanh toán; true = tính cả phiếu chờ duyệt.
create or replace function public.vehicle_stats(
  p_from date default null, p_to date default null, p_include_pending boolean default false
) returns table (vehicle_id uuid, plate text, order_count bigint, revenue bigint, fuel_cost bigint, maintenance_cost bigint)
language sql stable security invoker set search_path = public as $$
  select v.id,
         v.plate,
         coalesce(o.cnt, 0)::bigint,
         coalesce(o.rev, 0)::bigint,
         coalesce(e.fuel, 0)::bigint,
         coalesce(e.maint, 0)::bigint
  from public.vehicles v
  left join lateral (
    select count(*) as cnt, sum(x.fee) as rev
    from public.orders x
    where x.plate = v.plate
      and (p_from is null or x.ship_date >= p_from)
      and (p_to is null or x.ship_date <= p_to)
  ) o on true
  left join lateral (
    select sum(y.amount) filter (where y.type = 'fuel') as fuel,
           sum(y.amount) filter (where y.type = 'maintenance') as maint
    from public.expenses y
    where y.vehicle_id = v.id
      and y.type in ('fuel', 'maintenance')
      and (p_from is null or y.expense_date >= p_from)
      and (p_to is null or y.expense_date <= p_to)
      and (p_include_pending or y.status in ('approved', 'paid'))
  ) e on true
  order by v.plate;
$$;

revoke execute on function public.vehicle_stats(date, date, boolean) from public, anon;
grant execute on function public.vehicle_stats(date, date, boolean) to authenticated;

-- ===== Vai trò lái xe (giữ ở CUỐI file) =====
-- ---------- Bảng vai trò ----------
create table if not exists public.staff_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  role text not null check (role in ('staff', 'sales', 'accountant', 'dispatcher', 'driver')),
  driver_name text,
  created_at timestamptz not null default now(),
  check (role <> 'driver' or coalesce(trim(driver_name), '') <> '')
);

-- Lần chạy đầu: gán quyền văn phòng cho các tài khoản đang có.
-- Chỉ chạy khi CHƯA có ai là văn phòng, nên chạy lại file này không nâng quyền tài khoản mới (VD lái xe).
insert into public.staff_roles (user_id, email, role)
select id, lower(email), 'staff' from auth.users
where not exists (select 1 from public.staff_roles where role = 'staff')
on conflict (user_id) do nothing;

-- ---------- Hàm kiểm tra quyền (security definer để tránh vòng lặp RLS) ----------
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff_roles where user_id = auth.uid() and role = 'staff');
$$;

create or replace function public.my_driver_name() returns text
language sql stable security definer set search_path = public as $$
  select driver_name from public.staff_roles where user_id = auth.uid() and role = 'driver';
$$;

create or replace function public.driver_owns_order(p_order text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.orders o
    where o.id::text = p_order and o.driver is not null and o.driver = public.my_driver_name()
  );
$$;

create or replace function public.driver_sees_customer(p_customer uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders o where o.customer_id = p_customer and o.driver = public.my_driver_name())
      or exists (
        select 1 from public.order_stops s join public.orders o on o.id = s.order_id
        where s.customer_id = p_customer and o.driver = public.my_driver_name()
      );
$$;

create or replace function public.driver_can_delete_file(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.delivery_photos p
    where p.path = p_path and p.uploaded_by = auth.uid() and public.driver_owns_order(p.order_id::text)
  );
$$;

-- Văn phòng phân quyền bằng email (tài khoản phải được tạo trước trong Authentication -> Users)
create or replace function public.assign_role(p_email text, p_role text, p_driver text default null)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not public.is_staff() then
    raise exception 'Bạn không có quyền phân quyền tài khoản.';
  end if;
  if p_role not in ('staff', 'sales', 'accountant', 'dispatcher', 'driver', 'none') then
    raise exception 'Vai trò không hợp lệ.';
  end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then
    raise exception 'Không tìm thấy tài khoản có email này. Hãy tạo tài khoản trong Supabase trước.';
  end if;
  if uid = auth.uid() and p_role <> 'staff' then
    raise exception 'Không thể tự đổi hoặc xoá quyền của chính mình.';
  end if;
  if p_role = 'none' then
    delete from public.staff_roles where user_id = uid;
    return;
  end if;
  if p_role = 'driver' and coalesce(trim(p_driver), '') = '' then
    raise exception 'Vui lòng chọn tên lái xe.';
  end if;
  insert into public.staff_roles (user_id, email, role, driver_name)
  values (uid, lower(trim(p_email)), p_role, case when p_role = 'driver' then trim(p_driver) end)
  on conflict (user_id) do update
    set email = excluded.email, role = excluded.role, driver_name = excluded.driver_name;
end;
$$;

revoke execute on function public.assign_role(text, text, text) from public, anon;
grant execute on function public.assign_role(text, text, text) to authenticated;

-- ---------- RLS bảng vai trò ----------
alter table public.staff_roles enable row level security;
drop policy if exists "read roles" on public.staff_roles;
create policy "read roles" on public.staff_roles
  for select to authenticated using (user_id = auth.uid() or public.is_staff());
-- Không cho ghi trực tiếp; chỉ ghi qua hàm assign_role

-- ---------- Văn phòng: toàn quyền trên mọi bảng (thay cho quyền cũ "mọi tài khoản đăng nhập") ----------
do $$
declare t text;
begin
  foreach t in array array['customers', 'orders', 'order_stops', 'vehicles', 'pickup_points', 'delivery_photos', 'collections', 'collection_items', 'collection_photos', 'bank_accounts', 'bank_transactions', 'expenses', 'expense_photos'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "staff full access" on public.%I', t);
      execute format('drop policy if exists "staff all" on public.%I', t);
      execute format(
        'create policy "staff all" on public.%I for all to authenticated using (public.is_staff()) with check (public.is_staff())', t
      );
    end if;
  end loop;
end $$;

-- ---------- Lái xe: chỉ đọc chuyến của mình ----------
drop policy if exists "driver read own orders" on public.orders;
create policy "driver read own orders" on public.orders
  for select to authenticated using (driver is not null and driver = public.my_driver_name());

drop policy if exists "driver read own stops" on public.order_stops;
create policy "driver read own stops" on public.order_stops
  for select to authenticated using (public.driver_owns_order(order_id::text));

drop policy if exists "driver read own customers" on public.customers;
create policy "driver read own customers" on public.customers
  for select to authenticated using (public.driver_sees_customer(id));

-- Lái xe: xem / tải ảnh chứng từ của chuyến mình, chỉ xoá ảnh do mình tải
drop policy if exists "driver read photos" on public.delivery_photos;
create policy "driver read photos" on public.delivery_photos
  for select to authenticated using (public.driver_owns_order(order_id::text));

drop policy if exists "driver add photos" on public.delivery_photos;
create policy "driver add photos" on public.delivery_photos
  for insert to authenticated with check (
    public.driver_owns_order(order_id::text)
    and uploaded_by = auth.uid()
    and (stop_id is null or exists (select 1 from public.order_stops s where s.id = stop_id and s.order_id = delivery_photos.order_id))
  );

drop policy if exists "driver delete own photos" on public.delivery_photos;
create policy "driver delete own photos" on public.delivery_photos
  for delete to authenticated using (uploaded_by = auth.uid() and public.driver_owns_order(order_id::text));

-- ---------- Kho ảnh delivery-docs (đường dẫn file bắt đầu bằng mã đơn hàng) ----------
drop policy if exists "staff read delivery docs" on storage.objects;
drop policy if exists "staff upload delivery docs" on storage.objects;
drop policy if exists "staff delete delivery docs" on storage.objects;
drop policy if exists "delivery docs read" on storage.objects;
drop policy if exists "delivery docs upload" on storage.objects;
drop policy if exists "delivery docs delete" on storage.objects;

create policy "delivery docs read" on storage.objects
  for select to authenticated using (
    bucket_id = 'delivery-docs' and (public.is_staff() or public.driver_owns_order(split_part(name, '/', 1)))
  );

create policy "delivery docs upload" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'delivery-docs' and (public.is_staff() or public.driver_owns_order(split_part(name, '/', 1)))
  );

create policy "delivery docs delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'delivery-docs' and (public.is_staff() or public.driver_can_delete_file(name))
  );

-- ===== Tạo tài khoản trên website (giữ SAU phần vai trò lái xe) =====

create extension if not exists pgcrypto with schema extensions;

alter table public.staff_roles add column if not exists username text;
alter table public.staff_roles add column if not exists full_name text;

-- Tên miền nội bộ cho tài khoản không có email (người dùng chỉ cần gõ tên đăng nhập)
create or replace function public.login_domain() returns text
language sql immutable as $$ select 'thongnhat.local' $$;

-- ---------- Danh sách mọi tài khoản (kể cả chưa phân quyền) ----------
create or replace function public.list_staff_users()
returns table (user_id uuid, email text, username text, full_name text, role text, driver_name text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_staff() then
    raise exception 'Bạn không có quyền xem danh sách tài khoản.';
  end if;
  return query
    select u.id, u.email::text, r.username,
           coalesce(r.full_name, u.raw_user_meta_data ->> 'full_name'),
           r.role, r.driver_name, u.created_at, u.last_sign_in_at
    from auth.users u
    left join public.staff_roles r on r.user_id = u.id
    order by r.role nulls first, coalesce(r.full_name, u.email);
end;
$$;

-- ---------- Tạo tài khoản ----------
create or replace function public.create_staff_user(p_username text, p_password text, p_role text, p_name text)
returns uuid
language plpgsql security definer set search_path = public, extensions, auth as $$
declare
  uid uuid := gen_random_uuid();
  v_user text := lower(trim(coalesce(p_username, '')));
  v_name text := trim(coalesce(p_name, ''));
  v_email text;
begin
  if not public.is_staff() then
    raise exception 'Bạn không có quyền tạo tài khoản.';
  end if;
  if v_name = '' then
    raise exception 'Vui lòng nhập họ tên.';
  end if;
  if v_user !~ '^[a-z0-9._-]{2,30}$' then
    raise exception 'Tên đăng nhập chỉ gồm chữ không dấu, số, dấu chấm hoặc gạch (2–30 ký tự), ví dụ: trang';
  end if;
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'Mật khẩu cần ít nhất 6 ký tự.';
  end if;
  if p_role not in ('staff', 'sales', 'accountant', 'dispatcher', 'driver') then
    raise exception 'Vai trò không hợp lệ.';
  end if;
  if p_role = 'driver' and exists (select 1 from public.staff_roles where role = 'driver' and lower(driver_name) = lower(v_name)) then
    raise exception 'Đã có lái xe tên "%". Hãy thêm chữ phân biệt, ví dụ "% (2)".', v_name, v_name;
  end if;

  v_email := v_user || '@' || public.login_domain();
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Tên đăng nhập "%" đã có người dùng.', v_user;
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change_token_current,
    email_change, reauthentication_token, phone_change, phone_change_token
  ) values (
    '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', v_email,
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('full_name', v_name), now(), now(),
    '', '', '', '', '', '', '', ''
  );

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text,
          jsonb_build_object('sub', uid::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());

  insert into public.staff_roles (user_id, email, username, full_name, role, driver_name)
  values (uid, v_email, v_user, v_name, p_role, case when p_role = 'driver' then v_name end);

  return uid;
end;
$$;

-- ---------- Đổi mật khẩu ----------
create or replace function public.set_staff_password(p_user_id uuid, p_password text)
returns void
language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if not public.is_staff() then
    raise exception 'Bạn không có quyền đổi mật khẩu.';
  end if;
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'Mật khẩu cần ít nhất 6 ký tự.';
  end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() where id = p_user_id;
  if not found then
    raise exception 'Không tìm thấy tài khoản.';
  end if;
end;
$$;

-- ---------- Đổi họ tên / vai trò (role 'none' = thu hồi quyền) ----------
create or replace function public.update_staff_user(p_user_id uuid, p_role text, p_name text)
returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  old_driver text;
  v_email text;
begin
  if not public.is_staff() then
    raise exception 'Bạn không có quyền sửa tài khoản.';
  end if;
  if p_user_id = auth.uid() and p_role <> 'staff' then
    raise exception 'Không thể tự đổi hoặc thu hồi quyền của chính mình.';
  end if;
  if p_role not in ('staff', 'sales', 'accountant', 'dispatcher', 'driver', 'none') then
    raise exception 'Vai trò không hợp lệ.';
  end if;
  select email into v_email from auth.users where id = p_user_id;
  if v_email is null then
    raise exception 'Không tìm thấy tài khoản.';
  end if;
  if p_role = 'none' then
    delete from public.staff_roles where user_id = p_user_id;
    return;
  end if;
  if v_name = '' then
    raise exception 'Vui lòng nhập họ tên.';
  end if;
  if p_role = 'driver' and exists (
    select 1 from public.staff_roles where role = 'driver' and lower(driver_name) = lower(v_name) and user_id <> p_user_id
  ) then
    raise exception 'Đã có lái xe khác tên "%".', v_name;
  end if;

  select driver_name into old_driver from public.staff_roles where user_id = p_user_id and role = 'driver';

  insert into public.staff_roles (user_id, email, full_name, role, driver_name)
  values (p_user_id, lower(v_email), v_name, p_role, case when p_role = 'driver' then v_name end)
  on conflict (user_id) do update
    set full_name = excluded.full_name, role = excluded.role, driver_name = excluded.driver_name;

  -- Lái xe đổi tên: cập nhật luôn các đơn đã giao cho người này để họ vẫn thấy chuyến của mình
  if old_driver is not null and p_role = 'driver' and old_driver <> v_name then
    update public.orders set driver = v_name where driver = old_driver;
  end if;
end;
$$;

-- ---------- Xoá tài khoản ----------
create or replace function public.delete_staff_user(p_user_id uuid)
returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_staff() then
    raise exception 'Bạn không có quyền xoá tài khoản.';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Không thể tự xoá tài khoản của chính mình.';
  end if;
  delete from auth.users where id = p_user_id; -- staff_roles tự xoá theo
end;
$$;

-- Chỉ người đã đăng nhập mới gọi được (bên trong hàm còn kiểm tra quyền văn phòng)
revoke execute on function public.list_staff_users() from public, anon;
revoke execute on function public.create_staff_user(text, text, text, text) from public, anon;
revoke execute on function public.set_staff_password(uuid, text) from public, anon;
revoke execute on function public.update_staff_user(uuid, text, text) from public, anon;
revoke execute on function public.delete_staff_user(uuid) from public, anon;
grant execute on function public.list_staff_users() to authenticated;
grant execute on function public.create_staff_user(text, text, text, text) to authenticated;
grant execute on function public.set_staff_password(uuid, text) to authenticated;
grant execute on function public.update_staff_user(uuid, text, text) to authenticated;
grant execute on function public.delete_staff_user(uuid) to authenticated;

-- ===== Kế hoạch chạy xe =====
alter table public.orders add column if not exists trip_seq int check (trip_seq > 0);
alter table public.orders add column if not exists trip_period text;
alter table public.orders drop constraint if exists orders_trip_period_check;
alter table public.orders add constraint orders_trip_period_check check (trip_period in ('am', 'pm', 'eve'));
create index if not exists orders_plan_idx on public.orders (plate, ship_date, trip_seq);

-- Đánh lại số thứ tự 1..n cho các chuyến của một xe trong một ngày theo thứ tự Sáng -> Chiều -> chưa chọn buổi,
-- đưa chuyến p_order vào vị trí p_pos (đếm trong cùng buổi; null = cuối buổi)
create or replace function public.plan_resequence(p_plate text, p_date date, p_order uuid, p_pos int)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_period text;
  ids uuid[] := '{}';
  band uuid[];
  b text;
begin
  if p_order is not null then
    select trip_period into v_period from public.orders where id = p_order;
  end if;
  foreach b in array array['am', 'pm', 'eve', ''] loop
    select coalesce(array_agg(id order by trip_seq nulls last, order_no), '{}') into band
    from public.orders
    where plate = p_plate and ship_date = p_date and (p_order is null or id <> p_order)
      and coalesce(trip_period, '') = b;
    if p_order is not null and coalesce(v_period, '') = b then
      if p_pos is null or p_pos > coalesce(array_length(band, 1), 0) then
        band := band || p_order;
      else
        band := band[1:greatest(p_pos, 1) - 1] || p_order || band[greatest(p_pos, 1):];
      end if;
    end if;
    ids := ids || band;
  end loop;
  update public.orders o set trip_seq = t.n from unnest(ids) with ordinality as t(id, n) where o.id = t.id;
end;
$$;
revoke execute on function public.plan_resequence(text, date, uuid, int) from public, anon, authenticated;

-- Xếp một đơn vào xe + ngày + buổi + vị trí; p_plate rỗng = bỏ xếp lịch (đơn quay về danh sách chưa xếp)
drop function if exists public.plan_assign(uuid, text, text, date, int);
create or replace function public.plan_assign(p_order uuid, p_plate text, p_driver text, p_date date, p_pos int default null, p_period text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  old_plate text;
  old_date date;
  v_tons numeric;
  v_period text := nullif(trim(coalesce(p_period, '')), '');
begin
  select role into v_role from public.staff_roles where user_id = auth.uid();
  if v_role is null or v_role not in ('staff', 'dispatcher') then
    raise exception 'Chỉ Admin hoặc Điều phối xe mới được sửa kế hoạch chạy xe.';
  end if;
  if v_period is not null and v_period not in ('am', 'pm', 'eve') then
    raise exception 'Buổi chạy không hợp lệ (chỉ Sáng, Chiều hoặc Tối).';
  end if;
  select plate, ship_date into old_plate, old_date from public.orders where id = p_order;
  if not found then
    raise exception 'Không tìm thấy đơn hàng.';
  end if;

  if coalesce(trim(p_plate), '') = '' then
    update public.orders set plate = null, trip_seq = null, trip_period = null, driver = nullif(trim(coalesce(p_driver, '')), '') where id = p_order;
  else
    if p_date is null then
      raise exception 'Vui lòng chọn ngày chạy.';
    end if;
    select payload_tons into v_tons from public.vehicles where plate = p_plate;
    if not found then
      raise exception 'Xe % không có trong Danh sách xe.', p_plate;
    end if;
    update public.orders
       set plate = p_plate, ship_date = p_date, driver = nullif(trim(coalesce(p_driver, '')), ''),
           truck = case when v_tons is null then truck else 'Xe ' || v_tons::float8::text || ' tấn' end,
           trip_period = v_period, trip_seq = null
     where id = p_order;
    perform public.plan_resequence(p_plate, p_date, p_order, p_pos);
  end if;

  -- Dồn lại số thứ tự ở ô cũ (xe + ngày cũ) nếu chuyến đã rời đi
  if old_plate is not null and old_date is not null and (old_plate is distinct from nullif(trim(coalesce(p_plate, '')), '') or old_date is distinct from p_date) then
    perform public.plan_resequence(old_plate, old_date, null, null);
  end if;
end;
$$;
revoke execute on function public.plan_assign(uuid, text, text, date, int, text) from public, anon;
grant execute on function public.plan_assign(uuid, text, text, date, int, text) to authenticated;

-- Đổi thứ tự các chuyến trong một ô (xe + ngày): truyền danh sách mã đơn theo thứ tự mới
create or replace function public.plan_reorder(p_orders uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare v_role text;
begin
  select role into v_role from public.staff_roles where user_id = auth.uid();
  if v_role is null or v_role not in ('staff', 'dispatcher') then
    raise exception 'Chỉ Admin hoặc Điều phối xe mới được sửa kế hoạch chạy xe.';
  end if;
  update public.orders o set trip_seq = t.n from unnest(p_orders) with ordinality as t(id, n) where o.id = t.id;
end;
$$;
revoke execute on function public.plan_reorder(uuid[]) from public, anon;
grant execute on function public.plan_reorder(uuid[]) to authenticated;

-- ===== Trạng thái đơn hàng =====
alter table public.orders add column if not exists status text not null default 'incomplete';
alter table public.orders add column if not exists completed_at timestamptz;
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in ('incomplete', 'done'));
create index if not exists orders_status_idx on public.orders (status);

alter table public.order_stops add column if not exists status text not null default 'incomplete';
alter table public.order_stops add column if not exists completed_at timestamptz;
alter table public.order_stops drop constraint if exists order_stops_status_check;
alter table public.order_stops add constraint order_stops_status_check check (status in ('incomplete', 'done'));

-- Bản cũ (đổi trạng thái thủ công) không còn dùng
drop function if exists public.set_order_status(uuid, boolean);
drop trigger if exists orders_status_check on public.orders;
drop function if exists public.orders_check_status();

-- Điểm trả có chứng từ chưa?
create or replace function public.stop_is_done(p_stop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.delivery_photos p where p.stop_id = p_stop);
$$;

-- Đơn đã hoàn thành chưa? (1 điểm: có chứng từ; nhiều điểm: mọi điểm trả đều có chứng từ)
create or replace function public.order_is_done(p_order uuid, p_type text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when coalesce(p_type, 'single') = 'multi' then
      exists (select 1 from public.order_stops s where s.order_id = p_order)
      and not exists (select 1 from public.order_stops s where s.order_id = p_order and not public.stop_is_done(s.id))
    else exists (select 1 from public.delivery_photos p where p.order_id = p_order)
  end;
$$;

-- Trước khi ghi đơn / điểm trả: luôn đặt lại trạng thái theo chứng từ
create or replace function public.orders_force_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare was_done boolean := false;
begin
  if tg_op = 'UPDATE' then was_done := (old.status = 'done'); end if;
  if public.order_is_done(new.id, new.order_type) then
    new.status := 'done';
    if not was_done or new.completed_at is null then new.completed_at := now(); else new.completed_at := old.completed_at; end if;
  else
    new.status := 'incomplete';
    new.completed_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_force_status on public.orders;
create trigger orders_force_status before insert or update on public.orders
  for each row execute function public.orders_force_status();

create or replace function public.order_stops_force_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare was_done boolean := false;
begin
  if tg_op = 'UPDATE' then was_done := (old.status = 'done'); end if;
  if public.stop_is_done(new.id) then
    new.status := 'done';
    if not was_done or new.completed_at is null then new.completed_at := now(); else new.completed_at := old.completed_at; end if;
  else
    new.status := 'incomplete';
    new.completed_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists order_stops_force_status on public.order_stops;
create trigger order_stops_force_status before insert or update on public.order_stops
  for each row execute function public.order_stops_force_status();

-- Thêm / xoá chứng từ -> tính lại điểm trả và đơn
create or replace function public.delivery_photos_refresh_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_order uuid; v_stop uuid;
begin
  if tg_op = 'DELETE' then v_order := old.order_id; v_stop := old.stop_id;
  else v_order := new.order_id; v_stop := new.stop_id; end if;
  if v_stop is not null then
    update public.order_stops set status = status where id = v_stop;
  end if;
  update public.orders set status = status where id = v_order;
  return null;
end;
$$;
drop trigger if exists delivery_photos_status on public.delivery_photos;
create trigger delivery_photos_status after insert or delete on public.delivery_photos
  for each row execute function public.delivery_photos_refresh_status();

-- Thêm / bớt điểm trả -> tính lại đơn cha
create or replace function public.order_stops_refresh_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    update public.orders set status = status where id = old.order_id;
  else
    update public.orders set status = status where id = new.order_id;
  end if;
  return null;
end;
$$;
drop trigger if exists order_stops_refresh on public.order_stops;
create trigger order_stops_refresh after insert or delete on public.order_stops
  for each row execute function public.order_stops_refresh_order();

-- Tính lại cho dữ liệu đã có (đơn cũ đã có chứng từ sẽ tự thành Hoàn thành)
update public.order_stops set status = status;
update public.orders set status = status;

-- ===== Tổng tiền mọi ngân hàng =====
create or replace function public.bank_totals(
  p_account uuid, p_from timestamptz default null, p_to timestamptz default null,
  p_q text default null, p_status text default 'all'
) returns table (txn_count bigint, total_in bigint, total_out bigint)
language sql stable security invoker set search_path = public as $$
  select count(*),
         coalesce(sum(t.amount) filter (where t.amount > 0), 0)::bigint,
         coalesce(-sum(t.amount) filter (where t.amount < 0), 0)::bigint
  from public.bank_transactions t
  where (p_account is null or t.bank_account_id = p_account)
    and (p_from is null or t.txn_time >= p_from)
    and (p_to is null or t.txn_time < p_to)
    and (p_q is null or p_q = '' or t.description ilike '%' || p_q || '%')
    and (p_status = 'all'
         or (p_status = 'matched' and (exists (select 1 from public.collections c where c.bank_transaction_id = t.id)
                                    or exists (select 1 from public.expenses e where e.bank_transaction_id = t.id)))
         or (p_status = 'unmatched' and not exists (select 1 from public.collections c where c.bank_transaction_id = t.id)
                                    and not exists (select 1 from public.expenses e where e.bank_transaction_id = t.id)));
$$;

-- ===== Thông tin cá nhân (ảnh đại diện) =====
alter table public.staff_roles add column if not exists avatar_path text;

-- Kho ảnh đại diện (công khai để hiện ảnh nhanh; mỗi người chỉ ghi được vào thư mục của chính mình)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars insert own" on storage.objects;
drop policy if exists "avatars update own" on storage.objects;
drop policy if exists "avatars delete own" on storage.objects;
create policy "avatars insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);
create policy "avatars update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);
create policy "avatars delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);

-- Tự cập nhật hồ sơ: ảnh đại diện; họ tên (trừ lái xe — tên lái xe gắn với các đơn đã giao, Admin đổi ở trang Tài khoản)
create or replace function public.update_my_profile(p_full_name text, p_avatar_path text)
returns void language plpgsql security definer set search_path = public as $$
declare v_role text; v_name text := nullif(trim(coalesce(p_full_name, '')), '');
begin
  select role into v_role from public.staff_roles where user_id = auth.uid();
  if v_role is null then
    raise exception 'Tài khoản chưa được phân quyền.';
  end if;
  if p_avatar_path is not null and p_avatar_path <> '' and split_part(p_avatar_path, '/', 1) <> auth.uid()::text then
    raise exception 'Ảnh đại diện không hợp lệ.';
  end if;
  update public.staff_roles
     set avatar_path = nullif(p_avatar_path, ''),
         full_name = case when v_role = 'driver' or v_name is null then full_name else v_name end
   where user_id = auth.uid();
end;
$$;
revoke execute on function public.update_my_profile(text, text) from public, anon;
grant execute on function public.update_my_profile(text, text) to authenticated;

-- ===== Phân quyền theo vai trò (giữ ở CUỐI file) =====
--   driver      = Lái xe: chỉ thấy chuyến của mình (không đổi)

-- ---------- Cho phép giá trị vai trò mới ----------
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.staff_roles'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%ARRAY%'
  loop
    execute format('alter table public.staff_roles drop constraint %I', c);
  end loop;
  alter table public.staff_roles add constraint staff_roles_role_check
    check (role in ('staff', 'sales', 'accountant', 'dispatcher', 'driver'));
end $$;

-- ---------- Khách hàng thuộc nhân viên kinh doanh nào; người tạo đơn ----------
alter table public.customers add column if not exists sales_user_id uuid references auth.users (id) on delete set null;
create index if not exists customers_sales_idx on public.customers (sales_user_id);
alter table public.orders add column if not exists created_by uuid default auth.uid();

-- ---------- Hàm kiểm tra quyền ----------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.staff_roles where user_id = auth.uid();
$$;
create or replace function public.is_office() returns boolean   -- Admin, Kinh doanh, Kế toán, Điều phối
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('staff', 'sales', 'accountant', 'dispatcher'), false);
$$;
create or replace function public.sees_all() returns boolean    -- xem toàn bộ khách / đơn / phiếu Thu
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('staff', 'accountant', 'dispatcher'), false);
$$;
create or replace function public.is_sales() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'sales', false);
$$;
create or replace function public.is_fin() returns boolean     -- Admin + Kế toán
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('staff', 'accountant'), false);
$$;

create or replace function public.sales_owns_customer(p_customer uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_customer is not null and exists (select 1 from public.customers where id = p_customer and sales_user_id = auth.uid());
$$;
create or replace function public.sales_sees_order(p_order uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders o where o.id = p_order and (o.created_by = auth.uid() or public.sales_owns_customer(o.customer_id)))
      or exists (select 1 from public.order_stops s where s.order_id = p_order and public.sales_owns_customer(s.customer_id));
$$;
create or replace function public.can_see_order(p_order uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.sees_all() or (public.is_sales() and public.sales_sees_order(p_order));
$$;
create or replace function public.can_see_order_text(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then public.can_see_order(p::uuid) else false end;
$$;
create or replace function public.sales_owns_collection(p_collection uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.collections c where c.id = p_collection and public.sales_owns_customer(c.customer_id));
$$;
create or replace function public.can_see_expense(p_expense uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_fin() or exists (select 1 from public.expenses e where e.id = p_expense and e.created_by = auth.uid());
$$;

-- Kinh doanh chỉ thêm được điểm trả vào đơn DO MÌNH TẠO (không gắn vào đơn của người khác)
create or replace function public.sales_created_order(p_order uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders o where o.id = p_order and o.created_by = auth.uid());
$$;

-- Admin hoặc Điều phối: được thêm đơn cho mọi khách và sửa đơn (Kế toán chỉ xem đơn). Xem docs/spec/don-hang.md REQ-03, REQ-04
create or replace function public.can_edit_order() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('staff', 'dispatcher'), false);
$$;

-- Quyền với ảnh trong kho theo đường dẫn "<mã phiếu>/<tên file>": ai thấy phiếu nào thì chỉ thấy ảnh của phiếu đó
create or replace function public.path_uuid(p text) returns uuid
language sql immutable set search_path = public as $$
  select case when split_part(p, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p, '/', 1)::uuid end;
$$;
create or replace function public.can_see_bill_file(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.sees_all() or (public.is_sales() and public.sales_owns_collection(public.path_uuid(p_name)));
$$;
create or replace function public.can_see_expense_file(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_office() and public.path_uuid(p_name) is not null and public.can_see_expense(public.path_uuid(p_name));
$$;
-- Giao diện xoá phiếu chi TRƯỚC rồi mới xoá ảnh: lúc đó phiếu không còn, nên cho người đã tải ảnh lên dọn ảnh của chính mình
create or replace function public.is_own_orphan_expense_file(p_name text, p_owner text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_office() and p_owner = auth.uid()::text
     and public.path_uuid(p_name) is not null
     and not exists (select 1 from public.expenses e where e.id = public.path_uuid(p_name));
$$;

-- Nhân viên phụ trách (sales_user_id) mặc định là NGƯỜI TẠO khách hàng (mọi vai trò); chỉ Admin được đổi / giao lại
create or replace function public.customers_set_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not public.is_staff() or new.sales_user_id is null then new.sales_user_id := auth.uid(); end if;
  elsif not public.is_staff() then
    new.sales_user_id := old.sales_user_id;
  end if;
  return new;
end;
$$;
drop trigger if exists customers_owner on public.customers;
create trigger customers_owner before insert or update on public.customers
  for each row execute function public.customers_set_owner();

-- Các hàm trigger (đối soát sao kê, cấp mã điểm trả...) phải chạy được khi người thao tác không có quyền sửa bảng liên quan
do $$
declare s text;
begin
  foreach s in array array[
    'public.collections_match_before()', 'public.try_match_txn(uuid)', 'public.bank_txn_after_insert()',
    'public.collections_after_change()', 'public.expenses_b_match()', 'public.try_match_txn_out(uuid)',
    'public.expenses_after_change()', 'public.expenses_a_guard()', 'public.order_stops_assign_no()',
    'public.order_stops_keep_no()', 'public.check_collection_item()'
  ] loop
    if to_regprocedure(s) is not null then
      execute format('alter function %s security definer set search_path = public', s);
    end if;
  end loop;
end $$;

-- ---------- Xoá chính sách cũ (giữ nguyên chính sách của lái xe) ----------
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname from pg_policies
    where schemaname = 'public'
      and tablename in ('customers', 'orders', 'order_stops', 'vehicles', 'pickup_points', 'delivery_photos', 'collections',
                        'collection_items', 'collection_photos', 'bank_accounts', 'bank_transactions', 'expenses', 'expense_photos')
      and (policyname in ('staff all', 'staff full access', 'office read', 'dispatcher read') or policyname like 'rbac %')
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

drop policy if exists "read roles" on public.staff_roles;
create policy "read roles" on public.staff_roles
  for select to authenticated using (user_id = auth.uid() or public.is_office());

-- ---------- Khách hàng ----------
create policy "rbac select" on public.customers for select to authenticated
  using (public.sees_all() or (public.is_sales() and sales_user_id = auth.uid()));
create policy "rbac insert" on public.customers for insert to authenticated with check (public.is_office());
create policy "rbac update" on public.customers for update to authenticated
  using (public.is_staff() or (public.is_sales() and sales_user_id = auth.uid()))
  with check (public.is_staff() or (public.is_sales() and sales_user_id = auth.uid()));
create policy "rbac delete" on public.customers for delete to authenticated using (public.is_staff());

-- ---------- Đơn hàng ----------
create policy "rbac select" on public.orders for select to authenticated
  using (public.sees_all() or (public.is_sales() and (created_by = auth.uid() or public.sales_sees_order(id))));
create policy "rbac insert" on public.orders for insert to authenticated
  with check (
    public.can_edit_order()
    or (public.is_sales() and (customer_id is null or public.sales_owns_customer(customer_id)))
  );
create policy "rbac update" on public.orders for update to authenticated using (public.can_edit_order()) with check (public.can_edit_order());
create policy "rbac delete" on public.orders for delete to authenticated using (public.is_staff());

create policy "rbac select" on public.order_stops for select to authenticated
  using (public.sees_all() or (public.is_sales() and (public.sales_owns_customer(customer_id) or public.sales_sees_order(order_id))));
create policy "rbac insert" on public.order_stops for insert to authenticated
  with check (
    public.can_edit_order()
    or (public.is_sales() and public.sales_owns_customer(customer_id) and public.sales_created_order(order_id))
  );
create policy "rbac update" on public.order_stops for update to authenticated using (public.can_edit_order()) with check (public.can_edit_order());
create policy "rbac delete" on public.order_stops for delete to authenticated using (public.can_edit_order());

-- Ảnh chứng từ giao hàng: ai thấy đơn thì xem / tải / xoá được ảnh của đơn đó
create policy "rbac all" on public.delivery_photos for all to authenticated
  using (public.can_see_order(order_id)) with check (public.can_see_order(order_id));

-- Điểm lấy hàng đã lưu: mọi vai trò văn phòng
create policy "rbac all" on public.pickup_points for all to authenticated
  using (public.is_office()) with check (public.is_office());

-- ---------- Danh sách xe / Ngân hàng ----------
-- Mọi vai trò văn phòng đọc được danh sách xe và tài khoản ngân hàng để CHỌN trong form đơn / Thu / Chi (không có menu riêng)
create policy "rbac select" on public.vehicles for select to authenticated using (public.is_office());
create policy "rbac write" on public.vehicles for all to authenticated
  using (public.my_role() in ('staff', 'accountant', 'dispatcher')) with check (public.my_role() in ('staff', 'accountant', 'dispatcher'));

create policy "rbac select" on public.bank_accounts for select to authenticated using (public.is_office());
create policy "rbac write" on public.bank_accounts for all to authenticated using (public.is_fin()) with check (public.is_fin());
-- Sao kê: xem, thêm, sửa (chỉ cột khách hàng — trigger a1_guard của khoa-sao-ke.sql chặn phần còn lại); KHÔNG có quyền xoá
create policy "rbac select" on public.bank_transactions for select to authenticated using (public.is_fin());
create policy "rbac insert" on public.bank_transactions for insert to authenticated with check (public.is_fin());
create policy "rbac update" on public.bank_transactions for update to authenticated using (public.is_fin()) with check (public.is_fin());

-- ---------- Thu tiền ----------
create policy "rbac select" on public.collections for select to authenticated
  using (public.sees_all() or (public.is_sales() and public.sales_owns_customer(customer_id)));
create policy "rbac insert" on public.collections for insert to authenticated
  with check (public.is_staff() or (public.is_sales() and public.sales_owns_customer(customer_id)));
create policy "rbac update" on public.collections for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "rbac delete" on public.collections for delete to authenticated using (public.is_staff());

create policy "rbac select" on public.collection_items for select to authenticated
  using (public.sees_all() or (public.is_sales() and public.sales_owns_collection(collection_id)));
create policy "rbac insert" on public.collection_items for insert to authenticated
  with check (public.is_staff() or (public.is_sales() and public.sales_owns_collection(collection_id)));
create policy "rbac update" on public.collection_items for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "rbac delete" on public.collection_items for delete to authenticated using (public.is_staff());

create policy "rbac select" on public.collection_photos for select to authenticated
  using (public.sees_all() or (public.is_sales() and public.sales_owns_collection(collection_id)));
create policy "rbac insert" on public.collection_photos for insert to authenticated
  with check (public.is_staff() or (public.is_sales() and public.sales_owns_collection(collection_id)));
create policy "rbac update" on public.collection_photos for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "rbac delete" on public.collection_photos for delete to authenticated using (public.is_staff());

-- ---------- Chi tiền: Admin + Kế toán thấy và làm tất cả; vai trò khác chỉ thấy / làm với lệnh Chi của chính mình ----------
create policy "rbac select" on public.expenses for select to authenticated
  using (public.is_fin() or (public.is_office() and created_by = auth.uid()));
create policy "rbac insert" on public.expenses for insert to authenticated
  with check (public.is_office() and created_by = auth.uid());
create policy "rbac update" on public.expenses for update to authenticated
  using (public.is_fin() or (public.is_office() and created_by = auth.uid() and status = 'pending'))
  with check (public.is_fin() or (public.is_office() and created_by = auth.uid() and status = 'pending'));
create policy "rbac delete" on public.expenses for delete to authenticated
  using (public.is_fin() or (public.is_office() and created_by = auth.uid() and status = 'pending'));

create policy "rbac all" on public.expense_photos for all to authenticated
  using (public.is_office() and public.can_see_expense(expense_id)) with check (public.is_office() and public.can_see_expense(expense_id));

-- ---------- Kho ảnh ----------
drop policy if exists "delivery docs read" on storage.objects;
drop policy if exists "delivery docs upload" on storage.objects;
drop policy if exists "delivery docs delete" on storage.objects;
create policy "delivery docs read" on storage.objects
  for select to authenticated using (
    bucket_id = 'delivery-docs' and (public.can_see_order_text(split_part(name, '/', 1)) or public.driver_owns_order(split_part(name, '/', 1)))
  );
create policy "delivery docs upload" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'delivery-docs' and (public.can_see_order_text(split_part(name, '/', 1)) or public.driver_owns_order(split_part(name, '/', 1)))
  );
create policy "delivery docs delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'delivery-docs' and (public.can_see_order_text(split_part(name, '/', 1)) or public.driver_can_delete_file(name))
  );

drop policy if exists "collection bills select" on storage.objects;
drop policy if exists "collection bills insert" on storage.objects;
drop policy if exists "collection bills delete" on storage.objects;
create policy "collection bills select" on storage.objects for select to authenticated
  using (bucket_id = 'collection-bills' and public.can_see_bill_file(name));
create policy "collection bills insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'collection-bills' and public.my_role() in ('staff', 'sales') and public.can_see_bill_file(name));
create policy "collection bills delete" on storage.objects for delete to authenticated
  using (bucket_id = 'collection-bills' and public.is_staff());

drop policy if exists "expense docs select" on storage.objects;
drop policy if exists "expense docs insert" on storage.objects;
drop policy if exists "expense docs delete" on storage.objects;
create policy "expense docs select" on storage.objects for select to authenticated
  using (bucket_id = 'expense-docs' and (public.can_see_expense_file(name) or public.is_own_orphan_expense_file(name, owner_id)));
create policy "expense docs insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'expense-docs' and public.can_see_expense_file(name));
create policy "expense docs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'expense-docs' and (public.can_see_expense_file(name) or public.is_own_orphan_expense_file(name, owner_id)));

-- ---------- Thu hồi quyền gọi hàm quyền cao (security definer) của người chưa đăng nhập ----------
-- Hàm nội bộ (trigger, đối soát...) chỉ được gọi từ bên trong database, không ai gọi trực tiếp qua API.
-- Trigger vẫn chạy bình thường: Postgres không xét quyền EXECUTE của người thao tác khi trigger chạy.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig,
           (p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype)
            or p.proname in ('try_match_txn', 'try_match_txn_out', 'plan_resequence', 'order_is_done', 'stop_is_done')) as internal
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
      and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    if r.internal then
      execute format('revoke execute on function %s from authenticated', r.sig);
    else
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;
  end loop;
end $$;


-- ===== Bảng chấm công & lương lái xe (cham-cong.sql) =====
create table if not exists public.attendance (
  driver_name text not null,
  work_date date not null,
  status text not null check (status in ('full', 'half', 'leave', 'off')),
  note text,
  updated_at timestamptz not null default now(),
  primary key (driver_name, work_date)
);

-- Lương cơ bản của từng lái xe: lương tháng chia cho số ngày công chuẩn = lương 1 ngày công
create table if not exists public.driver_pay (
  driver_name text primary key,
  monthly_salary bigint not null default 0 check (monthly_salary >= 0),
  std_days numeric(4, 1) not null default 26 check (std_days > 0),
  updated_at timestamptz not null default now()
);

-- Các khoản cộng / trừ theo từng tháng khi chốt lương
create table if not exists public.payroll_month (
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  driver_name text not null,
  allowance bigint not null default 0,     -- phụ cấp / thưởng khác (cộng)
  advance bigint not null default 0,       -- đã tạm ứng (trừ)
  deduction bigint not null default 0,     -- khấu trừ khác: phạt, bảo hiểm... (trừ)
  note text,
  updated_at timestamptz not null default now(),
  primary key (month, driver_name)
);

alter table public.attendance enable row level security;
alter table public.driver_pay enable row level security;
alter table public.payroll_month enable row level security;

drop policy if exists "fin all" on public.attendance;
drop policy if exists "fin all" on public.driver_pay;
drop policy if exists "fin all" on public.payroll_month;
create policy "fin all" on public.attendance for all to authenticated using (public.is_fin()) with check (public.is_fin());
create policy "fin all" on public.driver_pay for all to authenticated using (public.is_fin()) with check (public.is_fin());
create policy "fin all" on public.payroll_month for all to authenticated using (public.is_fin()) with check (public.is_fin());

create table if not exists public.night_trips (
  driver_name text not null,
  work_date date not null,
  trips_35 int not null default 0 check (trips_35 >= 0),
  trips_7 int not null default 0 check (trips_7 >= 0),
  updated_at timestamptz not null default now(),
  primary key (driver_name, work_date)
);
alter table public.night_trips enable row level security;
drop policy if exists "fin all" on public.night_trips;
create policy "fin all" on public.night_trips for all to authenticated using (public.is_fin()) with check (public.is_fin());

-- ===== Lần đổ dầu và phiếu chi chờ nhập tiền (do-dau.sql) =====
-- Người dùng nhập số tiền -> tạo phiếu chi bình thường (expenses.fuel_refill_id trỏ về lần đổ), trạng thái Chờ duyệt.
-- Xoá phiếu chi đó thì lần đổ quay lại "Chờ nhập tiền".

-- Từ ngày này trở đi mỗi lần đổ dầu mới sinh phiếu chờ nhập tiền; trước đó chỉ ghi lại để đếm số lượt. Muốn đổi thì sửa ngày rồi chạy lại.
create or replace function public.fuel_voucher_from() returns date
language sql immutable set search_path = public as $$ select date '2026-11-25' $$;

create table if not exists public.fuel_refills (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  refilled_at timestamptz not null,
  litres numeric(7, 1) not null check (litres > 0 and litres <= 1000),
  address text,
  estimated boolean not null default false,       -- true: chỉ biết ngày và số lít, không rõ giờ đổ
  needs_voucher boolean not null default true,    -- false: đổ trước ngày bật tính năng, không sinh phiếu chi
  expense_id uuid references public.expenses (id) on delete set null,
  skipped_at timestamptz,                         -- bỏ qua, không lập phiếu chi (VD đã có phiếu nhập tay)
  skipped_by_name text
);
create index if not exists fuel_refills_vehicle_idx on public.fuel_refills (vehicle_id, refilled_at);
create index if not exists fuel_refills_expense_idx on public.fuel_refills (expense_id);

alter table public.expenses add column if not exists fuel_refill_id uuid;
create unique index if not exists expenses_fuel_refill_key on public.expenses (fuel_refill_id) where fuel_refill_id is not null;

-- Chỉ Admin, Kế toán, Điều phối xe xem được. Ghi chỉ qua các hàm bên dưới.
alter table public.fuel_refills enable row level security;
drop policy if exists "refill select" on public.fuel_refills;
create policy "refill select" on public.fuel_refills for select to authenticated using (public.sees_all());
revoke insert, update, delete, truncate on public.fuel_refills from anon, authenticated;

-- Ghi các lần đổ dầu mới. p_rows: [{ vehicle_id, refilled_at, litres, address, estimated }]. Lần đã ghi thì bỏ qua. Trả về số dòng thêm mới.
create or replace function public.record_fuel_refills(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_day date;
  n int := 0;
begin
  if not public.sees_all() then
    raise exception 'Bạn không có quyền ghi lần đổ dầu.';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'Danh sách lần đổ dầu không hợp lệ.';
  end if;
  perform pg_advisory_xact_lock(hashtext('record_fuel_refills')); -- hai người cùng mở trang thì không ghi trùng

  for r in
    select * from jsonb_to_recordset(p_rows)
      as x(vehicle_id uuid, refilled_at timestamptz, litres numeric, address text, estimated boolean)
    order by refilled_at
  loop
    if r.vehicle_id is null or r.litres is null or r.litres < 5 or r.litres > 1000
       or r.refilled_at is null or r.refilled_at > now() or r.refilled_at < now() - interval '400 days' then
      continue;
    end if;
    v_day := (r.refilled_at at time zone 'Asia/Ho_Chi_Minh')::date;
    if exists (
      select 1 from public.fuel_refills f
      where f.vehicle_id = r.vehicle_id
        and (
          f.refilled_at between r.refilled_at - interval '45 minutes' and r.refilled_at + interval '45 minutes'
          or ((f.estimated or coalesce(r.estimated, false)) and (f.refilled_at at time zone 'Asia/Ho_Chi_Minh')::date = v_day)
        )
    ) then
      continue;
    end if;
    insert into public.fuel_refills (vehicle_id, refilled_at, litres, address, estimated, needs_voucher)
    values (r.vehicle_id, r.refilled_at, round(r.litres, 1), left(r.address, 300), coalesce(r.estimated, false), v_day >= public.fuel_voucher_from());
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Bỏ qua / khôi phục một phiếu chờ nhập tiền: chỉ Admin và Kế toán
create or replace function public.skip_fuel_refill(p_id uuid, p_skip boolean, p_by text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_fin() then
    raise exception 'Chỉ Admin và Kế toán được bỏ qua phiếu đổ dầu.';
  end if;
  update public.fuel_refills
     set skipped_at = case when p_skip then now() end,
         skipped_by_name = case when p_skip then left(p_by, 100) end
   where id = p_id and expense_id is null;
end;
$$;

-- Phiếu chi gắn với lần đổ dầu: mỗi lần đổ chỉ một phiếu, đúng xe; không đổi liên kết về sau
create or replace function public.expenses_c_refill() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  f public.fuel_refills;
begin
  if tg_op = 'UPDATE' then
    new.fuel_refill_id := old.fuel_refill_id;
    return new;
  end if;
  if new.fuel_refill_id is null then return new; end if;
  if not public.sees_all() then
    raise exception 'Bạn không có quyền lập phiếu cho lần đổ dầu này.';
  end if;
  select * into f from public.fuel_refills where id = new.fuel_refill_id for update;
  if not found then
    raise exception 'Không tìm thấy lần đổ dầu này. Hãy tải lại trang.';
  end if;
  if f.expense_id is not null then
    raise exception 'Lần đổ dầu này đã có phiếu chi. Hãy tải lại trang.';
  end if;
  if new.type <> 'fuel' or new.vehicle_id is distinct from f.vehicle_id then
    raise exception 'Phiếu của lần đổ dầu phải là chi Nhiên liệu và đúng xe đã đổ.';
  end if;
  return new;
end;
$$;
drop trigger if exists expenses_c_refill on public.expenses;
create trigger expenses_c_refill before insert or update on public.expenses
  for each row execute function public.expenses_c_refill();

create or replace function public.expenses_refill_link() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.fuel_refills set expense_id = new.id, skipped_at = null, skipped_by_name = null where id = new.fuel_refill_id;
  return null;
end;
$$;
drop trigger if exists expenses_refill_link on public.expenses;
create trigger expenses_refill_link after insert on public.expenses
  for each row when (new.fuel_refill_id is not null) execute function public.expenses_refill_link();

revoke execute on function public.record_fuel_refills(jsonb) from public, anon;
revoke execute on function public.skip_fuel_refill(uuid, boolean, text) from public, anon;
revoke execute on function public.expenses_c_refill() from public, anon, authenticated;
revoke execute on function public.expenses_refill_link() from public, anon, authenticated;
grant execute on function public.record_fuel_refills(jsonb) to authenticated;
grant execute on function public.skip_fuel_refill(uuid, boolean, text) to authenticated;

-- ===== Lãi lỗ theo xe, khấu hao và lãi ngân hàng (lai-lo.sql) =====

-- ===== Khấu hao xe theo tháng =====
create table if not exists public.vehicle_depreciation (
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  year smallint not null check (year between 2000 and 2100),
  month smallint not null check (month between 1 and 12),
  amount bigint not null check (amount >= 0),
  updated_at timestamptz not null default now(),
  updated_by_name text,
  primary key (vehicle_id, year, month)
);

alter table public.vehicle_depreciation enable row level security;

-- Chỉ Admin và Kế toán được xem và nhập khấu hao
drop policy if exists "fin all" on public.vehicle_depreciation;
create policy "fin all" on public.vehicle_depreciation
  for all to authenticated using (public.is_fin()) with check (public.is_fin());

-- ===== Lãi ngân hàng (khoản vay mua xe) theo tháng =====
-- Nhập tay hoặc import từ file Excel lịch trả nợ của ngân hàng (chỉ lấy cột tiền lãi, không tính tiền gốc).
create table if not exists public.vehicle_loan_interest (
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  year smallint not null check (year between 2000 and 2100),
  month smallint not null check (month between 1 and 12),
  amount bigint not null check (amount >= 0),
  updated_at timestamptz not null default now(),
  updated_by_name text,
  primary key (vehicle_id, year, month)
);

alter table public.vehicle_loan_interest enable row level security;

drop policy if exists "fin all" on public.vehicle_loan_interest;
create policy "fin all" on public.vehicle_loan_interest
  for all to authenticated using (public.is_fin()) with check (public.is_fin());

-- ===== Lãi lỗ theo xe, chia theo từng tháng =====
-- Trả về mỗi xe × mỗi tháng nằm trong [p_from, p_to] một dòng (tối đa 5 năm).
--   * Doanh thu, cầu đường: theo NGÀY VẬN CHUYỂN của đơn hàng (orders.fee, orders.toll_fee).
--   * Nhiên liệu, bảo dưỡng: theo NGÀY CHI của phiếu chi gắn với xe.
--     p_include_pending = false: chỉ phiếu đã duyệt / đã thanh toán.
--   * Khấu hao, lãi ngân hàng: số đã nhập cho tháng đó (người không phải Admin / Kế toán thấy 0).
drop function if exists public.vehicle_profit(date, date, boolean);  -- bản cũ chưa có cột lãi ngân hàng
create or replace function public.vehicle_profit(
  p_from date, p_to date, p_include_pending boolean default false
) returns table (
  vehicle_id uuid, plate text, month date, order_count bigint, revenue bigint,
  toll_cost bigint, fuel_cost bigint, maintenance_cost bigint, depreciation bigint, interest bigint
)
language sql stable security invoker set search_path = public as $$
  with m as (
    select g::date as m_start,
           greatest(g::date, p_from) as d_from,
           least((g + interval '1 month - 1 day')::date, p_to) as d_to
    from generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month') g
    where p_from is not null and p_to is not null and p_to >= p_from and p_to <= p_from + 1830
  )
  select v.id,
         v.plate,
         m.m_start,
         coalesce(o.cnt, 0)::bigint,
         coalesce(o.rev, 0)::bigint,
         coalesce(o.toll, 0)::bigint,
         coalesce(e.fuel, 0)::bigint,
         coalesce(e.maint, 0)::bigint,
         coalesce(d.amount, 0)::bigint,
         coalesce(i.amount, 0)::bigint
  from public.vehicles v
  cross join m
  left join lateral (
    select count(*) as cnt, sum(x.fee) as rev, sum(x.toll_fee) as toll
    from public.orders x
    where x.plate = v.plate and x.ship_date between m.d_from and m.d_to
  ) o on true
  left join lateral (
    select sum(y.amount) filter (where y.type = 'fuel') as fuel,
           sum(y.amount) filter (where y.type = 'maintenance') as maint
    from public.expenses y
    where y.vehicle_id = v.id
      and y.type in ('fuel', 'maintenance')
      and y.expense_date between m.d_from and m.d_to
      and (p_include_pending or y.status in ('approved', 'paid'))
  ) e on true
  left join public.vehicle_depreciation d
    on d.vehicle_id = v.id and d.year = extract(year from m.m_start) and d.month = extract(month from m.m_start)
  left join public.vehicle_loan_interest i
    on i.vehicle_id = v.id and i.year = extract(year from m.m_start) and i.month = extract(month from m.m_start)
  order by v.plate, m.m_start;
$$;

revoke execute on function public.vehicle_profit(date, date, boolean) from public, anon;
grant execute on function public.vehicle_profit(date, date, boolean) to authenticated;

-- ===== Đối chiếu dầu (doi-chieu-dau.sql) =====

-- ===== Số lít và đơn giá trên phiếu chi nhiên liệu (chép từ ảnh màn hình cây xăng) =====
alter table public.expenses add column if not exists litres numeric(8, 2);
alter table public.expenses add column if not exists unit_price bigint;
alter table public.expenses drop constraint if exists expenses_litres_check;
alter table public.expenses add constraint expenses_litres_check check (
  (litres is null or litres > 0) and (unit_price is null or unit_price > 0)
  and ((litres is null and unit_price is null) or type = 'fuel')
);

-- ===== Dòng đối chiếu đã được kiểm tra (key: r:<lần đổ>, e:<phiếu chi>, d:<xe Vietmap>:<thời điểm>) =====
create table if not exists public.fuel_checks (
  key text primary key check (length(key) between 3 and 100),
  note text check (length(note) <= 500),
  checked_by_name text,
  checked_at timestamptz not null default now()
);
alter table public.fuel_checks enable row level security;
drop policy if exists "read" on public.fuel_checks;
create policy "read" on public.fuel_checks for select to authenticated using (public.sees_all());
drop policy if exists "fin write" on public.fuel_checks;
create policy "fin write" on public.fuel_checks for all to authenticated using (public.is_fin()) with check (public.is_fin());

-- =====================================================================
-- Hạn giấy tờ xe và lịch bảo dưỡng (han-xe.sql)
-- =====================================================================

-- ===== Giấy tờ xe: mỗi lần gia hạn là một dòng mới, dòng có hạn xa nhất là giấy đang dùng =====
create table if not exists public.vehicle_docs (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  kind text not null check (kind in ('registration', 'tnds', 'hull', 'badge', 'road_fee', 'city_permit')),
  doc_no text check (length(doc_no) <= 100),
  issued_on date,
  expires_on date not null,
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  created_by_name text,
  check (issued_on is null or issued_on <= expires_on)
);
create index if not exists vehicle_docs_vehicle_kind on public.vehicle_docs (vehicle_id, kind, expires_on desc);
alter table public.vehicle_docs enable row level security;
drop policy if exists "ops all" on public.vehicle_docs;
create policy "ops all" on public.vehicle_docs for all to authenticated using (public.sees_all()) with check (public.sees_all());

-- ===== Hạng mục bảo dưỡng: chu kỳ theo km, theo tháng, hoặc cả hai (cái nào đến trước) =====
create table if not exists public.maint_items (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(name) between 1 and 100),
  every_km integer check (every_km > 0),
  every_months smallint check (every_months between 1 and 120),
  sort smallint not null default 0,
  check (every_km is not null or every_months is not null)
);
alter table public.maint_items enable row level security;
drop policy if exists "ops all" on public.maint_items;
create policy "ops all" on public.maint_items for all to authenticated using (public.sees_all()) with check (public.sees_all());

-- Mức thông dụng cho xe tải nhẹ, sửa lại trong CMS cho đúng sổ bảo dưỡng của hãng
insert into public.maint_items (name, every_km, every_months, sort) values
  ('Thay dầu máy', 10000, 6, 1),
  ('Lọc dầu, lọc gió', 20000, 12, 2),
  ('Lọc nhiên liệu', 30000, 12, 3),
  ('Má phanh', 40000, null, 4),
  ('Dầu hộp số, dầu cầu', 40000, 24, 5),
  ('Lốp xe', 80000, null, 6)
on conflict (name) do nothing;

-- ===== Các lần đã bảo dưỡng =====
create table if not exists public.maint_logs (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  item_id uuid not null references public.maint_items (id) on delete cascade,
  done_on date not null,
  odo_km integer check (odo_km >= 0),
  note text check (length(note) <= 500),
  expense_id uuid references public.expenses (id) on delete set null,
  created_at timestamptz not null default now(),
  created_by_name text
);
create index if not exists maint_logs_vehicle_item on public.maint_logs (vehicle_id, item_id, done_on desc);
alter table public.maint_logs enable row level security;
drop policy if exists "ops all" on public.maint_logs;
create policy "ops all" on public.maint_logs for all to authenticated using (public.sees_all()) with check (public.sees_all());

-- ===== Giai đoạn 2 — Vận hành chuyến xe (chuyen-xe.sql) =====
-- Ảnh chứng từ lưu vị trí GPS lúc chụp; Lái xe bắt buộc có vị trí
alter table public.delivery_photos add column if not exists lat double precision check (lat between -90 and 90);
alter table public.delivery_photos add column if not exists lng double precision check (lng between -180 and 180);
alter table public.delivery_photos add column if not exists accuracy_m real check (accuracy_m >= 0);
alter table public.delivery_photos add column if not exists taken_at timestamptz;

create or replace function public.delivery_photos_need_location() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() = 'driver' and (new.lat is null or new.lng is null) then
    raise exception 'Cần bật vị trí (GPS) trên điện thoại rồi mới lưu được ảnh chứng từ.';
  end if;
  if new.lat is not null and new.taken_at is null then new.taken_at := now(); end if;
  return new;
end;
$$;
revoke execute on function public.delivery_photos_need_location() from public, anon, authenticated;
drop trigger if exists delivery_photos_need_location on public.delivery_photos;
create trigger delivery_photos_need_location before insert on public.delivery_photos
  for each row execute function public.delivery_photos_need_location();

-- Hoàn thành = có ảnh biên bản giao nhận (thay bản trong order-status.sql)
create or replace function public.stop_is_done(p_stop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.delivery_photos p where p.stop_id = p_stop and p.kind = 'bien_ban');
$$;

create or replace function public.order_is_done(p_order uuid, p_type text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when coalesce(p_type, 'single') = 'multi' then
      exists (select 1 from public.order_stops s where s.order_id = p_order)
      and not exists (select 1 from public.order_stops s where s.order_id = p_order and not public.stop_is_done(s.id))
    else exists (select 1 from public.delivery_photos p where p.order_id = p_order and p.kind = 'bien_ban')
  end;
$$;
revoke execute on function public.stop_is_done(uuid) from public, anon, authenticated;
revoke execute on function public.order_is_done(uuid, text) from public, anon, authenticated;
update public.order_stops set status = status;
update public.orders set status = status;

-- Chuyến xe: kết quả ghép đơn với GPS Vietmap
create table if not exists public.order_trips (
  order_id uuid primary key references public.orders (id) on delete cascade,
  plate text not null,
  ship_date date not null,
  start_at timestamptz,
  end_at timestamptz,
  loaded_km numeric(8, 1) check (loaded_km >= 0),
  empty_km numeric(8, 1) check (empty_km >= 0),
  return_km numeric(8, 1) check (return_km >= 0),
  pickup_wait_sec integer check (pickup_wait_sec >= 0),
  delivery_wait_sec integer check (delivery_wait_sec >= 0),
  points integer not null default 0,
  note text check (length(note) <= 300),
  computed_at timestamptz not null default now(),
  computed_by_name text
);
create index if not exists order_trips_day on public.order_trips (ship_date, plate);
-- Các điểm lấy hàng do GPS nhận ra (1 hoặc nhiều lần dừng trước điểm trả đầu; kind 'overnight' = hàng xếp từ đêm):
-- [{ kind, from, to, sec, address, lat, lng }]
alter table public.order_trips add column if not exists pickups jsonb;
-- Giờ đến / rời từng điểm trả: [{ key, arrive, leave, sec }]
alter table public.order_trips add column if not exists drops jsonb;
-- Văn phòng chọn lại điểm lấy hàng: giữ nguyên khi bấm Tính lại
alter table public.order_trips add column if not exists pickup_manual boolean not null default false;
alter table public.order_trips add column if not exists pickup_set_by text check (length(pickup_set_by) <= 100);
-- Web không chắc (nhiều lần dừng trên 15 phút, hoặc dừng vào giờ trưa): cần văn phòng kiểm tra
alter table public.order_trips add column if not exists pickup_review boolean not null default false;
-- Các lần dừng để văn phòng chọn (giờ, địa chỉ, thời gian dừng)
alter table public.order_trips add column if not exists pickup_options jsonb;
alter table public.order_trips enable row level security;
drop policy if exists "ops all" on public.order_trips;
create policy "ops all" on public.order_trips for all to authenticated using (public.sees_all()) with check (public.sees_all());

-- Loại phiếu chi "Phí cầu đường" (bắt buộc chọn xe)
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.expenses'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%''advertising''%'
  loop
    execute format('alter table public.expenses drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.expenses add constraint expenses_type_check
  check (type in ('salary', 'maintenance', 'fuel', 'toll', 'advertising', 'utilities', 'other', 'advance'));
alter table public.expenses drop constraint if exists expenses_toll_vehicle_check;
alter table public.expenses add constraint expenses_toll_vehicle_check check (type <> 'toll' or vehicle_id is not null);

-- =====================================================================
-- ===== Giai đoạn 3 — Quản trị điều hành (quan-tri.sql) =====
-- =====================================================================
-- Chạy file này trong Supabase: SQL Editor -> New query -> dán -> Run. Chạy nhiều lần không sao.
-- Giai đoạn 3 — Quản trị điều hành.
-- CẦN CHẠY SAU: expenses.sql, collections.sql, bank.sql, cham-cong.sql, lai-lo.sql, roles.sql
--               (và chuyen-xe.sql nếu đã có — để Bảng điều hành lấy được km của chuyến).
--   1. Cài đặt quản trị (ngưỡng duyệt chi...)          5. Hạn mức nợ và tuổi nợ của khách
--   2. Nhật ký thao tác (database tự ghi)               6. Kế hoạch doanh thu, ngân sách chi phí, định mức dầu
--   3. Duyệt chi theo hạn mức                           7. Giao việc từ Trung tâm cảnh báo
--   4. Khoá sổ theo tháng (chặn trong database)         8. Số liệu cho Bảng điều hành

-- ================= 1. Cài đặt quản trị (một dòng duy nhất) =================
create table if not exists public.mgmt_settings (
  id smallint primary key default 1 check (id = 1),
  approve_limit bigint not null default 2000000 check (approve_limit >= 0),   -- từ mức này trở lên chỉ Admin duyệt
  lost_signal_hours smallint not null default 2 check (lost_signal_hours between 1 and 72),
  updated_at timestamptz,
  updated_by_name text
);
insert into public.mgmt_settings (id) values (1) on conflict (id) do nothing;
alter table public.mgmt_settings enable row level security;
drop policy if exists "office read" on public.mgmt_settings;
drop policy if exists "admin write" on public.mgmt_settings;
create policy "office read" on public.mgmt_settings for select to authenticated using (public.is_office());
create policy "admin write" on public.mgmt_settings for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- ================= 2. Nhật ký thao tác =================
-- Ghi ai thêm / sửa / xoá gì, lúc nào, giá trị cũ và mới (khi sửa chỉ ghi các cột thay đổi).
-- Chỉ Admin xem. Không ai thêm / sửa / xoá được nhật ký qua API (không có policy ghi).
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  user_name text,
  tbl text not null,
  row_id text,
  action text not null check (action in ('insert', 'update', 'delete')),
  old_data jsonb,
  new_data jsonb
);
alter table public.audit_log add column if not exists row_label text; -- mã dễ đọc: DH0012, PC0034, 29E-373.03...
create index if not exists audit_log_at_idx on public.audit_log (at desc);
create index if not exists audit_log_row_idx on public.audit_log (tbl, row_id);
alter table public.audit_log enable row level security;
drop policy if exists "admin read" on public.audit_log;
create policy "admin read" on public.audit_log for select to authenticated using (public.is_staff());

-- Tham số trigger: các cột tạo nên khoá dòng (mặc định 'id')
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  k text;
  rid text := '';
  od jsonb := '{}';
  nd jsonb := '{}';
  who text;
begin
  if tg_nargs = 0 then
    rid := r ->> 'id';
  else
    for i in 0 .. tg_nargs - 1 loop
      rid := rid || case when i > 0 then ' · ' else '' end || coalesce(r ->> tg_argv[i], '');
    end loop;
  end if;

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k not in ('updated_at', 'updated_by_name', 'computed_at') and (o -> k) is distinct from (n -> k) then
        od := od || jsonb_build_object(k, o -> k);
        nd := nd || jsonb_build_object(k, n -> k);
      end if;
    end loop;
    if nd = '{}' then return null; end if;
    o := od; n := nd;
  end if;

  select coalesce(nullif(full_name, ''), nullif(username, ''), email) into who from public.staff_roles where user_id = auth.uid();
  insert into public.audit_log (user_id, user_name, tbl, row_id, row_label, action, old_data, new_data)
  values (auth.uid(), coalesce(who, case when auth.uid() is null then 'Hệ thống' end), tg_table_name, rid,
          coalesce('DH' || lpad(r ->> 'order_no', 4, '0'), 'PC' || lpad(r ->> 'expense_no', 4, '0'), 'PT' || lpad(r ->> 'collection_no', 4, '0'),
                   'KH' || lpad(r ->> 'customer_no', 4, '0'), r ->> 'plate', r ->> 'name',
                   r ->> 'driver_name', r ->> 'full_name', r ->> 'month'),
          lower(tg_op), o, n);
  return null;
end;
$$;

-- Gắn nhật ký cho các bảng có số liệu quan trọng (bảng nào chưa có thì bỏ qua)
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('customers', 'insert or update or delete', ''), ('orders', 'insert or update or delete', ''),
      ('order_stops', 'insert or update or delete', ''), ('collections', 'insert or update or delete', ''),
      ('collection_items', 'insert or update or delete', ''), ('expenses', 'insert or update or delete', ''),
      ('bank_accounts', 'insert or update or delete', ''), ('bank_transactions', 'update or delete', ''),
      ('vehicles', 'insert or update or delete', ''), ('staff_roles', 'insert or update or delete', '''user_id'''),
      ('driver_pay', 'insert or update or delete', '''driver_name'''),
      ('payroll_month', 'insert or update or delete', '''month'', ''driver_name'''),
      ('vehicle_depreciation', 'insert or update or delete', '''vehicle_id'', ''year'', ''month'''),
      ('vehicle_loan_interest', 'insert or update or delete', '''vehicle_id'', ''year'', ''month'''),
      ('mgmt_settings', 'update', ''), ('period_locks', 'insert or delete', '''month'''),
      ('plan_targets', 'insert or update or delete', '''month'', ''kind'', ''key'''), ('fuel_refills', 'insert or update or delete', '')
    ) v(tbl, ev, args)
  loop
    if to_regclass('public.' || t.tbl) is not null then
      execute format('drop trigger if exists zz_audit on public.%I', t.tbl);
      execute format('create trigger zz_audit after %s on public.%I for each row execute function public.audit_row(%s)', t.ev, t.tbl, t.args);
    end if;
  end loop;
end $$;

-- ================= 3. Duyệt chi theo hạn mức =================
-- Phiếu từ ngưỡng trở lên: chỉ Admin duyệt. Không ai (trừ Admin) được tự duyệt phiếu do chính mình lập.
create or replace function public.expenses_e_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  lim bigint;
begin
  if auth.uid() is null or public.is_staff() then return new; end if;
  if old.status = 'pending' and new.status = 'approved' then
    select approve_limit into lim from public.mgmt_settings where id = 1;
    if new.amount >= coalesce(lim, 2000000) then
      raise exception 'Phiếu chi từ % đ trở lên phải do Admin duyệt.', to_char(coalesce(lim, 2000000), 'FM999G999G999G999');
    end if;
    if old.created_by = auth.uid() then
      raise exception 'Không được tự duyệt phiếu chi do chính mình lập. Hãy nhờ người khác duyệt.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists expenses_e_limit on public.expenses;
create trigger expenses_e_limit before update on public.expenses
  for each row execute function public.expenses_e_limit();

-- ================= 4. Khoá sổ theo tháng =================
create table if not exists public.period_locks (
  month date primary key check (extract(day from month) = 1),
  locked_at timestamptz not null default now(),
  locked_by uuid default auth.uid(),
  locked_by_name text,
  note text check (length(note) <= 300)
);
alter table public.period_locks enable row level security;
drop policy if exists "office read" on public.period_locks;
drop policy if exists "admin lock" on public.period_locks;
drop policy if exists "admin unlock" on public.period_locks;
create policy "office read" on public.period_locks for select to authenticated using (public.is_office());
create policy "admin lock" on public.period_locks for insert to authenticated with check (public.is_staff());
create policy "admin unlock" on public.period_locks for delete to authenticated using (public.is_staff());

create or replace function public.is_locked(d date) returns boolean
language sql stable security definer set search_path = public as $$
  select d is not null and exists (select 1 from public.period_locks where month = date_trunc('month', d)::date);
$$;

-- Trigger dùng chung. Tham số: (cách lấy ngày, cột ngày, các cột KHÔNG được đổi khi tháng đã khoá...)
--   'date'  : cột kiểu date          'ts'   : cột timestamptz (đổi sang giờ Việt Nam)
--   'ym'    : hai cột year + month   'mtext': cột text 'YYYY-MM'
--   'order' : theo ngày vận chuyển của đơn cha (cột order_id)
--   'coll'  : theo ngày thu của phiếu Thu cha (cột collection_id)
create or replace function public.lock_day(kind text, col text, r jsonb) returns date
language plpgsql stable security definer set search_path = public as $$
begin
  if r is null then return null; end if;
  return case kind
    when 'date' then (r ->> col)::date
    when 'ts' then ((r ->> col)::timestamptz at time zone 'Asia/Ho_Chi_Minh')::date
    when 'ym' then make_date((r ->> 'year')::int, (r ->> 'month')::int, 1)
    when 'mtext' then ((r ->> col) || '-01')::date
    when 'order' then (select coalesce(o.ship_date, (o.created_at at time zone 'Asia/Ho_Chi_Minh')::date) from public.orders o where o.id = (r ->> col)::uuid)
    when 'coll' then (select c.collected_on from public.collections c where c.id = (r ->> col)::uuid)
  end;
end;
$$;

create or replace function public.lock_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  od date := public.lock_day(tg_argv[0], tg_argv[1], o);
  nd date := public.lock_day(tg_argv[0], tg_argv[1], n);
  d date;
  i int;
  rank_old int;
  rank_new int;
begin
  -- Đơn hàng chưa có ngày vận chuyển: lấy theo ngày tạo
  if tg_table_name = 'orders' then
    if o is not null then od := coalesce(od, (old.created_at at time zone 'Asia/Ho_Chi_Minh')::date); end if;
    if n is not null then nd := coalesce(nd, (new.created_at at time zone 'Asia/Ho_Chi_Minh')::date); end if;
  end if;
  d := case when public.is_locked(od) then od when public.is_locked(nd) then nd end;
  if d is null then return coalesce(new, old); end if;

  if tg_op = 'UPDATE' then
    for i in 2 .. tg_nargs - 1 loop
      if (o -> tg_argv[i]) is distinct from (n -> tg_argv[i]) then
        raise exception 'Tháng %/% đã khoá sổ, không sửa được số liệu. Nhờ Admin mở khoá nếu cần.', to_char(d, 'MM'), to_char(d, 'YYYY');
      end if;
    end loop;
    -- Phiếu chi tháng đã khoá: chỉ được đi tiếp (Chờ duyệt -> Đã duyệt -> Đã thanh toán), không được hoàn lại
    if tg_table_name = 'expenses' then
      rank_old := array_position(array['pending', 'approved', 'paid'], old.status);
      rank_new := array_position(array['pending', 'approved', 'paid'], new.status);
      if rank_new < rank_old then
        raise exception 'Tháng %/% đã khoá sổ, không hoàn phiếu chi về trạng thái trước được.', to_char(d, 'MM'), to_char(d, 'YYYY');
      end if;
    end if;
    return new;
  end if;

  raise exception 'Tháng %/% đã khoá sổ, không % được. Nhờ Admin mở khoá nếu cần.',
    to_char(d, 'MM'), to_char(d, 'YYYY'), case when tg_op = 'INSERT' then 'thêm số liệu vào tháng này' else 'xoá số liệu của tháng này' end;
end;
$$;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('expenses', '''date'', ''expense_date'', ''amount'', ''method'', ''expense_date'', ''type'', ''vehicle_id'', ''bank_account_id'', ''content'', ''litres'', ''unit_price'''),
      ('collections', '''date'', ''collected_on'', ''customer_id'', ''amount'', ''method'', ''collected_on'''),
      ('collection_items', '''coll'', ''collection_id'', ''order_id'', ''amount'', ''collection_id'''),
      ('orders', '''date'', ''ship_date'', ''fee'', ''toll_fee'', ''parking_fee'', ''customer_id'', ''ship_date'', ''plate'', ''order_type'''),
      ('order_stops', '''order'', ''order_id'', ''fee'', ''toll_fee'', ''parking_fee'', ''customer_id'', ''order_id'''),
      ('bank_transactions', '''ts'', ''txn_time'', ''amount'', ''txn_time'', ''bank_account_id'', ''balance'''),
      ('payroll_month', '''mtext'', ''month'', ''allowance'', ''advance'', ''deduction'''),
      ('attendance', '''date'', ''work_date'', ''status'''),
      ('vehicle_depreciation', '''ym'', '''', ''amount'''),
      ('vehicle_loan_interest', '''ym'', '''', ''amount''')
    ) v(tbl, args)
  loop
    if to_regclass('public.' || t.tbl) is not null then
      execute format('drop trigger if exists a0_lock on public.%I', t.tbl);
      execute format('create trigger a0_lock before insert or update or delete on public.%I for each row execute function public.lock_guard(%s)', t.tbl, t.args);
    end if;
  end loop;
end $$;

-- ================= 5. Hạn mức nợ và tuổi nợ của khách =================
alter table public.customers add column if not exists credit_limit bigint check (credit_limit >= 0); -- để trống = không giới hạn

-- Chỉ Admin đặt / đổi hạn mức nợ
create or replace function public.customers_credit_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_staff() then return new; end if;
  if tg_op = 'INSERT' then new.credit_limit := null; else new.credit_limit := old.credit_limit; end if;
  return new;
end;
$$;
drop trigger if exists customers_credit_guard on public.customers;
create trigger customers_credit_guard before insert or update on public.customers
  for each row execute function public.customers_credit_guard();

-- Công nợ từng dòng (đơn × khách) còn phải thu, kèm tuổi nợ tính từ ngày vận chuyển (chưa có thì ngày tạo đơn).
-- security invoker: ai thấy khách / đơn nào (theo RLS) thì chỉ tính trên các khách / đơn đó.
create or replace function public.receivable_lines()
returns table (customer_id uuid, order_id uuid, order_no bigint, ship_day date, fee bigint, paid bigint, debt bigint, age_days int)
language sql stable security invoker set search_path = public as $$
  with lines as (
    select o.customer_id, o.id as order_id, o.order_no, coalesce(o.ship_date, (o.created_at at time zone 'Asia/Ho_Chi_Minh')::date) as d, o.fee
    from public.orders o where o.order_type = 'single' and o.customer_id is not null and o.fee > 0
    union all
    select s.customer_id, o.id, o.order_no, coalesce(o.ship_date, (o.created_at at time zone 'Asia/Ho_Chi_Minh')::date), sum(s.fee)
    from public.order_stops s join public.orders o on o.id = s.order_id
    group by s.customer_id, o.id, o.order_no, o.ship_date, o.created_at
    having sum(s.fee) > 0
  ), paid as (
    select i.order_id, c.customer_id, sum(i.amount) as amt
    from public.collection_items i join public.collections c on c.id = i.collection_id
    group by i.order_id, c.customer_id
  )
  select l.customer_id, l.order_id, l.order_no, l.d, l.fee::bigint, coalesce(p.amt, 0)::bigint, (l.fee - coalesce(p.amt, 0))::bigint,
         ((now() at time zone 'Asia/Ho_Chi_Minh')::date - l.d)::int
  from lines l left join paid p on p.order_id = l.order_id and p.customer_id = l.customer_id
  where l.fee - coalesce(p.amt, 0) > 0;
$$;

-- Tổng nợ theo tuổi nợ của từng khách: dưới 30 ngày, 30–60 ngày, trên 60 ngày
create or replace function public.receivable_aging()
returns table (customer_id uuid, debt bigint, d0_30 bigint, d30_60 bigint, d60 bigint, oldest_day date, order_count bigint, credit_limit bigint)
language sql stable security invoker set search_path = public as $$
  select l.customer_id,
         sum(l.debt)::bigint,
         coalesce(sum(l.debt) filter (where l.age_days < 30), 0)::bigint,
         coalesce(sum(l.debt) filter (where l.age_days between 30 and 60), 0)::bigint,
         coalesce(sum(l.debt) filter (where l.age_days > 60), 0)::bigint,
         min(l.ship_day),
         count(*)::bigint,
         c.credit_limit
  from public.receivable_lines() l join public.customers c on c.id = l.customer_id
  group by l.customer_id, c.credit_limit;
$$;

-- Kiểm tra hạn mức khi tạo đơn: trả về hạn mức và nợ hiện tại của các khách được hỏi.
-- security definer để Kinh doanh / Điều phối thấy được TỔNG nợ của khách (không lộ chi tiết đơn của người khác).
create or replace function public.customer_credit(p_customers uuid[])
returns table (customer_id uuid, credit_limit bigint, debt bigint, debt_60 bigint)
language sql stable security definer set search_path = public as $$
  with lines as (
    select o.customer_id, o.id as order_id, coalesce(o.ship_date, (o.created_at at time zone 'Asia/Ho_Chi_Minh')::date) as d, o.fee
    from public.orders o where o.order_type = 'single' and o.customer_id = any (p_customers)
    union all
    select s.customer_id, s.order_id, coalesce(o.ship_date, (o.created_at at time zone 'Asia/Ho_Chi_Minh')::date), s.fee
    from public.order_stops s join public.orders o on o.id = s.order_id where s.customer_id = any (p_customers)
  ), owed as (
    select l.customer_id, l.order_id, min(l.d) as d,
           sum(l.fee) - coalesce((select sum(i.amount) from public.collection_items i join public.collections c on c.id = i.collection_id
                                  where i.order_id = l.order_id and c.customer_id = l.customer_id), 0) as debt
    from lines l group by l.customer_id, l.order_id
  )
  select c.id, c.credit_limit,
         coalesce(sum(w.debt) filter (where w.debt > 0), 0)::bigint,
         coalesce(sum(w.debt) filter (where w.debt > 0 and (now() at time zone 'Asia/Ho_Chi_Minh')::date - w.d > 60), 0)::bigint
  from public.customers c left join owed w on w.customer_id = c.id
  where c.id = any (p_customers) and public.is_office()
    and (public.sees_all() or public.sales_owns_customer(c.id))
  group by c.id, c.credit_limit;
$$;

-- ================= 6. Kế hoạch doanh thu, ngân sách chi phí, định mức dầu =================
-- kind = 'revenue': key = 'all' (cả công ty) hoặc id xe; kind = 'cost': key = loại phiếu chi (salary, fuel...) hoặc 'all'
create table if not exists public.plan_targets (
  month date not null check (extract(day from month) = 1),
  kind text not null check (kind in ('revenue', 'cost')),
  key text not null check (length(key) between 1 and 60),
  amount bigint not null check (amount >= 0),
  updated_at timestamptz not null default now(),
  updated_by_name text,
  primary key (month, kind, key)
);
alter table public.plan_targets enable row level security;
drop policy if exists "admin all" on public.plan_targets;
create policy "admin all" on public.plan_targets for all to authenticated using (public.is_staff()) with check (public.is_staff());

alter table public.vehicles add column if not exists fuel_norm numeric(5, 2) check (fuel_norm > 0 and fuel_norm < 100); -- lít / 100 km

-- ================= 7. Giao việc =================
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  task_no bigint generated always as identity,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_by_name text,
  title text not null check (length(title) between 1 and 300),
  link text check (length(link) <= 300),
  source_key text check (length(source_key) <= 200),   -- cảnh báo sinh ra việc này (để không giao trùng)
  assignee uuid references auth.users (id) on delete set null,
  assignee_name text,
  due_date date,
  status text not null default 'open' check (status in ('open', 'done')),
  done_at timestamptz,
  done_by_name text,
  note text check (length(note) <= 500)
);
create unique index if not exists tasks_open_source_key on public.tasks (source_key) where status = 'open' and source_key is not null;
create index if not exists tasks_assignee_idx on public.tasks (assignee, status);

-- Người được giao chỉ đổi trạng thái / ghi chú; nội dung, người nhận, hạn do Admin đặt
create or replace function public.tasks_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and not public.is_staff() then
    new.title := old.title; new.link := old.link; new.source_key := old.source_key;
    new.assignee := old.assignee; new.assignee_name := old.assignee_name; new.due_date := old.due_date;
    new.created_by := old.created_by; new.created_by_name := old.created_by_name;
  end if;
  if new.status = 'done' and (tg_op = 'INSERT' or old.status = 'open') then new.done_at := now(); end if;
  if new.status = 'open' then new.done_at := null; new.done_by_name := null; end if;
  return new;
end;
$$;
drop trigger if exists tasks_guard on public.tasks;
create trigger tasks_guard before insert or update on public.tasks
  for each row execute function public.tasks_guard();

alter table public.tasks enable row level security;
drop policy if exists "task read" on public.tasks;
drop policy if exists "task insert" on public.tasks;
drop policy if exists "task update" on public.tasks;
drop policy if exists "task delete" on public.tasks;
create policy "task read" on public.tasks for select to authenticated
  using (public.is_staff() or assignee = auth.uid() or created_by = auth.uid());
create policy "task insert" on public.tasks for insert to authenticated
  with check (public.is_staff() and created_by = auth.uid());
create policy "task update" on public.tasks for update to authenticated
  using (public.is_staff() or assignee = auth.uid()) with check (public.is_staff() or assignee = auth.uid());
create policy "task delete" on public.tasks for delete to authenticated using (public.is_staff());

-- ================= 8. Số liệu cho Bảng điều hành (chỉ Admin) =================
-- Mỗi xe × mỗi tháng: doanh thu, số đơn, số ngày chạy, km (nếu đã có bảng order_trips), chi phí theo khoản.
-- Đơn chưa gắn xe được gom vào dòng vehicle_id = null.
-- Cầu đường tính theo phí trên đơn hàng (như Lãi lỗ theo xe); phiếu chi loại Tạm ứng không phải chi phí.
create or replace function public.mgmt_vehicle_month(p_from date, p_to date)
returns table (
  month date, vehicle_id uuid, plate text, order_count bigint, active_days bigint, revenue bigint,
  km numeric, loaded_km numeric, fuel_litres numeric, fuel bigint, toll bigint, maintenance bigint, other bigint,
  depreciation bigint, interest bigint
)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare
  has_trips boolean := to_regclass('public.order_trips') is not null;
begin
  if not public.is_staff() then raise exception 'Chỉ Admin xem được Bảng điều hành.'; end if;
  if p_to < p_from or p_to > p_from + 800 then raise exception 'Khoảng thời gian không hợp lệ.'; end if;
  create temp table if not exists _km (order_id uuid, km numeric, loaded numeric) on commit drop;
  truncate _km;
  if has_trips then
    execute 'insert into _km select order_id, coalesce(loaded_km,0)+coalesce(empty_km,0)+coalesce(return_km,0), coalesce(loaded_km,0)
             from public.order_trips where ship_date between $1 and $2' using p_from, p_to;
  end if;
  return query
  with o as (
    select date_trunc('month', x.ship_date)::date as m, v.id as vid, x.plate as p, count(*) as cnt, count(distinct x.ship_date) as days,
           sum(x.fee) as rev, sum(x.toll_fee) as toll, sum(k.km) as km, sum(k.loaded) as loaded
    from public.orders x
    left join public.vehicles v on v.plate = x.plate
    left join _km k on k.order_id = x.id
    where x.ship_date between p_from and p_to
    group by 1, 2, 3
  ), e as (
    select date_trunc('month', y.expense_date)::date as m, y.vehicle_id as vid,
           sum(y.amount) filter (where y.type = 'fuel') as fuel,
           sum(y.litres) filter (where y.type = 'fuel') as litres,
           sum(y.amount) filter (where y.type = 'maintenance') as maint,
           sum(y.amount) filter (where y.type not in ('fuel', 'maintenance', 'toll', 'advance')) as other
    from public.expenses y
    where y.vehicle_id is not null and y.expense_date between p_from and p_to and y.status in ('approved', 'paid')
    group by 1, 2
  ), keys as (
    select m, vid from o where vid is not null union select m, vid from e
    union select make_date(d.year, d.month, 1), d.vehicle_id from public.vehicle_depreciation d where make_date(d.year, d.month, 1) between date_trunc('month', p_from) and p_to
    union select make_date(d.year, d.month, 1), d.vehicle_id from public.vehicle_loan_interest d where make_date(d.year, d.month, 1) between date_trunc('month', p_from) and p_to
  )
  select k.m, k.vid, v.plate, coalesce(o.cnt, 0)::bigint, coalesce(o.days, 0)::bigint, coalesce(o.rev, 0)::bigint,
         coalesce(o.km, 0), coalesce(o.loaded, 0), coalesce(e.litres, 0),
         coalesce(e.fuel, 0)::bigint, coalesce(o.toll, 0)::bigint, coalesce(e.maint, 0)::bigint, coalesce(e.other, 0)::bigint,
         coalesce(d.amount, 0)::bigint, coalesce(i.amount, 0)::bigint
  from keys k
  join public.vehicles v on v.id = k.vid
  left join o on o.m = k.m and o.vid = k.vid
  left join e on e.m = k.m and e.vid = k.vid
  left join public.vehicle_depreciation d on d.vehicle_id = k.vid and make_date(d.year, d.month, 1) = k.m
  left join public.vehicle_loan_interest i on i.vehicle_id = k.vid and make_date(i.year, i.month, 1) = k.m
  union all
  select o.m, null, null, o.cnt::bigint, o.days::bigint, o.rev::bigint, coalesce(o.km, 0), coalesce(o.loaded, 0), 0, 0, coalesce(o.toll, 0)::bigint, 0, 0, 0, 0
  from o where o.vid is null;
end;
$$;

-- Chi phí chung (phiếu chi không gắn xe) theo tháng và loại
create or replace function public.mgmt_overhead_month(p_from date, p_to date)
returns table (month date, type text, amount bigint)
language sql stable security definer set search_path = public as $$
  select date_trunc('month', expense_date)::date, type, sum(amount)::bigint
  from public.expenses
  where public.is_staff() and vehicle_id is null and type not in ('advance', 'toll')
    and expense_date between p_from and p_to and status in ('approved', 'paid')
  group by 1, 2;
$$;

-- Số dư cuối cùng của từng tài khoản ngân hàng (theo sao kê đã tải)
create or replace function public.mgmt_bank_balances()
returns table (bank_account_id uuid, bank_name text, account_number text, balance bigint, as_of timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.bank_name, a.account_number, t.balance, t.txn_time
  from public.bank_accounts a
  left join lateral (
    select b.balance, b.txn_time from public.bank_transactions b
    where b.bank_account_id = a.id and b.balance is not null
    order by b.txn_time desc, b.seq desc limit 1
  ) t on true
  where public.is_staff();
$$;

-- Quyền gọi hàm: chỉ người đã đăng nhập; hàm trigger không ai gọi trực tiếp
do $$
declare s text;
begin
  foreach s in array array[
    'public.is_locked(date)', 'public.receivable_lines()', 'public.receivable_aging()',
    'public.customer_credit(uuid[])', 'public.mgmt_vehicle_month(date, date)', 'public.mgmt_overhead_month(date, date)', 'public.mgmt_bank_balances()'
  ] loop
    execute format('revoke execute on function %s from public, anon', s);
    execute format('grant execute on function %s to authenticated', s);
  end loop;
  foreach s in array array[
    'public.audit_row()', 'public.expenses_e_limit()', 'public.lock_guard()', 'public.lock_day(text, text, jsonb)',
    'public.customers_credit_guard()', 'public.tasks_guard()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', s);
  end loop;
end $$;

-- =====================================================================
-- ===== Tiền thực tế từng lần qua trạm thu phí (qua-tram.sql) =====
-- =====================================================================
-- Chạy file này trong Supabase: SQL Editor -> New query -> dán -> Run. Chạy nhiều lần không sao.
-- Đối chiếu cầu đường: tiền THỰC TẾ bị trừ ở từng lần qua trạm thu phí và đơn hàng của lần qua trạm đó.
-- Vietmap cho biết xe qua trạm nào, lúc nào (giá Vietmap báo không đúng thực tế); Admin / Kế toán nhập số tiền thật
-- (theo sao kê thẻ thu phí không dừng hoặc biên lai) và chọn đơn nếu hệ thống chưa tự xác định được.
-- CẦN CHẠY SAU: roles.sql (hàm sees_all, is_fin). Nếu đã chạy quan-tri.sql thì được ghi nhật ký thao tác.

create table if not exists public.toll_passes (
  key text primary key check (length(key) between 3 and 80),   -- "<mã xe Vietmap>|<giờ vào trạm theo Vietmap>"
  plate text not null check (length(plate) between 1 and 20),
  passed_at timestamptz not null,
  gate text check (length(gate) <= 200),
  amount bigint check (amount >= 0),                                -- tiền thực tế bị trừ (đồng); trống = chưa nhập
  order_id uuid references public.orders (id) on delete set null,   -- đơn người dùng chọn; trống = hệ thống tự xác định
  note text check (length(note) <= 500),
  updated_by_name text,
  updated_at timestamptz not null default now()
);
create index if not exists toll_passes_time_idx on public.toll_passes (passed_at);

alter table public.toll_passes enable row level security;
drop policy if exists "read" on public.toll_passes;
create policy "read" on public.toll_passes for select to authenticated using (public.sees_all());
drop policy if exists "fin write" on public.toll_passes;
create policy "fin write" on public.toll_passes for all to authenticated using (public.is_fin()) with check (public.is_fin());

-- Nhật ký thao tác (chỉ khi đã có hàm audit_row của quan-tri.sql)
do $$
begin
  if to_regprocedure('public.audit_row()') is not null then
    drop trigger if exists zz_audit on public.toll_passes;
    create trigger zz_audit after insert or update or delete on public.toll_passes
      for each row execute function public.audit_row('key');
  end if;
end $$;

-- ================= Thu tiền theo từng đơn con (supabase/thu-theo-don-con.sql, docs/spec/thu-tien.md) =================
-- ---------- 1. Cột đơn con ----------
alter table public.collection_items add column if not exists stop_id uuid references public.order_stops (id) on delete restrict;
create index if not exists collection_items_stop_idx on public.collection_items (stop_id);

-- ---------- 2. Chặn thu vượt: theo đơn con (đơn nhiều điểm) hoặc theo đơn (đơn 1 điểm) ----------
create or replace function public.check_collection_item() returns trigger
language plpgsql as $$
declare
  cust uuid;
  o record;
  s record;
  fee_total bigint;
  paid_total bigint;
  code text;
begin
  select customer_id into cust from public.collections where id = new.collection_id;
  select id, order_no, order_type, customer_id, fee into o from public.orders where id = new.order_id;
  if o.id is null then
    raise exception 'Không tìm thấy đơn hàng.';
  end if;

  if coalesce(o.order_type, 'single') = 'multi' then
    if new.stop_id is null then
      raise exception 'Đơn DH% có nhiều điểm trả: phải chọn đơn con (DH%-1, DH%-2...) để gắn tiền Thu.',
        lpad(o.order_no::text, 4, '0'), lpad(o.order_no::text, 4, '0'), lpad(o.order_no::text, 4, '0');
    end if;
    select id, order_id, customer_id, fee, stop_no into s from public.order_stops where id = new.stop_id;
    if s.id is null or s.order_id <> new.order_id or s.customer_id <> cust then
      raise exception 'Đơn con này không thuộc đơn hàng hoặc khách hàng đã chọn.';
    end if;
    code := 'DH' || lpad(o.order_no::text, 4, '0') || '-' || s.stop_no;
    fee_total := s.fee;
    select coalesce(sum(i.amount), 0) into paid_total
    from public.collection_items i where i.stop_id = new.stop_id and i.id <> new.id;
  else
    if new.stop_id is not null then
      raise exception 'Đơn 1 điểm không có đơn con.';
    end if;
    if o.customer_id is distinct from cust then
      raise exception 'Đơn hàng này không thuộc khách hàng đã chọn.';
    end if;
    code := 'DH' || lpad(o.order_no::text, 4, '0');
    fee_total := o.fee;
    select coalesce(sum(i.amount), 0) into paid_total
    from public.collection_items i join public.collections c on c.id = i.collection_id
    where i.order_id = new.order_id and c.customer_id = cust and i.id <> new.id;
  end if;

  if paid_total + new.amount > fee_total then
    raise exception 'Số tiền thu vượt quá số còn thiếu của % (còn thiếu % đ).', code, greatest(fee_total - paid_total, 0);
  end if;
  return new;
end;
$$;

drop trigger if exists collection_items_check on public.collection_items;
create trigger collection_items_check before insert or update on public.collection_items
  for each row execute function public.check_collection_item();

-- ---------- 3. Sửa phiếu Thu: lưu cả đơn con ----------
create or replace function public.update_collection(
  p_id uuid, p_customer uuid, p_amount bigint, p_method text, p_date date, p_content text, p_items jsonb, p_by text,
  p_bank uuid default null
) returns void
language plpgsql as $fn$
begin
  update public.collections
     set customer_id = p_customer, amount = p_amount, method = p_method, collected_on = p_date,
         content = p_content, bank_account_id = p_bank, updated_at = now(), updated_by_name = p_by
   where id = p_id;
  if not found then
    raise exception 'Không tìm thấy phiếu Thu (có thể đã bị xoá hoặc bạn không có quyền).';
  end if;
  delete from public.collection_items where collection_id = p_id;
  insert into public.collection_items (collection_id, order_id, stop_id, amount)
  select p_id, (x ->> 'order_id')::uuid, nullif(x ->> 'stop_id', '')::uuid, (x ->> 'amount')::bigint
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x;
end;
$fn$;

revoke execute on function public.update_collection(uuid, uuid, bigint, text, date, text, jsonb, text, uuid) from public, anon;
grant execute on function public.update_collection(uuid, uuid, bigint, text, date, text, jsonb, text, uuid) to authenticated;

-- ---------- 4. Gắn đơn con cho khoản Thu cũ ----------
create temp table if not exists thu_tu_chia (
  phieu text, don_con text, so_tien bigint, ghi_chu text
);
truncate thu_tu_chia;

alter table public.collection_items disable trigger user;

do $$
declare
  g record;
  it record;
  st record;
  last_stop record;
  n_stops int;
  left_amt bigint;
  part bigint;
  first_part boolean;
  ord_no bigint;
begin
  for g in
    select i.order_id, c.customer_id
    from public.collection_items i
    join public.collections c on c.id = i.collection_id
    join public.orders o on o.id = i.order_id
    where i.stop_id is null and o.order_type = 'multi'
    group by i.order_id, c.customer_id
  loop
    select count(*) into n_stops from public.order_stops where order_id = g.order_id and customer_id = g.customer_id;
    continue when n_stops = 0; -- dữ liệu lệch (khách không còn điểm trả nào trong đơn): để nguyên
    select order_no into ord_no from public.orders where id = g.order_id;
    select id, stop_no into last_stop from public.order_stops
      where order_id = g.order_id and customer_id = g.customer_id order by stop_no desc limit 1;

    for it in
      select i.id, i.collection_id, i.amount, c.collection_no
      from public.collection_items i join public.collections c on c.id = i.collection_id
      where i.order_id = g.order_id and c.customer_id = g.customer_id and i.stop_id is null
      order by c.collected_on, c.created_at, i.id
    loop
      left_amt := it.amount;
      first_part := true;
      -- Còn thiếu của từng điểm trả, tính lại cho mỗi khoản Thu (đã trừ phần vừa gắn ở các khoản trước)
      for st in
        select s.id, s.stop_no,
               s.fee - coalesce((select sum(x.amount) from public.collection_items x where x.stop_id = s.id), 0) as cap
        from public.order_stops s
        where s.order_id = g.order_id and s.customer_id = g.customer_id
        order by s.stop_no
      loop
        exit when left_amt <= 0;
        continue when st.cap <= 0;
        part := least(left_amt, st.cap);
        if first_part then
          update public.collection_items set stop_id = st.id, amount = part where id = it.id;
          first_part := false;
        else
          insert into public.collection_items (collection_id, order_id, stop_id, amount) values (it.collection_id, g.order_id, st.id, part);
        end if;
        left_amt := left_amt - part;
        if n_stops > 1 then
          insert into thu_tu_chia values ('PT' || lpad(it.collection_no::text, 4, '0'), 'DH' || lpad(ord_no::text, 4, '0') || '-' || st.stop_no, part, 'tự chia theo thứ tự điểm trả');
        end if;
      end loop;
      -- Thu nhiều hơn cước (không nên có): dồn phần dư vào điểm trả cuối để giữ nguyên tổng tiền của phiếu
      if left_amt > 0 then
        if first_part then
          update public.collection_items set stop_id = last_stop.id where id = it.id;
        else
          insert into public.collection_items (collection_id, order_id, stop_id, amount) values (it.collection_id, g.order_id, last_stop.id, left_amt);
        end if;
        insert into thu_tu_chia values ('PT' || lpad(it.collection_no::text, 4, '0'), 'DH' || lpad(ord_no::text, 4, '0') || '-' || last_stop.stop_no, left_amt, 'THU VƯỢT CƯỚC - cần kiểm tra');
      end if;
    end loop;
  end loop;
end $$;

alter table public.collection_items enable trigger user;

-- ===================== khoa-sao-ke.sql =====================
-- Chạy file này trong Supabase: SQL Editor -> New query -> dán -> Run. Chạy nhiều lần không sao.
-- Khoá cứng sao kê ngân hàng (TECH_DEBT TD-22, TD-23; docs/spec/ngan-hang.md REQ-06, REQ-20, REQ-25):
--   1. Dòng sao kê là dữ liệu gốc: KHÔNG AI (kể cả Admin) sửa được ngày giờ, số tiền, số dư, nội dung, tài khoản,
--      tên file, người tải. Chỉ được gán / bỏ khách hàng (cột customer_id).
--   2. KHÔNG AI (kể cả Admin) xoá được dòng sao kê; vì vậy tài khoản ngân hàng ĐANG CÓ giao dịch cũng không xoá được.
--   3. Thêm dòng chỉ qua chức năng tải file: bắt buộc có tên file nguồn; người tải do database tự ghi theo tài khoản
--      đang đăng nhập (bỏ qua tên trình duyệt gửi lên).
-- CẦN CHẠY SAU: bank.sql, roles.sql (và sau simple-users.sql để có tên người dùng). Chạy lại roles.sql sau file này
-- cũng không mở lại quyền xoá (roles.sql đã được sửa cùng lúc), nhưng nếu dùng roles.sql bản cũ thì phải chạy lại file này.
-- Muốn bỏ khoá (chỉ khi thật sự cần, ví dụ tải nhầm file): xem audit/hoan-tac-khoa-sao-ke.sql và docs/runbook.md mục 12.

-- ---------- Người tải thật (mã người dùng) ----------
alter table public.bank_transactions add column if not exists uploaded_by uuid;

-- ---------- Chặn sửa / xoá, tự ghi người tải ----------
create or replace function public.bank_txn_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who text;
begin
  if tg_op = 'DELETE' then
    raise exception 'Sao kê ngân hàng là dữ liệu gốc, không xoá được.';
  end if;

  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'customer_id') is distinct from (to_jsonb(old) - 'customer_id') then
      raise exception 'Sao kê ngân hàng là dữ liệu gốc, không sửa được. Chỉ được gán khách hàng.';
    end if;
    return new;
  end if;

  -- INSERT
  if nullif(trim(coalesce(new.source_file, '')), '') is null then
    raise exception 'Chỉ thêm được sao kê bằng cách tải file sao kê (thiếu tên file nguồn).';
  end if;
  new.created_at := now();
  new.uploaded_by := auth.uid();
  if auth.uid() is not null then
    select coalesce(nullif(full_name, ''), nullif(username, ''), email) into who
    from public.staff_roles where user_id = auth.uid();
    new.uploaded_by_name := coalesce(who, new.uploaded_by_name);
  else
    new.uploaded_by_name := coalesce(nullif(new.uploaded_by_name, ''), 'Hệ thống');
  end if;
  return new;
end;
$$;

drop trigger if exists a1_guard on public.bank_transactions;
create trigger a1_guard before insert or update or delete on public.bank_transactions
  for each row execute function public.bank_txn_guard();

-- ---------- Tài khoản ngân hàng đang có giao dịch: không xoá được (báo rõ số giao dịch) ----------
create or replace function public.bank_account_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n bigint;
begin
  select count(*) into n from public.bank_transactions where bank_account_id = old.id;
  if n > 0 then
    raise exception 'Tài khoản % % đã có % giao dịch sao kê, không xoá được (sao kê là dữ liệu gốc).',
      old.bank_name, old.account_number, n;
  end if;
  return old;
end;
$$;

drop trigger if exists a1_guard on public.bank_accounts;
create trigger a1_guard before delete on public.bank_accounts
  for each row execute function public.bank_account_guard();

revoke execute on function public.bank_txn_guard() from public, anon, authenticated;
revoke execute on function public.bank_account_guard() from public, anon, authenticated;

-- ---------- Quyền (RLS): Admin + Kế toán xem, thêm, sửa (chỉ cột khách hàng — trigger chặn phần còn lại); không ai xoá ----------
drop policy if exists "rbac all" on public.bank_transactions;
drop policy if exists "rbac select" on public.bank_transactions;
drop policy if exists "rbac insert" on public.bank_transactions;
drop policy if exists "rbac update" on public.bank_transactions;
create policy "rbac select" on public.bank_transactions for select to authenticated using (public.is_fin());
create policy "rbac insert" on public.bank_transactions for insert to authenticated with check (public.is_fin());
create policy "rbac update" on public.bank_transactions for update to authenticated using (public.is_fin()) with check (public.is_fin());

-- ===================== nhat-ky-do-dau.sql =====================
-- Chạy file này trong Supabase: SQL Editor -> New query -> dán -> Run. Chạy nhiều lần không sao.
-- Nhật ký thao tác cho bảng lần đổ dầu (fuel_refills): ghi ai bỏ qua / khôi phục / lập phiếu cho lần đổ dầu,
-- như các bảng tiền khác (TECH_DEBT TD-03, docs/adr/0006).
-- CẦN CHẠY SAU: do-dau.sql và quan-tri.sql (cần hàm audit_row). Đã có trong quan-tri.sql và schema.sql bản hiện tại.
do $$
begin
  if to_regclass('public.fuel_refills') is not null and to_regprocedure('public.audit_row()') is not null then
    drop trigger if exists zz_audit on public.fuel_refills;
    create trigger zz_audit after insert or update or delete on public.fuel_refills
      for each row execute function public.audit_row();
  else
    raise exception 'Chưa có bảng fuel_refills (do-dau.sql) hoặc hàm audit_row (quan-tri.sql). Hãy chạy hai file đó trước.';
  end if;
end $$;

-- ===================== khoi-phuc-ban-ghi.sql =====================
-- Chạy file này trong Supabase: SQL Editor -> New query -> dán -> Run. Chạy nhiều lần không sao.
-- Khôi phục bản ghi đã xoá nhầm từ nhật ký thao tác (TECH_DEBT TD-04, docs/runbook.md mục 8):
-- Admin bấm "Khôi phục" ở dòng nhật ký "Xoá" (trang Quản trị -> Kiểm soát nội bộ -> Nhật ký thao tác).
--   * Chỉ Admin. Chỉ các loại dữ liệu trong danh sách RESTORABLE bên dưới (bảng có khoá "id").
--   * Chèn lại đúng bản ghi cũ (giữ nguyên id, mã DH / PC / PT…, số liệu), các trigger vẫn chạy như khi thêm mới:
--     tháng đã khoá sổ thì bị chặn; phiếu chi luôn về Chờ duyệt (phải duyệt lại); việc khôi phục được ghi nhật ký (Thêm).
--   * Bản ghi đã có lại thì báo, không chèn trùng. Thiếu bản ghi cha (vd. khôi phục điểm trả khi đơn còn đang bị xoá) thì báo.
--   * Ảnh chứng từ đã xoá KHÔNG khôi phục được (nhật ký chỉ giữ dữ liệu, không giữ ảnh).
-- CẦN CHẠY SAU: quan-tri.sql (bảng audit_log, hàm is_staff), roles.sql.

create or replace function public.restore_deleted(p_log bigint) returns text
language plpgsql security definer set search_path = public as $$
declare
  restorable constant text[] := array['customers', 'orders', 'order_stops', 'collections', 'collection_items', 'expenses', 'vehicles', 'bank_accounts', 'fuel_refills'];
  l public.audit_log;
  cols text;
  n int;
  label text;
begin
  if not public.is_staff() then
    raise exception 'Chỉ Admin được khôi phục dữ liệu đã xoá.';
  end if;
  select * into l from public.audit_log where id = p_log;
  if not found or l.action <> 'delete' or l.old_data is null or l.old_data ->> 'id' is null then
    raise exception 'Không tìm thấy dòng nhật ký xoá này.';
  end if;
  if not (l.tbl = any (restorable)) then
    raise exception 'Chưa hỗ trợ khôi phục loại dữ liệu này (%).', l.tbl;
  end if;
  label := coalesce(nullif(l.row_label, ''), l.tbl);

  execute format('select count(*) from public.%I where id::text = $1', l.tbl) into n using l.old_data ->> 'id';
  if n > 0 then
    raise exception '% đang có trong hệ thống (đã được khôi phục trước đó). Không khôi phục lại.', label;
  end if;

  -- Chỉ các cột còn trong bảng, có trong dữ liệu cũ và không phải cột tự tính (generated)
  select string_agg(format('%I', c.column_name), ', ' order by c.ordinal_position) into cols
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = l.tbl and c.is_generated = 'NEVER' and l.old_data ? c.column_name;

  begin
    execute format('insert into public.%1$I (%2$s) overriding system value select %2$s from jsonb_populate_record(null::public.%1$I, $1)', l.tbl, cols)
      using l.old_data;
  exception
    when foreign_key_violation then
      raise exception 'Không khôi phục được %: dữ liệu liên quan (vd. đơn hàng, khách hàng, phiếu cha) đang không có. Hãy khôi phục bản ghi đó trước rồi thử lại.', label;
    when unique_violation then
      raise exception 'Không khôi phục được %: mã hoặc dữ liệu trùng với một bản ghi đang có.', label;
  end;

  return 'Đã khôi phục ' || label || '.'
    || case when l.tbl = 'expenses' then ' Phiếu chi về trạng thái Chờ duyệt, cần duyệt lại.' else '' end;
end;
$$;

revoke execute on function public.restore_deleted(bigint) from public, anon;
grant execute on function public.restore_deleted(bigint) to authenticated;
