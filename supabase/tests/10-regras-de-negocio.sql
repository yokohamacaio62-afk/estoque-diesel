-- =====================================================================
--  TESTES DAS REGRAS DE NEGÓCIO (rodados pelo GitHub Actions a cada push)
--  Cada teste.ok / teste.erro que falhar para tudo com "FALHOU: ...".
--  Usuários: ADMIN = 1111…, FUNCIONÁRIO = 2222…
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;

-- ---------- ferramentas de teste
create schema if not exists teste;
create or replace function teste.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok  %', msg;
end $$;
-- roda o SQL e exige que dê erro (com o trecho na mensagem, se informado)
create or replace function teste.erro(cmd text, trecho text, msg text) returns void language plpgsql as $$
begin
  begin
    execute cmd;
  exception when others then
    if trecho = '' or sqlerrm ilike '%' || trecho || '%' then
      raise notice 'ok  % (recusado: %)', msg, sqlerrm; return;
    end if;
    raise exception 'FALHOU: % — deu outro erro: %', msg, sqlerrm;
  end;
  raise exception 'FALHOU: % — deveria ser recusado, mas passou', msg;
end $$;
create or replace function teste.como(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
grant usage on schema teste to authenticated;
grant execute on all functions in schema teste to authenticated;
create table teste.ids (nome text primary key, id bigint);
grant all on teste.ids to authenticated;

-- ---------- usuários
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111', 'admin@teste', '{"nome":"Admin"}'),
 ('22222222-2222-2222-2222-222222222222', 'func@teste',  '{"nome":"Func"}');
update public.perfis set papel = 'admin', ativo = true where id = '11111111-1111-1111-1111-111111111111';
update public.perfis set papel = 'funcionario', ativo = true where id = '22222222-2222-2222-2222-222222222222';

-- =====================================================================
\echo '== Estoque e vendas'
select teste.como('11111111-1111-1111-1111-111111111111');
with x as (insert into public.produtos (codigo, descricao, custo, preco_venda) values ('P1', 'Filtro de óleo', 20, 50) returning id) insert into teste.ids select 'p1', id from x;
insert into public.movimentacoes (produto_id, tipo, quantidade) select id, 'entrada', 100 from teste.ids where nome = 'p1';
select teste.ok((select estoque from public.produtos where codigo = 'P1') = 100, 'entrada de 100 soma no estoque');

select teste.como('22222222-2222-2222-2222-222222222222');
insert into teste.ids select 'v1', public.registrar_venda(jsonb_build_array(jsonb_build_object('produto_id', (select id from teste.ids where nome = 'p1'), 'quantidade', 2, 'preco_unitario', 50)), 'dinheiro');
select teste.ok((select estoque from public.produtos where codigo = 'P1') = 98, 'venda de 2 baixa o estoque (100 → 98)');
select teste.ok((select total from public.vendas where id = (select id from teste.ids where nome = 'v1')) = 100, 'total da venda = 2 × 50');
select teste.erro(format($q$select public.registrar_venda('[{"produto_id":%s,"quantidade":999,"preco_unitario":50}]')$q$, (select id from teste.ids where nome = 'p1')),
  'insuficiente', 'venda maior que o estoque é recusada');
select teste.erro(format($q$select public.registrar_venda('[{"produto_id":%s,"quantidade":1,"preco_unitario":50}]', 'dinheiro', 80)$q$, (select id from teste.ids where nome = 'p1')),
  'Desconto', 'desconto maior que o subtotal é recusado');
select teste.erro('update public.produtos set estoque = 5000', '', 'funcionário não altera o estoque direto');

\echo '== Cancelamento'
select teste.como('11111111-1111-1111-1111-111111111111');
select public.cancelar_venda((select id from teste.ids where nome = 'v1'), 'teste');
select teste.ok((select estoque from public.produtos where codigo = 'P1') = 100, 'cancelar a venda devolve o estoque');
select teste.ok((select status from public.vendas where id = (select id from teste.ids where nome = 'v1')) = 'cancelada', 'venda fica cancelada');

-- =====================================================================
\echo '== Venda a prazo e contas a receber'
select teste.como('22222222-2222-2222-2222-222222222222');
with x as (insert into public.clientes (nome) values ('Transportadora Silva') returning id) insert into teste.ids select 'c1', id from x;
select teste.erro(format('update public.clientes set prazo_liberado = true where id = %s', (select id from teste.ids where nome = 'c1')), '',
  'funcionário não libera venda a prazo');
select teste.erro(format($q$select public.registrar_venda('[{"produto_id":%s,"quantidade":1,"preco_unitario":50}]', 'prazo', 0, %s, null, null, current_date + 30)$q$,
  (select id from teste.ids where nome = 'p1'), (select id from teste.ids where nome = 'c1')), '', 'cliente sem liberação não compra a prazo');

select teste.como('11111111-1111-1111-1111-111111111111');
update public.clientes set prazo_liberado = true, prazo_dias = 30, limite_credito = 200 where id = (select id from teste.ids where nome = 'c1');
select teste.como('22222222-2222-2222-2222-222222222222');
insert into teste.ids select 'v2', public.registrar_venda(jsonb_build_array(jsonb_build_object('produto_id', (select id from teste.ids where nome = 'p1'), 'quantidade', 3, 'preco_unitario', 50)),
  'prazo', 0, (select id from teste.ids where nome = 'c1'), null, null, current_date + 30);
select teste.ok((select valor from public.contas_receber where venda_id = (select id from teste.ids where nome = 'v2')) = 150, 'venda a prazo cria conta a receber de 150');
select teste.erro(format($q$select public.registrar_venda('[{"produto_id":%s,"quantidade":2,"preco_unitario":50}]', 'prazo', 0, %s, null, null, current_date + 30)$q$,
  (select id from teste.ids where nome = 'p1'), (select id from teste.ids where nome = 'c1')), '', 'venda que passa do limite de crédito (150 + 100 > 200) é recusada');

select teste.como('11111111-1111-1111-1111-111111111111');
insert into teste.ids select 'cr', id from public.contas_receber where venda_id = (select id from teste.ids where nome = 'v2');
select public.registrar_recebimento((select id from teste.ids where nome = 'cr'), 50, 'dinheiro');
select teste.ok((select valor_pago = 50 and status = 'aberta' from public.contas_receber where id = (select id from teste.ids where nome = 'cr')), 'recebimento parcial: pago 50, continua aberta');
select public.registrar_recebimento((select id from teste.ids where nome = 'cr'), 100, 'dinheiro');
select teste.ok((select status from public.contas_receber where id = (select id from teste.ids where nome = 'cr')) = 'paga', 'recebeu o resto: conta paga');
select teste.erro(format('select public.registrar_recebimento(%s, 10, %L)', (select id from teste.ids where nome = 'cr'), 'dinheiro'), '', 'não recebe a mais numa conta já paga');
select public.estornar_recebimento((select max(id) from public.recebimentos where conta_id = (select id from teste.ids where nome = 'cr')));
select teste.ok((select valor_pago = 50 and status = 'aberta' from public.contas_receber where id = (select id from teste.ids where nome = 'cr')), 'desfazer o último recebimento volta a conta para aberta');

-- =====================================================================
\echo '== Bancos e Pix'
with x as (insert into public.contas_bancarias (nome, tipo, padrao, saldo_inicial, saldo_inicial_em) values ('Bradesco', 'banco', true, 1000, current_date - 1) returning id) insert into teste.ids select 'b1', id from x;
select teste.erro($q$insert into public.contas_bancarias (nome, tipo, padrao) values ('Nubank', 'banco', true)$q$, '', 'só um banco pode ser o padrão');
select teste.como('22222222-2222-2222-2222-222222222222');
insert into teste.ids select 'v3', public.registrar_venda(jsonb_build_array(jsonb_build_object('produto_id', (select id from teste.ids where nome = 'p1'), 'quantidade', 1, 'preco_unitario', 50)),
  'pix', 0, null, null, null, null, (select id from teste.ids where nome = 'b1'));
select teste.ok((select conta_bancaria_id from public.vendas where id = (select id from teste.ids where nome = 'v3')) = (select id from teste.ids where nome = 'b1'), 'Pix guarda o banco que recebeu');
insert into teste.ids select 'v4', public.registrar_venda(jsonb_build_array(jsonb_build_object('produto_id', (select id from teste.ids where nome = 'p1'), 'quantidade', 1, 'preco_unitario', 50)),
  'dinheiro', 0, null, null, null, null, (select id from teste.ids where nome = 'b1'));
select teste.ok((select conta_bancaria_id from public.vendas where id = (select id from teste.ids where nome = 'v4')) is null, 'venda em dinheiro ignora o banco');

-- =====================================================================
\echo '== Pedido de compra pago pelo banco'
select teste.como('11111111-1111-1111-1111-111111111111');
with x as (insert into public.fornecedores (nome) values ('Distribuidora X') returning id) insert into teste.ids select 'f1', id from x;
with x as (insert into public.pedidos_compra (fornecedor_id, status) values ((select id from teste.ids where nome = 'f1'), 'enviado') returning id) insert into teste.ids select 'ped', id from x;
insert into public.pedido_itens (pedido_id, produto_id, quantidade, custo_unitario) values ((select id from teste.ids where nome = 'ped'), (select id from teste.ids where nome = 'p1'), 10, 30);
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.erro(format('select public.pagar_pedido(%s, %s, 300)', (select id from teste.ids where nome = 'ped'), (select id from teste.ids where nome = 'b1')), '', 'funcionário não paga pedido');
select teste.erro($q$insert into public.lancamentos_bancarios (conta_bancaria_id, tipo, valor, descricao) values (1, 'saida', 10, 'x')$q$, '', 'funcionário não faz lançamento no banco');
select teste.como('11111111-1111-1111-1111-111111111111');
select public.pagar_pedido((select id from teste.ids where nome = 'ped'), (select id from teste.ids where nome = 'b1'), 300);
select teste.erro(format('select public.pagar_pedido(%s, %s, 300)', (select id from teste.ids where nome = 'ped'), (select id from teste.ids where nome = 'b1')), '', 'pedido já pago não é pago de novo');
insert into public.lancamentos_bancarios (conta_bancaria_id, tipo, valor, descricao) values ((select id from teste.ids where nome = 'b1'), 'saida', 15, 'Tarifa');
select teste.ok((select 1000 + sum(valor) from public.extrato_bancario where conta_bancaria_id = (select id from teste.ids where nome = 'b1')) = 735,
  'saldo = 1000 inicial + 50 Pix − 300 pedido − 15 tarifa = 735');
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select count(*) from public.extrato_bancario where origem in ('pedido', 'lancamento')) = 0,
  'funcionário não vê no extrato os pagamentos de fornecedor nem os lançamentos do banco');
