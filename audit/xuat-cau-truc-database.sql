-- XUẤT CẤU TRÚC DATABASE ĐỂ CHUYÊN GIA KIỂM TRA BẢO MẬT
-- ---------------------------------------------------------------------------------------------
-- File này CHỈ ĐỌC (toàn bộ là SELECT): không tạo, sửa hay xoá gì, và KHÔNG xuất bất kỳ dòng dữ liệu nào
-- của khách hàng, tiền, tài khoản. Nó chỉ liệt kê cấu trúc: bảng, cột, chính sách bảo mật (RLS), hàm, quyền.
-- Không chứa mật khẩu hay khoá.
--
-- Cách dùng:
--   1. Supabase -> SQL Editor -> New query -> dán TOÀN BỘ file này -> Run.
--   2. Kết quả hiện thành 1 bảng 4 cột (ord, section, object, detail). Bấm "Download CSV" (hoặc Export) ở phần kết quả.
--   3. Gửi file CSV đó cho chuyên gia. Phần "CẢNH BÁO" nằm trên cùng.
--
-- Lưu ý: file này nằm ở thư mục audit/, KHÔNG thuộc chuỗi file cần chạy để dựng database (thư mục supabase/).
-- ---------------------------------------------------------------------------------------------

with
-- Danh sách bảng / view của schema public và storage
tb as (
  select n.nspname as sch, c.relname as name, c.relkind, c.oid,
         c.relrowsecurity as rls, c.relforcerowsecurity as frls,
         c.reltuples::bigint as est, c.reloptions
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'storage')
    and c.relkind in ('r', 'p', 'v', 'm')
),
-- Hàm do người dùng tạo trong schema public (bỏ qua hàm của extension)
fn as (
  select p.oid, p.proname, p.prosecdef, p.proconfig,
         pg_get_function_identity_arguments(p.oid) as args,
         pg_get_function_result(p.oid) as result
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prokind = 'f'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
)
select ord, section, object, detail
from (

  -- ===== 0. CẢNH BÁO TỰ ĐỘNG (chỉ là gợi ý để chuyên gia xem trước, không thay thế việc đánh giá) =====
  select 0 as ord, 'CẢNH BÁO: bảng chưa bật RLS' as section,
         sch || '.' || name as object,
         'Bảng ở schema public chưa bật Row Level Security. Nếu vai trò anon/authenticated được cấp quyền thì dữ liệu có thể bị đọc/ghi ngoài ý muốn.' as detail
  from tb
  where sch = 'public' and relkind in ('r', 'p') and not rls

  union all
  select 0, 'CẢNH BÁO: bật RLS nhưng chưa có policy',
         sch || '.' || name,
         'Bật RLS nhưng không có policy nào: người dùng thường không truy cập được gì. Kiểm tra xem có chủ ý không.'
  from tb
  where sch = 'public' and relkind in ('r', 'p') and rls
    and not exists (select 1 from pg_policies pp where pp.schemaname = tb.sch and pp.tablename = tb.name)

  union all
  select 0, 'CẢNH BÁO: policy cho phép mọi dòng (true)',
         schemaname || '.' || tablename || ' :: ' || policyname,
         cmd || ' | roles=' || roles::text || ' | USING ' || coalesce(qual, '-') || ' | CHECK ' || coalesce(with_check, '-')
  from pg_policies
  where schemaname in ('public', 'storage')
    and (qual = 'true' or with_check = 'true')

  union all
  select 0, 'CẢNH BÁO: view không chạy theo quyền người gọi',
         sch || '.' || name,
         'View mặc định chạy bằng quyền chủ sở hữu và có thể bỏ qua RLS của bảng gốc (trừ khi bật security_invoker).'
  from tb
  where sch = 'public' and relkind = 'v'
    and (reloptions is null or not (reloptions::text like '%security_invoker=true%'))

  union all
  select 0, 'CẢNH BÁO: hàm SECURITY DEFINER không đặt search_path',
         proname || '(' || args || ')',
         'Hàm chạy bằng quyền chủ sở hữu nhưng chưa cố định search_path: rủi ro bị đánh lừa gọi nhầm đối tượng.'
  from fn
  where prosecdef and (proconfig is null or not (proconfig::text like '%search_path%'))

  union all
  select 0, 'CẢNH BÁO: hàm SECURITY DEFINER mà anon gọi được',
         proname || '(' || args || ')',
         'Người chưa đăng nhập (anon) có quyền EXECUTE hàm chạy bằng quyền cao. Kiểm tra hàm có tự kiểm tra quyền bên trong không.'
  from fn
  where prosecdef and has_function_privilege('anon', oid, 'EXECUTE')

  union all
  select 0, 'CẢNH BÁO: kho ảnh công khai',
         id,
         'Bucket public = true: ai có đường dẫn đều xem được file, không cần đăng nhập.'
  from storage.buckets
  where public

  -- ===== 1. BẢNG VÀ VIEW =====
  union all
  select 1, 'Bảng / view',
         sch || '.' || name,
         case relkind when 'r' then 'bảng' when 'p' then 'bảng phân vùng' when 'v' then 'view' else 'materialized view' end
         || ' | RLS: ' || case when rls then 'BẬT' else 'TẮT' end
         || case when frls then ' (force)' else '' end
         || ' | ~' || est || ' dòng'
         || ' | anon: S=' || has_table_privilege('anon', oid, 'SELECT')
         || ' I=' || has_table_privilege('anon', oid, 'INSERT')
         || ' U=' || has_table_privilege('anon', oid, 'UPDATE')
         || ' D=' || has_table_privilege('anon', oid, 'DELETE')
         || ' | authenticated: S=' || has_table_privilege('authenticated', oid, 'SELECT')
         || ' I=' || has_table_privilege('authenticated', oid, 'INSERT')
         || ' U=' || has_table_privilege('authenticated', oid, 'UPDATE')
         || ' D=' || has_table_privilege('authenticated', oid, 'DELETE')
  from tb

  -- ===== 2. CỘT =====
  union all
  select 2, 'Cột',
         table_name || '.' || column_name,
         data_type || ' | ' || case is_nullable when 'YES' then 'cho phép trống' else 'bắt buộc' end
         || coalesce(' | mặc định: ' || column_default, '')
  from information_schema.columns
  where table_schema = 'public'

  -- ===== 3. CHÍNH SÁCH BẢO MẬT (RLS POLICY) =====
  union all
  select 3, 'Policy RLS',
         schemaname || '.' || tablename || ' :: ' || policyname,
         cmd || ' | ' || permissive || ' | roles=' || roles::text
         || ' | USING ' || coalesce(qual, '-') || ' | CHECK ' || coalesce(with_check, '-')
  from pg_policies
  where schemaname in ('public', 'storage')

  -- ===== 4. HÀM =====
  union all
  select 4, 'Hàm',
         proname || '(' || args || ')',
         'trả về ' || result
         || ' | ' || case when prosecdef then 'SECURITY DEFINER' else 'SECURITY INVOKER' end
         || ' | cấu hình: ' || coalesce(proconfig::text, '-')
         || ' | anon gọi được: ' || has_function_privilege('anon', oid, 'EXECUTE')
         || ' | authenticated gọi được: ' || has_function_privilege('authenticated', oid, 'EXECUTE')
  from fn

  -- ===== 5. TRIGGER =====
  union all
  select 5, 'Trigger',
         c.relname || ' :: ' || t.tgname,
         pg_get_triggerdef(t.oid)
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  where not t.tgisinternal and n.nspname = 'public'

  -- ===== 6. KHO ẢNH (STORAGE) =====
  union all
  select 6, 'Kho ảnh (bucket)',
         id,
         'công khai: ' || public
         || ' | giới hạn dung lượng: ' || coalesce(file_size_limit::text, 'không')
         || ' | loại file cho phép: ' || coalesce(allowed_mime_types::text, 'mọi loại')
  from storage.buckets

  -- ===== 7. EXTENSION =====
  union all
  select 7, 'Extension', extname, 'phiên bản ' || extversion
  from pg_extension

) x
order by ord, section, object;
