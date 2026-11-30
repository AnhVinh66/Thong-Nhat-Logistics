-- Chạy file này trong Supabase: SQL Editor -> New query -> dán TOÀN BỘ -> Run. Chạy nhiều lần không sao.
-- QUYỀN ĐƠN HÀNG (12/2026), theo docs/spec/don-hang.md (REQ-03, REQ-04):
--   - Thêm đơn: Admin, Điều phối (mọi khách); Kinh doanh (chỉ khách mình phụ trách). Kế toán KHÔNG thêm được nữa.
--   - Sửa đơn: Admin và Điều phối. Điều phối được bỏ điểm trả khi sửa đơn nhiều điểm.
--   - Xoá cả đơn: chỉ Admin (không đổi).
-- Chạy SAU roles.sql. roles.sql và schema.sql bản hiện tại đã gồm sẵn nội dung này.
-- Mọi bước nằm trong một giao dịch: có lỗi ở bất kỳ bước nào thì database giữ nguyên như cũ.

begin;

-- Kinh doanh chỉ thêm được điểm trả vào đơn DO MÌNH TẠO (giống va-bao-mat.sql; tạo lại ở đây để file này chạy được độc lập)
create or replace function public.sales_created_order(p_order uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders o where o.id = p_order and o.created_by = auth.uid());
$$;
revoke execute on function public.sales_created_order(uuid) from public, anon;
grant execute on function public.sales_created_order(uuid) to authenticated;

-- Admin hoặc Điều phối: được sửa đơn
create or replace function public.can_edit_order() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('staff', 'dispatcher'), false);
$$;
revoke execute on function public.can_edit_order() from public, anon;
grant execute on function public.can_edit_order() to authenticated;

drop policy if exists "rbac insert" on public.orders;
drop policy if exists "rbac update" on public.orders;
create policy "rbac insert" on public.orders for insert to authenticated
  with check (
    public.can_edit_order()
    or (public.is_sales() and (customer_id is null or public.sales_owns_customer(customer_id)))
  );
create policy "rbac update" on public.orders for update to authenticated using (public.can_edit_order()) with check (public.can_edit_order());

drop policy if exists "rbac insert" on public.order_stops;
drop policy if exists "rbac update" on public.order_stops;
drop policy if exists "rbac delete" on public.order_stops;
create policy "rbac insert" on public.order_stops for insert to authenticated
  with check (
    public.can_edit_order()
    or (public.is_sales() and public.sales_owns_customer(customer_id) and public.sales_created_order(order_id))
  );
create policy "rbac update" on public.order_stops for update to authenticated using (public.can_edit_order()) with check (public.can_edit_order());
create policy "rbac delete" on public.order_stops for delete to authenticated using (public.can_edit_order());

commit;
