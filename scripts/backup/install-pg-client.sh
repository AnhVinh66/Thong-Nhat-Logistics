#!/usr/bin/env bash
# Cài pg_dump / pg_restore / psql bản 17 (đọc được database Supabase Postgres 15 và 17) trên máy Ubuntu của GitHub Actions.
# Nguồn: kho apt chính thức của PostgreSQL (apt.postgresql.org).
set -euo pipefail
sudo install -d /usr/share/postgresql-common/pgdg
sudo curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
  | sudo tee /etc/apt/sources.list.d/pgdg.list > /dev/null
sudo apt-get update -qq
sudo apt-get install -y -qq postgresql-client-17
/usr/lib/postgresql/17/bin/pg_dump --version
