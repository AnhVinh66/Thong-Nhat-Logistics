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
