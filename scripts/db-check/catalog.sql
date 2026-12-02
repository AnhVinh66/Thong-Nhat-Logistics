-- Danh sách đối tượng trong schema public, mỗi dòng: "<loại>|<tên>|<chi tiết>".
-- Chạy trên database thật và trên Postgres tạm đã nạp supabase/schema.sql, rồi so sánh (scripts/db-check/compare.mjs).
-- Chỉ ĐỌC danh mục hệ thống, không đụng dữ liệu.
select kind || '|' || name || '|' || coalesce(detail, '') as line from (
  select 'table' as kind, c.relname as name, case when c.relrowsecurity then 'rls' else 'no-rls' end as detail
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
  union all
  select 'view', c.relname, null
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'v'
  union all
  select 'column', c.relname || '.' || a.attname, format_type(a.atttypid, a.atttypmod)
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped
  union all
  select 'policy', p.tablename || '.' || p.policyname, p.cmd
  from pg_policies p where p.schemaname = 'public'
  union all
  select 'policy', 'storage.objects.' || p.policyname, p.cmd
  from pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects'
  union all
  select 'trigger', c.relname || '.' || t.tgname, null
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and not t.tgisinternal
  union all
  select 'function', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', null
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f'
    and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
) x
order by 1;
