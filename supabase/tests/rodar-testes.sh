#!/usr/bin/env bash
# Roda os testes do banco num PostgreSQL VAZIO (o GitHub Actions usa um descartável).
# Uso: PGHOST=... PGUSER=postgres PGDATABASE=postgres bash supabase/tests/rodar-testes.sh
# Ordem: Supabase falso → todas as migrações (supabase/migrations, em ordem) → testes. Para no primeiro erro.
set -euo pipefail
cd "$(dirname "$0")/.."
roda() { echo "→ $1"; PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -f "$1" > /dev/null; }
roda tests/00-supabase-falso.sql
for m in migrations/*.sql; do
  # o backup agendado usa o agendador (pg_cron) do Supabase, que não existe no PostgreSQL comum
  case "$m" in *backup_agendado*) echo "→ $m (pulada nos testes)"; continue ;; esac
  roda "$m"
done
for t in tests/[1-9]*.sql; do
  echo "→ $t"
  psql -X -v ON_ERROR_STOP=1 -f "$t" 2>&1 | sed -e 's/^psql:[^:]*:[0-9]*: //' -e 's/^NOTICE:  //' | grep -v '^$'
done
