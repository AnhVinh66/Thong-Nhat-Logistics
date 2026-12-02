#!/usr/bin/env bash
# Kiểm tra chuỗi kết nối database (Secret SUPABASE_DB_URL) trước khi dùng, KHÔNG in chuỗi ra màn hình.
# Lý do: mật khẩu có ký tự @ / # ? % : làm chuỗi bị cắt sai, công cụ Postgres in nhầm một phần mật khẩu vào log
# (repo công khai, ai cũng đọc được log). Dùng: bash scripts/backup/check-url.sh "$DB_URL"
set -uo pipefail
url="${1:-}"
fail() { echo "::error::$1"; exit 1; }

[ -n "$url" ] || fail "Thiếu Secret SUPABASE_DB_URL."
case "$url" in
  postgresql://*|postgres://*) ;;
  *) fail "SUPABASE_DB_URL phải bắt đầu bằng postgresql:// (copy từ Supabase → Connect → Direct → Session pooler)." ;;
esac
rest="${url#*://}"
# Phần "tên:mật khẩu" là mọi thứ trước dấu @ CUỐI CÙNG; phần sau là máy chủ
userinfo="${rest%@*}"
hostpart="${rest##*@}"
[ "$userinfo" != "$rest" ] || fail "SUPABASE_DB_URL thiếu phần tên:mật khẩu@máy chủ."
case "$userinfo" in
  *@*) fail "Mật khẩu database có ký tự @. Hãy đặt lại mật khẩu database chỉ gồm chữ và số (Supabase → Project Settings → Database → Reset database password) rồi cập nhật Secret SUPABASE_DB_URL. Không in chuỗi kết nối ra đây." ;;
esac
pw="${userinfo#*:}"
case "$pw" in
  *[/#?%:\ ]*) fail "Mật khẩu database có ký tự đặc biệt (/ # ? % : hoặc dấu cách) làm hỏng chuỗi kết nối. Hãy đặt lại mật khẩu chỉ gồm chữ và số rồi cập nhật Secret SUPABASE_DB_URL." ;;
esac
case "$pw" in
  *'[YOUR-PASSWORD]'*|'') fail "Chưa thay [YOUR-PASSWORD] bằng mật khẩu database trong SUPABASE_DB_URL." ;;
esac
case "$hostpart" in
  *pooler.supabase.com:5432/*) ;;
  *pooler.supabase.com:6543/*) fail "SUPABASE_DB_URL đang là Transaction pooler (cổng 6543). Hãy dùng Session pooler (cổng 5432)." ;;
  *) fail "SUPABASE_DB_URL không phải chuỗi Session pooler (phải có pooler.supabase.com:5432). Máy GitHub không kết nối được kiểu Direct connection." ;;
esac
echo "Chuỗi kết nối đúng dạng Session pooler."
