#!/usr/bin/env bash
# Đối chiếu số dòng từng bảng sau khi khôi phục với counts.txt ghi lúc sao lưu.
# Dùng: bash scripts/backup/verify.sh "<chuỗi kết nối database đã khôi phục>" <thư mục sao lưu>
# Thoát với mã 1 nếu có bảng thiếu hoặc lệch số dòng. In bảng kết quả dạng Markdown (dùng cho biên bản).
set -euo pipefail
DB_URL="$1"
DIR="$2"
BIN=/usr/lib/postgresql/17/bin
"$BIN/psql" "$DB_URL" -X -v ON_ERROR_STOP=1 -At -F ' ' -f scripts/backup/counts.sql > "$DIR/counts.restored.txt"

bad=0
echo "| Bảng | Lúc sao lưu | Sau khôi phục | Kết quả |"
echo "|---|---:|---:|---|"
while read -r table want; do
  got=$(awk -v t="$table" '$1 == t { print $2 }' "$DIR/counts.restored.txt")
  if [ -z "$got" ]; then
    echo "| $table | $want | (không có bảng) | ✗ |"; bad=$((bad + 1))
  elif [ "$got" != "$want" ]; then
    echo "| $table | $want | $got | ✗ |"; bad=$((bad + 1))
  else
    echo "| $table | $want | $got | ✓ |"
  fi
done < "$DIR/counts.txt"
echo
total=$(wc -l < "$DIR/counts.txt")
if [ "$bad" -gt 0 ]; then
  echo "KHÔNG ĐẠT: $bad / $total bảng thiếu hoặc lệch số dòng."
  exit 1
fi
echo "ĐẠT: $total / $total bảng khớp số dòng."