select teste.como('11111111-1111-1111-1111-111111111111');
select public.desfazer_pagamento_pedido((select id from teste.ids where nome = 'ped'));
select teste.ok((select pago_em is null from public.pedidos_compra where id = (select id from teste.ids where nome = 'ped')), 'desfazer pagamento deixa o pedido "a pagar"');
select teste.ok((select 1000 + sum(valor) from public.extrato_bancario where conta_bancaria_id = (select id from teste.ids where nome = 'b1')) = 1035, 'e o dinheiro volta para o saldo (1035)');

-- =====================================================================
\echo '== Modo offline'
select teste.como('22222222-2222-2222-2222-222222222222');
insert into teste.ids select 'off1', public.registrar_venda(jsonb_build_array(jsonb_build_object('produto_id', (select id from teste.ids where nome = 'p1'), 'quantidade', 1, 'preco_unitario', 50)),
  'dinheiro', 0, null, null, null, null, null, 'aaaaaaaa-0000-0000-0000-000000000001', now() - interval '2 days');
select teste.ok(public.registrar_venda(jsonb_build_array(jsonb_build_object('produto_id', (select id from teste.ids where nome = 'p1'), 'quantidade', 1, 'preco_unitario', 50)),
  'dinheiro', 0, null, null, null, null, null, 'aaaaaaaa-0000-0000-0000-000000000001', now() - interval '2 days') = (select id from teste.ids where nome = 'off1'),
  'reenviar a mesma venda offline devolve o mesmo número (não duplica)');
select teste.ok((select count(*) from public.vendas where id_offline = 'aaaaaaaa-0000-0000-0000-000000000001') = 1, 'só existe uma venda com esse código');
select teste.ok((select criado_em::date = current_date - 2 and observacao like '%sem internet%' from public.vendas where id = (select id from teste.ids where nome = 'off1')),
  'venda offline fica no dia em que foi feita, com observação');
select teste.erro($q$insert into public.vendas (subtotal, total, criado_em) values (1, 1, now() - interval '30 days')$q$, 'permission', 'ninguém grava a data da venda direto');

-- =====================================================================
\echo '== Permissões do financeiro'
select teste.ok((select count(*) from public.despesas) = 0, 'funcionário não vê despesas');
select teste.erro($q$insert into public.despesas (descricao, categoria, valor, data) values ('x', 'Outros', 10, current_date)$q$, '', 'funcionário não lança despesa');
reset role;

\echo ''
\echo 'TODOS OS TESTES DO BANCO PASSARAM'
