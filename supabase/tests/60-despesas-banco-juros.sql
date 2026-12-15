-- =====================================================================
--  TESTES (v22): despesa paga pelo banco, com juros; boleto com juros no extrato.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Despesas pagas pelo banco e juros'

select teste.como('11111111-1111-1111-1111-111111111111');
with x as (insert into public.contas_bancarias (nome, tipo, saldo_inicial, saldo_inicial_em) values ('Banco V22', 'banco', 5000, current_date - 30) returning id)
  insert into teste.ids select 'b22', id from x;
with x as (insert into public.despesas (descricao, categoria, valor, data) values ('Luz V22', 'Contas', 630.36, current_date - 3) returning id)
  insert into teste.ids select 'd22', id from x;

select teste.erro(format('select public.pagar_despesa(%s, %s, current_date, -1)', (select id from teste.ids where nome = 'd22'), (select id from teste.ids where nome = 'b22')),
  'negativo', 'juros negativo é recusado');
select public.pagar_despesa((select id from teste.ids where nome = 'd22'), (select id from teste.ids where nome = 'b22'), current_date, 12.6);
select teste.ok((select pago and pago_em = current_date and juros = 12.6 from public.despesas where id = (select id from teste.ids where nome = 'd22')), 'despesa paga com data e juros');
select teste.ok((select valor = -642.96 and descricao = 'Despesa · Luz V22 (juros R$ 12,60)' from public.extrato_bancario where origem = 'despesa' and origem_id = (select id from teste.ids where nome = 'd22')),
  'valor + juros sai do banco, com o juros na descrição');

-- corrigir a data do pagamento (paga de novo por cima)
select public.pagar_despesa((select id from teste.ids where nome = 'd22'), (select id from teste.ids where nome = 'b22'), current_date - 1, 0);
select teste.ok((select pago_em = current_date - 1 and juros = 0 from public.despesas where id = (select id from teste.ids where nome = 'd22')), 'dá para mudar a data do pagamento');
select teste.ok((select count(*) from public.auditoria where tabela = 'despesas' and campo = 'pago_em') >= 2, 'pagamento de despesa vai para Alterações');

-- em dinheiro: não entra no banco
with x as (insert into public.despesas (descricao, categoria, valor, data) values ('Lanche V22', 'Outros', 40, current_date) returning id)
  insert into teste.ids select 'd22b', id from x;
select public.pagar_despesa((select id from teste.ids where nome = 'd22b'), null);
select teste.ok((select count(*) from public.extrato_bancario where origem = 'despesa' and origem_id = (select id from teste.ids where nome = 'd22b')) = 0, 'paga em dinheiro não mexe em banco');

-- desfazer
select public.desfazer_pagamento_despesa((select id from teste.ids where nome = 'd22'));
select teste.ok((select not pago and pago_em is null and pago_conta_bancaria_id is null from public.despesas where id = (select id from teste.ids where nome = 'd22')), 'desfazer: volta a pagar');
select teste.erro(format('select public.desfazer_pagamento_despesa(%s)', (select id from teste.ids where nome = 'd22')), 'não está paga', 'não desfaz despesa que não está paga');

-- funcionário não paga
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.erro(format('select public.pagar_despesa(%s, null)', (select id from teste.ids where nome = 'd22')), 'Só administradores', 'funcionário não paga despesa');
select teste.como('11111111-1111-1111-1111-111111111111');

-- boleto pago com juros aparece no extrato
with x as (insert into public.pedidos_compra (fornecedor_id, status) select min(id), 'recebido' from public.fornecedores returning id)
  insert into teste.ids select 'p22', id from x;
select public.salvar_parcelas((select id from teste.ids where nome = 'p22'), '777', format('[{"vencimento":"%s","valor":100}]', current_date - 5)::jsonb);
select public.pagar_parcela((select id from public.pedido_parcelas where pedido_id = (select id from teste.ids where nome = 'p22')), (select id from teste.ids where nome = 'b22'), 103.5);
select teste.ok((select descricao like 'Boleto 777/1 · % (juros R$ 3,50)' and valor = -103.5 from public.extrato_bancario where origem = 'boleto' and conta_bancaria_id = (select id from teste.ids where nome = 'b22')),
  'boleto vencido pago com juros mostra o juros no extrato');
\echo 'DESPESAS E JUROS OK'
\echo '== Fornecedor com endereço (v23)'
select teste.como('11111111-1111-1111-1111-111111111111');
insert into public.fornecedores (nome, razao_social, cnpj, cep, logradouro, numero, bairro, cidade, uf)
  values ('Forn V23', 'FORN V23 LTDA', '11.222.333/0001-81', '01001000', 'Praça da Sé', '100', 'Sé', 'São Paulo', 'SP');
select teste.ok((select razao_social = 'FORN V23 LTDA' and uf = 'SP' from public.fornecedores where nome = 'Forn V23'), 'fornecedor guarda razão social e endereço');
\echo 'FORNECEDOR OK'
