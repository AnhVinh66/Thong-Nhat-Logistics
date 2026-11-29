-- Chạy file này trong Supabase: SQL Editor -> New query -> dán -> Run. Chạy nhiều lần không sao.
-- Giai đoạn 2 — Vận hành chuyến xe. CẦN CHẠY SAU order-status.sql, expenses.sql và roles.sql.
--   1. Ảnh chứng từ lưu vị trí GPS lúc chụp; tài khoản Lái xe BẮT BUỘC có vị trí mới lưu được ảnh.
--   2. Đơn / điểm trả chỉ Hoàn thành khi có ảnh BIÊN BẢN giao nhận (ảnh bill không còn tính).
--   3. Bảng order_trips: giờ bắt đầu / kết thúc, km có hàng, km rỗng, thời gian chờ của từng chuyến (tính từ GPS Vietmap).
--   4. Loại phiếu chi mới "Phí cầu đường" (bắt buộc chọn xe).

-- ---------- 1. Vị trí lúc chụp chứng từ ----------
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

-- ---------- 2. Hoàn thành = có ảnh biên bản giao nhận ----------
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

-- Tính lại trạng thái đơn đã có (đơn chỉ có ảnh bill sẽ về Chưa hoàn thành)
update public.order_stops set status = status;
update public.orders set status = status;

-- ---------- 3. Chuyến xe (kết quả ghép đơn với GPS Vietmap) ----------
create table if not exists public.order_trips (
  order_id uuid primary key references public.orders (id) on delete cascade,
  plate text not null,
  ship_date date not null,
  start_at timestamptz,               -- xe rời điểm lấy hàng
  end_at timestamptz,                 -- xe đến điểm trả cuối
  loaded_km numeric(8, 1) check (loaded_km >= 0),   -- từ điểm lấy hàng đến điểm trả cuối
  empty_km numeric(8, 1) check (empty_km >= 0),     -- từ điểm trả chuyến trước (hoặc bãi xe) đến điểm lấy hàng
  return_km numeric(8, 1) check (return_km >= 0),   -- chuyến cuối ngày: từ điểm trả cuối về bãi xe
  pickup_wait_sec integer check (pickup_wait_sec >= 0),
  delivery_wait_sec integer check (delivery_wait_sec >= 0),
  points integer not null default 0,  -- số điểm trả có vị trí lúc chụp biên bản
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

-- ---------- 4. Loại phiếu chi "Phí cầu đường" ----------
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
