// Tiện ích dùng chung cho các trang Quản trị (giai đoạn 3): tháng, tải đủ dữ liệu, cài đặt quản trị.
import { supabase, displayLogin } from './supabase';

export const pad = (n) => String(n).padStart(2, '0');
// Hôm nay theo giờ Việt Nam: "2026-11-29"
export const todayVN = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
export const monthStart = (day) => `${day.slice(0, 7)}-01`;
export const lastDay = (m) => {
  const y = +m.slice(0, 4), mo = +m.slice(5, 7);
  return `${m.slice(0, 7)}-${pad(new Date(Date.UTC(y, mo, 0)).getUTCDate())}`;
};
export const addMonth = (m, n) => {
  const i = +m.slice(0, 4) * 12 + (+m.slice(5, 7) - 1) + n;
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}-01`;
};
export const monthLabel = (m) => `Tháng ${m.slice(5, 7)}/${m.slice(0, 4)}`;
export const monthShort = (m) => `T${+m.slice(5, 7)}/${m.slice(2, 4)}`;
export const daysAgo = (day, today = todayVN()) => Math.round((Date.parse(today) - Date.parse(day.slice(0, 10))) / 86400e3);

// Supabase trả tối đa 1.000 dòng mỗi lần: tải lần lượt từng trang cho đủ
export async function fetchAll(build, size = 1000) {
  const out = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await build().range(from, from + size - 1);
    if (error) return { data: out, error };
    out.push(...(data || []));
    if (!data || data.length < size) return { data: out, error: null };
  }
}

export const DEFAULT_SETTINGS = { approve_limit: 2000000, lost_signal_hours: 2 };
export async function loadSettings() {
  const { data } = await supabase.from('mgmt_settings').select('*').eq('id', 1).maybeSingle();
  return { ...DEFAULT_SETTINGS, ...(data || {}) };
}

export async function myName() {
  const { data } = await supabase.auth.getUser();
  return displayLogin(data?.user?.email);
}

export const taskCode = (n) => 'CV' + String(n ?? 0).padStart(4, '0');

// Số có dấu: −1.234.000 đ
export const signedVnd = (n, vnd) => (n < 0 ? `−${vnd(-n)}` : vnd(n));
export const pctOf = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1).replace('.', ',')}%` : '—');

// Lỗi "chưa chạy SQL": bảng / hàm chưa có trên Supabase
export const missingSql = (error) => ['42P01', 'PGRST205', 'PGRST202', '42883', 'PGRST204'].includes(error?.code);
export const SQL_HINT = 'Chưa có dữ liệu quản trị. Hãy chạy supabase/quan-tri.sql trên Supabase (README mục 3zb).';
