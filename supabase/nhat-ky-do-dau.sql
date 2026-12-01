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
