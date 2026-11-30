-- Chạy file này trong Supabase: SQL Editor -> New query -> dán TOÀN BỘ -> Run. Chạy nhiều lần không sao.
-- THU TIỀN THEO TỪNG ĐƠN CON (12/2026), theo docs/spec/thu-tien.md:
--   1. Khoản Thu (collection_items) có thêm cột stop_id = đơn con (điểm trả) được gắn tiền.
--      Đơn nhiều điểm: BẮT BUỘC chọn đơn con. Đơn 1 điểm: không có đơn con.
--   2. Chặn thu vượt số còn thiếu của ĐÚNG đơn con đó.
--   3. Đơn con đã có tiền Thu thì không xoá được (khi sửa đơn bỏ điểm trả).
--   4. Gắn đơn con cho các khoản Thu CŨ:
--      - khách có đúng 1 điểm trả trong đơn: gắn thẳng vào điểm đó;
--      - khách có từ 2 điểm trả: tự chia lần lượt theo thứ tự điểm trả (trả đủ điểm -1 rồi mới sang điểm sau),
--        theo thứ tự ngày thu của phiếu. Tổng tiền mỗi phiếu không đổi. Cuối file in ra danh sách các phiếu đã tự chia để kiểm tra.
--      Trong lúc gắn dữ liệu cũ, các trigger của bảng khoản Thu (chặn thu vượt, khoá sổ, nhật ký) được tắt tạm rồi bật lại ngay.
-- Chạy SAU collections.sql, multi-stop.sql, reconcile.sql (và quan-tri.sql nếu có). schema.sql bản hiện tại đã gồm sẵn nội dung này.
-- Nếu sau này chạy lại collections.sql hoặc reconcile.sql thì phải chạy lại file này (2 file đó có bản cũ của hàm sửa phiếu Thu).

begin;

-- ---------- 1. Cột đơn con ----------
alter table public.collection_items add column if not exists stop_id uuid references public.order_stops (id) on delete restrict;
create index if not exists collection_items_stop_idx on public.collection_items (stop_id);

-- ---------- 2. Chặn thu vượt: theo đơn con (đơn nhiều điểm) hoặc theo đơn (đơn 1 điểm) ----------
create or replace function public.check_collection_item() returns trigger
language plpgsql as $$
declare
  cust uuid;
  o record;
  s record;
  fee_total bigint;
  paid_total bigint;
  code text;
begin
  select customer_id into cust from public.collections where id = new.collection_id;
  select id, order_no, order_type, customer_id, fee into o from public.orders where id = new.order_id;
  if o.id is null then
    raise exception 'Không tìm thấy đơn hàng.';
  end if;

  if coalesce(o.order_type, 'single') = 'multi' then
    if new.stop_id is null then
      raise exception 'Đơn DH% có nhiều điểm trả: phải chọn đơn con (DH%-1, DH%-2...) để gắn tiền Thu.',
        lpad(o.order_no::text, 4, '0'), lpad(o.order_no::text, 4, '0'), lpad(o.order_no::text, 4, '0');
    end if;
    select id, order_id, customer_id, fee, stop_no into s from public.order_stops where id = new.stop_id;
    if s.id is null or s.order_id <> new.order_id or s.customer_id <> cust then
      raise exception 'Đơn con này không thuộc đơn hàng hoặc khách hàng đã chọn.';
    end if;
    code := 'DH' || lpad(o.order_no::text, 4, '0') || '-' || s.stop_no;
    fee_total := s.fee;
    select coalesce(sum(i.amount), 0) into paid_total
    from public.collection_items i where i.stop_id = new.stop_id and i.id <> new.id;
  else
    if new.stop_id is not null then
      raise exception 'Đơn 1 điểm không có đơn con.';
    end if;
    if o.customer_id is distinct from cust then
      raise exception 'Đơn hàng này không thuộc khách hàng đã chọn.';
    end if;
    code := 'DH' || lpad(o.order_no::text, 4, '0');
    fee_total := o.fee;
    select coalesce(sum(i.amount), 0) into paid_total
    from public.collection_items i join public.collections c on c.id = i.collection_id
    where i.order_id = new.order_id and c.customer_id = cust and i.id <> new.id;
  end if;

  if paid_total + new.amount > fee_total then
    raise exception 'Số tiền thu vượt quá số còn thiếu của % (còn thiếu % đ).', code, greatest(fee_total - paid_total, 0);
  end if;
  return new;
end;
$$;

drop trigger if exists collection_items_check on public.collection_items;
create trigger collection_items_check before insert or update on public.collection_items
  for each row execute function public.check_collection_item();

