-- CHỈ chạy khi bản vá supabase/va-bao-mat.sql làm hỏng chức năng nào đó: trả các quyền về như trước khi vá.
-- Không đụng tới dữ liệu. Sau khi chạy, các điểm yếu về ảnh và điểm trả sẽ mở lại.
begin;

drop policy if exists "rbac insert" on public.order_stops;
create policy "rbac insert" on public.order_stops for insert to authenticated
  with check (public.is_staff() or public.my_role() in ('accountant', 'dispatcher') or (public.is_sales() and public.sales_owns_customer(customer_id)));

drop policy if exists "collection bills select" on storage.objects;
drop policy if exists "collection bills insert" on storage.objects;
create policy "collection bills select" on storage.objects for select to authenticated
  using (bucket_id = 'collection-bills' and public.my_role() in ('staff', 'accountant', 'dispatcher', 'sales'));
create policy "collection bills insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'collection-bills' and public.my_role() in ('staff', 'sales'));

drop policy if exists "expense docs select" on storage.objects;
drop policy if exists "expense docs insert" on storage.objects;
drop policy if exists "expense docs delete" on storage.objects;
create policy "expense docs select" on storage.objects for select to authenticated using (bucket_id = 'expense-docs' and public.is_office());
create policy "expense docs insert" on storage.objects for insert to authenticated with check (bucket_id = 'expense-docs' and public.is_office());
create policy "expense docs delete" on storage.objects for delete to authenticated using (bucket_id = 'expense-docs' and public.is_office());

-- Trả quyền gọi 2 hàm đối soát và 2 hàm trạng thái cho người đã đăng nhập (không mở lại cho người chưa đăng nhập)
grant execute on function public.try_match_txn(uuid), public.try_match_txn_out(uuid),
  public.order_is_done(uuid, text), public.stop_is_done(uuid) to authenticated;

commit;
