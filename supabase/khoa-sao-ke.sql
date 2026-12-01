-- Chạy file này trong Supabase: SQL Editor -> New query -> dán -> Run. Chạy nhiều lần không sao.
-- Khoá cứng sao kê ngân hàng (TECH_DEBT TD-22, TD-23; docs/spec/ngan-hang.md REQ-06, REQ-20, REQ-25):
--   1. Dòng sao kê là dữ liệu gốc: KHÔNG AI (kể cả Admin) sửa được ngày giờ, số tiền, số dư, nội dung, tài khoản,
--      tên file, người tải. Chỉ được gán / bỏ khách hàng (cột customer_id).
--   2. KHÔNG AI (kể cả Admin) xoá được dòng sao kê; vì vậy tài khoản ngân hàng ĐANG CÓ giao dịch cũng không xoá được.
--   3. Thêm dòng chỉ qua chức năng tải file: bắt buộc có tên file nguồn; người tải do database tự ghi theo tài khoản
--      đang đăng nhập (bỏ qua tên trình duyệt gửi lên).
-- CẦN CHẠY SAU: bank.sql, roles.sql (và sau simple-users.sql để có tên người dùng). Chạy lại roles.sql sau file này
-- cũng không mở lại quyền xoá (roles.sql đã được sửa cùng lúc), nhưng nếu dùng roles.sql bản cũ thì phải chạy lại file này.
-- Muốn bỏ khoá (chỉ khi thật sự cần, ví dụ tải nhầm file): xem audit/hoan-tac-khoa-sao-ke.sql và docs/runbook.md mục 12.

-- ---------- Người tải thật (mã người dùng) ----------
alter table public.bank_transactions add column if not exists uploaded_by uuid;

-- ---------- Chặn sửa / xoá, tự ghi người tải ----------
create or replace function public.bank_txn_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who text;
begin
  if tg_op = 'DELETE' then
    raise exception 'Sao kê ngân hàng là dữ liệu gốc, không xoá được.';
  end if;

  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'customer_id') is distinct from (to_jsonb(old) - 'customer_id') then
      raise exception 'Sao kê ngân hàng là dữ liệu gốc, không sửa được. Chỉ được gán khách hàng.';
    end if;
    return new;
  end if;

  -- INSERT
  if nullif(trim(coalesce(new.source_file, '')), '') is null then
    raise exception 'Chỉ thêm được sao kê bằng cách tải file sao kê (thiếu tên file nguồn).';
  end if;
  new.created_at := now();
  new.uploaded_by := auth.uid();
  if auth.uid() is not null then
    select coalesce(nullif(full_name, ''), nullif(username, ''), email) into who
    from public.staff_roles where user_id = auth.uid();
    new.uploaded_by_name := coalesce(who, new.uploaded_by_name);
  else
    new.uploaded_by_name := coalesce(nullif(new.uploaded_by_name, ''), 'Hệ thống');
  end if;
  return new;
end;
$$;

drop trigger if exists a1_guard on public.bank_transactions;
create trigger a1_guard before insert or update or delete on public.bank_transactions
  for each row execute function public.bank_txn_guard();

-- ---------- Tài khoản ngân hàng đang có giao dịch: không xoá được (báo rõ số giao dịch) ----------
create or replace function public.bank_account_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n bigint;
begin
  select count(*) into n from public.bank_transactions where bank_account_id = old.id;
  if n > 0 then
    raise exception 'Tài khoản % % đã có % giao dịch sao kê, không xoá được (sao kê là dữ liệu gốc).',
      old.bank_name, old.account_number, n;
  end if;
  return old;
end;
$$;

drop trigger if exists a1_guard on public.bank_accounts;
create trigger a1_guard before delete on public.bank_accounts
  for each row execute function public.bank_account_guard();

revoke execute on function public.bank_txn_guard() from public, anon, authenticated;
revoke execute on function public.bank_account_guard() from public, anon, authenticated;

-- ---------- Quyền (RLS): Admin + Kế toán xem, thêm, sửa (chỉ cột khách hàng — trigger chặn phần còn lại); không ai xoá ----------
drop policy if exists "rbac all" on public.bank_transactions;
drop policy if exists "rbac select" on public.bank_transactions;
drop policy if exists "rbac insert" on public.bank_transactions;
drop policy if exists "rbac update" on public.bank_transactions;
create policy "rbac select" on public.bank_transactions for select to authenticated using (public.is_fin());
create policy "rbac insert" on public.bank_transactions for insert to authenticated with check (public.is_fin());
create policy "rbac update" on public.bank_transactions for update to authenticated using (public.is_fin()) with check (public.is_fin());