-- ---------- 3. Sửa phiếu Thu: lưu cả đơn con ----------
create or replace function public.update_collection(
  p_id uuid, p_customer uuid, p_amount bigint, p_method text, p_date date, p_content text, p_items jsonb, p_by text,
  p_bank uuid default null
) returns void
language plpgsql as $fn$
begin
  update public.collections
     set customer_id = p_customer, amount = p_amount, method = p_method, collected_on = p_date,
         content = p_content, bank_account_id = p_bank, updated_at = now(), updated_by_name = p_by
   where id = p_id;
  if not found then
    raise exception 'Không tìm thấy phiếu Thu (có thể đã bị xoá hoặc bạn không có quyền).';
  end if;
  delete from public.collection_items where collection_id = p_id;
  insert into public.collection_items (collection_id, order_id, stop_id, amount)
  select p_id, (x ->> 'order_id')::uuid, nullif(x ->> 'stop_id', '')::uuid, (x ->> 'amount')::bigint
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x;
end;
$fn$;

revoke execute on function public.update_collection(uuid, uuid, bigint, text, date, text, jsonb, text, uuid) from public, anon;
grant execute on function public.update_collection(uuid, uuid, bigint, text, date, text, jsonb, text, uuid) to authenticated;

-- ---------- 4. Gắn đơn con cho khoản Thu cũ ----------
create temp table if not exists thu_tu_chia (
  phieu text, don_con text, so_tien bigint, ghi_chu text
);
truncate thu_tu_chia;

alter table public.collection_items disable trigger user;

do $$
declare
  g record;
  it record;
  st record;
  last_stop record;
  n_stops int;
  left_amt bigint;
  part bigint;
  first_part boolean;
  ord_no bigint;
begin
  for g in
    select i.order_id, c.customer_id
    from public.collection_items i
    join public.collections c on c.id = i.collection_id
    join public.orders o on o.id = i.order_id
    where i.stop_id is null and o.order_type = 'multi'
    group by i.order_id, c.customer_id
  loop
    select count(*) into n_stops from public.order_stops where order_id = g.order_id and customer_id = g.customer_id;
    continue when n_stops = 0; -- dữ liệu lệch (khách không còn điểm trả nào trong đơn): để nguyên
    select order_no into ord_no from public.orders where id = g.order_id;
    select id, stop_no into last_stop from public.order_stops
      where order_id = g.order_id and customer_id = g.customer_id order by stop_no desc limit 1;

    for it in
      select i.id, i.collection_id, i.amount, c.collection_no
      from public.collection_items i join public.collections c on c.id = i.collection_id
      where i.order_id = g.order_id and c.customer_id = g.customer_id and i.stop_id is null
      order by c.collected_on, c.created_at, i.id
    loop
      left_amt := it.amount;
      first_part := true;
      -- Còn thiếu của từng điểm trả, tính lại cho mỗi khoản Thu (đã trừ phần vừa gắn ở các khoản trước)
      for st in
        select s.id, s.stop_no,
               s.fee - coalesce((select sum(x.amount) from public.collection_items x where x.stop_id = s.id), 0) as cap
        from public.order_stops s
        where s.order_id = g.order_id and s.customer_id = g.customer_id
        order by s.stop_no
      loop
        exit when left_amt <= 0;
        continue when st.cap <= 0;
        part := least(left_amt, st.cap);
        if first_part then
          update public.collection_items set stop_id = st.id, amount = part where id = it.id;
          first_part := false;
        else
          insert into public.collection_items (collection_id, order_id, stop_id, amount) values (it.collection_id, g.order_id, st.id, part);
        end if;
        left_amt := left_amt - part;
        if n_stops > 1 then
          insert into thu_tu_chia values ('PT' || lpad(it.collection_no::text, 4, '0'), 'DH' || lpad(ord_no::text, 4, '0') || '-' || st.stop_no, part, 'tự chia theo thứ tự điểm trả');
        end if;
      end loop;
      -- Thu nhiều hơn cước (không nên có): dồn phần dư vào điểm trả cuối để giữ nguyên tổng tiền của phiếu
      if left_amt > 0 then
        if first_part then
          update public.collection_items set stop_id = last_stop.id where id = it.id;
        else
          insert into public.collection_items (collection_id, order_id, stop_id, amount) values (it.collection_id, g.order_id, last_stop.id, left_amt);
        end if;
        insert into thu_tu_chia values ('PT' || lpad(it.collection_no::text, 4, '0'), 'DH' || lpad(ord_no::text, 4, '0') || '-' || last_stop.stop_no, left_amt, 'THU VƯỢT CƯỚC - cần kiểm tra');
      end if;
    end loop;
  end loop;
end $$;

alter table public.collection_items enable trigger user;

commit;

-- Danh sách khoản Thu cũ đã được TỰ CHIA (khách có từ 2 đơn con trong cùng một đơn). Không có dòng nào = không có phiếu nào phải chia.
-- Kiểm tra lại các phiếu này ở mục Thu tiền; chia chưa đúng thì mở phiếu, bấm Sửa và chọn lại đơn con.
select phieu as "Phiếu Thu", don_con as "Đơn con", so_tien as "Số tiền", ghi_chu as "Ghi chú" from thu_tu_chia order by phieu, don_con;
