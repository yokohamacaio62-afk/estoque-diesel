-- =====================================================================
--  BACKUP AUTOMÁTICO TODO DIA (rode depois do v2-vendas-clientes-fornecedores.sql)
--  Liga o agendador do Supabase (pg_cron) e marca o backup para 17:00
--  de Brasília, quando a loja fecha (20:00 no horário do servidor, que usa GMT).
-- =====================================================================
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'backup-diario-estoque',
  '0 20 * * *',
  $$ select private.fazer_backup('automatico') $$
);

-- Para conferir se ficou agendado:
select jobname, schedule, active from cron.job where jobname = 'backup-diario-estoque';
