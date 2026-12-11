-- =====================================================================
--  TESTES DO HISTÓRICO DE ALTERAÇÕES (v16). Roda depois do 10-regras-de-negocio.sql
--  (usa os mesmos usuários, a peça P1, o cliente e o banco criados lá).
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Histórico de alterações'

select teste.como('11111111-1111-1111-1111-111111111111');
update public.produtos set preco_venda = 55, custo = 22, localizacao = 'A1' where codigo = 'P1';
select teste.ok((select count(*) from public.auditoria where tabela = 'produtos' and campo = 'preco_venda'
  and valor_antigo::numeric = 50 and valor_novo::numeric = 55 and usuario_id = '11111111-1111-1111-1111-111111111111') = 1,
  'mudar o preço de venda grava antes (50), depois (55) e quem mudou');
select teste.ok((select count(*) from public.auditoria where tabela = 'produtos' and campo = 'custo') = 1, 'mudar o custo também grava');
select teste.ok((select count(*) from public.auditoria where campo = 'localizacao') = 0, 'campo que não interessa (localização) não gera histórico');
select teste.ok((select descricao from public.auditoria where campo = 'preco_venda' limit 1) = 'P1 · Filtro de óleo', 'guarda o nome da peça como estava');

update public.clientes set limite_credito = 500 where nome = 'Transportadora Silva';
select teste.ok((select count(*) from public.auditoria where tabela = 'clientes' and campo = 'limite_credito'
  and valor_antigo::numeric = 200 and valor_novo::numeric = 500) = 1, 'mudar o limite de crédito do cliente grava 200 → 500');

update public.perfis set papel = 'admin' where id = '22222222-2222-2222-2222-222222222222';
select teste.ok((select count(*) from public.auditoria where tabela = 'perfis' and campo = 'papel' and valor_novo = 'admin') = 1,
  'promover alguém a administrador fica registrado');
update public.perfis set papel = 'funcionario' where id = '22222222-2222-2222-2222-222222222222';

with x as (insert into public.contas_bancarias (nome, tipo) values ('Banco temporário', 'banco') returning id) insert into teste.ids select 'btemp', id from x;
delete from public.contas_bancarias where id = (select id from teste.ids where nome = 'btemp');
select teste.ok((select count(*) from public.auditoria where tabela = 'contas_bancarias' and campo = '(excluído)' and valor_antigo = 'Banco temporário') = 1,
  'excluir um banco fica registrado');

select teste.erro('delete from public.auditoria', '', 'nem o administrador apaga o histórico pelo sistema');
select teste.erro($q$update public.auditoria set valor_novo = 'x'$q$, '', 'nem o administrador edita o histórico');

select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select count(*) from public.auditoria) = 0, 'funcionário não vê o histórico');
select teste.erro($q$insert into public.auditoria (tabela, registro_id, campo) values ('x', '1', 'y')$q$, '', 'funcionário não grava no histórico');
reset role;

\echo 'HISTÓRICO DE ALTERAÇÕES OK'
