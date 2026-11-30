-- Chạy file này trong Supabase: SQL Editor -> New query -> dán TOÀN BỘ -> Run. Chạy nhiều lần không sao.
-- VÁ BẢO MẬT (11/2026). Chạy SAU roles.sql (nếu sau này chạy lại roles.sql bản mới thì không cần chạy lại file này). Không sửa, không xoá dòng dữ liệu nào, chỉ đổi quyền truy cập.
--   1. Ảnh bill thu tiền / hoá đơn chi: chỉ xem được ảnh của phiếu mà mình được xem.
--   2. Kinh doanh không gắn được điểm trả vào đơn của người khác.
--   3. Người chưa đăng nhập không gọi được các hàm quyền cao.
-- Mọi bước nằm trong một giao dịch: có lỗi ở bất kỳ bước nào thì database giữ nguyên như cũ.
-- roles.sql và schema.sql bản hiện tại đã gồm sẵn nội dung này. Muốn quay lại: chạy audit/hoan-tac-va-bao-mat.sql

begin;

-- [hàm]
-- Kinh doanh chỉ thêm được điểm trả vào đơn DO MÌNH TẠO (không gắn vào đơn của người khác)
create or replace function public.sales_created_order(p_order uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders o where o.id = p_order and o.created_by = auth.uid());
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
-- [/hàm]

-- ---------- Điểm trả hàng ----------
drop policy if exists "rbac insert" on public.order_stops;
-- [điểm trả]
create policy "rbac insert" on public.order_stops for insert to authenticated
  with check (
    public.is_staff() or public.my_role() in ('accountant', 'dispatcher')
    or (public.is_sales() and public.sales_owns_customer(customer_id) and public.sales_created_order(order_id))
  );
-- [/điểm trả]

-- ---------- Kho ảnh ----------
-- [kho ảnh]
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
-- [/kho ảnh]

-- ---------- Tự kiểm tra: sai thì huỷ toàn bộ ----------
do $$
declare n int;
begin
  select count(*) into n from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
    and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
    and has_function_privilege('anon', p.oid, 'EXECUTE');
  if n > 0 then
    raise exception 'Còn % hàm quyền cao mà người chưa đăng nhập gọi được. Đã huỷ bản vá.', n;
  end if;
  if not has_function_privilege('authenticated', 'public.can_see_expense_file(text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.my_role()', 'EXECUTE') then
    raise exception 'Người đã đăng nhập bị mất quyền cần thiết. Đã huỷ bản vá.';
  end if;
end $$;

commit;

select 'Đã vá xong' as ket_qua;
