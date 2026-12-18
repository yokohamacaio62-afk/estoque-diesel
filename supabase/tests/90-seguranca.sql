-- =====================================================================
--  TESTES DE SEGURANÇA DO BANCO (rodam por último, depois de TODAS as migrações)
--  Se alguém criar uma tabela, view ou função nova esquecendo a proteção, o CI fica vermelho
--  e diz qual é. Conferem:
--   1. RLS ligado em todas as tabelas do schema public;
--   2. views com security_invoker (senão a view passaria por cima do RLS);
--   3. nenhuma função pública que um visitante SEM LOGIN (anon) consiga chamar;
--   4. funções "security definer" (rodam com poder total) conferem se é admin / usuário ativo;
--   5. todas as funções com search_path fixo (evita sequestro por outro schema).
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Segurança do banco (tabelas, views e funções)'

do $$
declare v text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into v
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;
  if v is not null then raise exception 'FALHOU: tabela sem RLS: % (falta "alter table ... enable row level security" e as regras)', v; end if;
  raise notice 'ok  RLS ligado em todas as tabelas (% tabelas)',
    (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p'));

  select string_agg(c.relname, ', ') into v
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'v'
     and not coalesce('security_invoker=true' = any (c.reloptions) or 'security_invoker=on' = any (c.reloptions), false);
  if v is not null then raise exception 'FALHOU: view sem security_invoker (passa por cima do RLS): %', v; end if;
  raise notice 'ok  views respeitam o RLS de quem consulta (security_invoker)';

  select string_agg(p.proname, ', ') into v
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v is not null then raise exception 'FALHOU: visitante sem login consegue chamar: % (falta "revoke all ... from public, anon")', v; end if;
  raise notice 'ok  nenhuma função do sistema pode ser chamada sem login';

  select string_agg(p.proname, ', ') into v
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and p.prosrc !~ 'is_admin|is_ativo';
  if v is not null then raise exception 'FALHOU: função security definer sem conferir is_admin()/is_ativo(): %', v; end if;
  raise notice 'ok  funções com poder total conferem se é admin ou usuário ativo';

  select string_agg(n.nspname || '.' || p.proname, ', ') into v
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prokind = 'f'
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  if v is not null then raise exception 'FALHOU: função sem search_path fixo: % (falta "set search_path = ''''")', v; end if;
  raise notice 'ok  todas as funções com search_path fixo';
end $$;
\echo 'SEGURANÇA OK'
