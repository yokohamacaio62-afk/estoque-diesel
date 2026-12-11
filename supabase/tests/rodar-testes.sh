#!/usr/bin/env bash
# Roda os testes do banco num PostgreSQL VAZIO (o GitHub Actions usa um descartável).
# Uso: PGHOST=... PGUSER=postgres PGDATABASE=postgres bash supabase/tests/rodar-testes.sh
# Ordem: Supabase falso → todas as versões do banco → testes. Para no primeiro erro.
set -euo pipefail
cd "$(dirname "$0")/.."
roda() { echo "→ $1"; PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -f "$1" > /dev/null; }
roda tests/00-supabase-falso.sql
roda schema.sql
roda v2-vendas-clientes-fornecedores.sql
# v2-backup-agendado.sql fica de fora: usa o agendador (pg_cron) do Supabase
roda v3-consulta-placa.sql
roda v4-cotacoes.sql
roda v5-financeiro.sql
roda v6-endereco-chassi.sql
roda v7-ncm-medidas.sql
roda v8-cliente-prazo-receber.sql
roda v11-bancos.sql
roda v12-saldo-bancos.sql
roda v14-modo-offline.sql
echo "→ tests/10-regras-de-negocio.sql"
psql -X -v ON_ERROR_STOP=1 -f tests/10-regras-de-negocio.sql 2>&1 | sed -e 's/^psql:[^:]*:[0-9]*: //' -e 's/^NOTICE:  //' | grep -v '^$'
