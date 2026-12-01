-- CHỈ chạy khi thật sự cần bỏ khoá sao kê của supabase/khoa-sao-ke.sql (ví dụ tải nhầm file, cần xoá dòng sai).
-- Chủ doanh nghiệp quyết định; làm xong việc cần làm thì CHẠY LẠI supabase/khoa-sao-ke.sql ngay để khoá lại.
-- Không đụng tới dữ liệu. Mọi sửa / xoá trong lúc mở khoá vẫn được ghi nhật ký thao tác (audit_log).
-- Cách an toàn hơn (chỉ mở khoá trong một lần chạy): xem docs/runbook.md mục 12.
begin;

drop trigger if exists a1_guard on public.bank_transactions;
drop trigger if exists a1_guard on public.bank_accounts;

drop policy if exists "rbac select" on public.bank_transactions;
drop policy if exists "rbac insert" on public.bank_transactions;
drop policy if exists "rbac update" on public.bank_transactions;
drop policy if exists "rbac all" on public.bank_transactions;
create policy "rbac all" on public.bank_transactions for all to authenticated using (public.is_fin()) with check (public.is_fin());

commit;
