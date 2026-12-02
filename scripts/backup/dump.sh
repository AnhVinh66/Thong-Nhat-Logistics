#!/usr/bin/env bash
# Xuất database Supabase ra thư mục <out>:
#   public.dump  — toàn bộ bảng dữ liệu của hệ thống (cấu trúc + dữ liệu, kèm RLS, trigger, hàm)
#   auth.dump    — tài khoản đăng nhập (auth.users, auth.identities: cấu trúc + dữ liệu)
#   counts.txt   — số dòng từng bảng lúc sao lưu, để diễn tập khôi phục đối chiếu
#   info.txt     — thời điểm, phiên bản Postgres
# Dùng: bash scripts/backup/dump.sh "<chuỗi kết nối>" <out>
# Không in chuỗi kết nối ra màn hình.
set -euo pipefail
DB_URL="$1"
OUT="$2"
BIN=/usr/lib/postgresql/17/bin
bash "$(dirname "$0")/check-url.sh" "$DB_URL" || exit 1
mkdir -p "$OUT"

"$BIN/pg_dump" "$DB_URL" --schema=public --no-owner --no-privileges --format=custom --file="$OUT/public.dump"
"$BIN/pg_dump" "$DB_URL" --table=auth.users --table=auth.identities --no-owner --no-privileges --format=custom --file="$OUT/auth.dump"

"$BIN/psql" "$DB_URL" -X -v ON_ERROR_STOP=1 -At -F ' ' -f scripts/backup/counts.sql > "$OUT/counts.txt"
{
  echo "sao_luu_luc $(TZ=Asia/Ho_Chi_Minh date '+%Y-%m-%d %H:%M:%S') (giờ Việt Nam)"
  echo "postgres $("$BIN/psql" "$DB_URL" -X -At -c 'show server_version')"
  echo "pg_dump $("$BIN/pg_dump" --version)"
} > "$OUT/info.txt"

echo "Đã xuất:"
ls -l "$OUT"
echo "Số dòng từng bảng:"
cat "$OUT/counts.txt"
