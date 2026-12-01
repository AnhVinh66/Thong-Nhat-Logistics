#!/usr/bin/env bash
# Khôi phục bản sao lưu (thư mục đã giải nén, gồm public.dump, auth.dump) vào một database.
#   - Diễn tập (database Postgres trống):  bash scripts/backup/restore.sh "<chuỗi kết nối>" <thư mục> --stubs
#   - Khôi phục thật vào dự án Supabase MỚI: xem docs/runbook.md mục 11 (KHÔNG chạy --stubs trên Supabase).
# Thứ tự: cấu trúc bảng (auth rồi public) -> dữ liệu -> khoá ngoại, chỉ mục, trigger. Nhờ vậy trigger không chạy khi nạp dữ liệu
# và khoá ngoại tới auth.users không lỗi.
# Lỗi lẻ (vd. đối tượng đã có sẵn) được ghi lại nhưng không dừng; kết quả thật được đối chiếu bằng verify.sh (số dòng).
set -uo pipefail
DB_URL="$1"
DIR="$2"
STUBS="${3:-}"
BIN=/usr/lib/postgresql/17/bin
LOG="$DIR/restore.log"
: > "$LOG"

if [ "$STUBS" = "--stubs" ]; then
  "$BIN/psql" "$DB_URL" -X -q -v ON_ERROR_STOP=1 -f scripts/backup/restore-stubs.sql || { echo "Không tạo được phần nền Supabase"; exit 1; }
fi

run() { # run <file> <section>
  echo "== pg_restore $1 --section=$2" | tee -a "$LOG"
  "$BIN/pg_restore" --dbname="$DB_URL" --no-owner --no-privileges --section="$2" "$DIR/$1" >> "$LOG" 2>&1 || echo "(có lỗi, xem restore.log)" | tee -a "$LOG"
}
run auth.dump pre-data
run public.dump pre-data
run auth.dump data
run public.dump data
run auth.dump post-data
run public.dump post-data

errors=$(grep -c "pg_restore: error" "$LOG" || true)
echo "Số lỗi pg_restore: $errors (chi tiết: $LOG)"
grep "pg_restore: error" "$LOG" | head -40 || true
