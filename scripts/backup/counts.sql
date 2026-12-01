-- Số dòng của mọi bảng trong schema public và bảng tài khoản auth.users, mỗi dòng: "<bảng> <số dòng>".
-- Dùng khi sao lưu (scripts/backup/dump.sh) và khi diễn tập khôi phục (scripts/backup/verify.sh) để đối chiếu.
select t.table_schema || '.' || t.table_name,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', t.table_schema, t.table_name), false, true, '')))[1]::text::bigint
from information_schema.tables t
where t.table_type = 'BASE TABLE'
  and (t.table_schema = 'public' or (t.table_schema = 'auth' and t.table_name in ('users', 'identities')))
order by 1;
