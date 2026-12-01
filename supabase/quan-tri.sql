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
