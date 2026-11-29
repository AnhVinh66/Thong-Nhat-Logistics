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
