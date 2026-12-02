// Các truy vấn nặng nhất của CMS, viết lại bằng SQL gần đúng như câu mà trang gọi qua Supabase (PostgREST).
// Dùng để đo thời gian trên database thật (scripts/perf/run.mjs, workflow "Kiểm tra database thật")
// và để test cú pháp trên Postgres tạm (tests/db/perf.test.js). Chỉ ĐỌC dữ liệu.
// target: mục tiêu thời gian chạy trong database (mili giây) — docs/kien-truc.md mục 7 (B2 của checklist).
// tempTable: hàm có tạo bảng tạm nên không chạy được trong giao dịch READ ONLY; vẫn chạy trong giao dịch rồi ROLLBACK (không lưu gì).
export const LIST_MS = 1000;
export const REPORT_MS = 3000;

export const QUERIES = [
  {
    id: 'don-hang',
    name: 'Đơn hàng: danh sách mọi đơn kèm khách và điểm trả',
    target: LIST_MS,
    sql: `select o.*, to_jsonb(c) as customer,
            (select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('customer', to_jsonb(sc))), '[]') from public.order_stops s
               left join public.customers sc on sc.id = s.customer_id where s.order_id = o.id) as stops
          from public.orders o left join public.customers c on c.id = o.customer_id
          order by o.created_at desc`,
  },
  {
    id: 'thu-tien',
    name: 'Thu tiền: danh sách phiếu Thu kèm phân bổ, đơn, sao kê',
    target: LIST_MS,
    sql: `select k.*, to_jsonb(c) as customer, to_jsonb(b) as bank, to_jsonb(t) as txn,
            (select coalesce(jsonb_agg(to_jsonb(i) || jsonb_build_object('order', to_jsonb(o))), '[]') from public.collection_items i
               left join public.orders o on o.id = i.order_id where i.collection_id = k.id) as items
          from public.collections k
          left join public.customers c on c.id = k.customer_id
          left join public.bank_accounts b on b.id = k.bank_account_id
          left join public.bank_transactions t on t.id = k.bank_transaction_id
          order by k.collected_on desc, k.collection_no desc`,
  },
  {
    id: 'chi-tien',
    name: 'Chi tiền: danh sách phiếu Chi kèm xe, ngân hàng, sao kê, ảnh',
    target: LIST_MS,
    sql: `select e.*, v.plate, b.bank_name, t.txn_time, (select count(*) from public.expense_photos p where p.expense_id = e.id) as photos
          from public.expenses e
          left join public.vehicles v on v.id = e.vehicle_id
          left join public.bank_accounts b on b.id = e.bank_account_id
          left join public.bank_transactions t on t.id = e.bank_transaction_id
          order by e.expense_date desc, e.expense_no desc`,
  },
  {
    id: 'khach-hang',
    name: 'Khách hàng: danh sách khách kèm đơn và tiền đã thu',
    target: LIST_MS,
    sql: `select c.*,
            (select count(*) from public.orders o where o.customer_id = c.id) as orders,
            (select coalesce(sum(i.amount), 0) from public.collection_items i join public.collections k on k.id = i.collection_id where k.customer_id = c.id) as paid
          from public.customers c order by c.name`,
  },
  {
    id: 'sao-ke',
    name: 'Ngân hàng: 1 trang sao kê (50 dòng mới nhất) của tài khoản nhiều giao dịch nhất',
    target: LIST_MS,
    sql: `select * from public.bank_transactions_v
          where bank_account_id = (select bank_account_id from public.bank_transactions group by 1 order by count(*) desc limit 1)
          order by txn_time desc, seq desc limit 50`,
  },
  {
    id: 'sao-ke-tong',
    name: 'Ngân hàng: tổng tiền vào / ra mọi tài khoản (bank_totals)',
    target: LIST_MS,
    sql: `select * from public.bank_totals(null, null, null, null, 'all')`,
  },
  {
    id: 'nhat-ky',
    name: 'Kiểm soát nội bộ: 200 dòng nhật ký mới nhất trong 2 tháng',
    target: LIST_MS,
    sql: `select * from public.audit_log where at >= now() - interval '2 months' order by at desc limit 200`,
  },
  {
    id: 'lai-lo',
    name: 'Lãi lỗ theo xe: cả năm hiện tại (vehicle_profit)',
    target: REPORT_MS,
    sql: `select * from public.vehicle_profit(date_trunc('year', current_date)::date, (date_trunc('year', current_date) + interval '1 year - 1 day')::date, false)`,
  },
  {
    id: 'cong-no',
    name: 'Công nợ theo tuổi nợ (receivable_aging)',
    target: REPORT_MS,
    sql: `select * from public.receivable_aging()`,
  },
  {
    id: 'dieu-hanh-xe',
    name: 'Bảng điều hành: số liệu xe × tháng, 13 tháng (mgmt_vehicle_month)',
    target: REPORT_MS,
    tempTable: true,
    sql: `select * from public.mgmt_vehicle_month((date_trunc('month', current_date) - interval '12 months')::date, current_date)`,
  },
  {
    id: 'dieu-hanh-chung',
    name: 'Bảng điều hành: chi phí chung theo tháng, 13 tháng (mgmt_overhead_month)',
    target: REPORT_MS,
    sql: `select * from public.mgmt_overhead_month((date_trunc('month', current_date) - interval '12 months')::date, current_date)`,
  },
];
