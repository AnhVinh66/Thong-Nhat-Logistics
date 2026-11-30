// Mã hiển thị (tách riêng khỏi lib/supabase.js để hàm thuần và test dùng được mà không tạo client Supabase)
export const orderCode = (n) => 'DH' + String(n).padStart(4, '0');

// Mã đơn con của điểm trả: DH0004-1, DH0004-2... (stopNo do database cấp, cố định, không dùng lại)
export const stopCode = (orderNo, stopNo) => `${orderCode(orderNo)}-${stopNo}`;
