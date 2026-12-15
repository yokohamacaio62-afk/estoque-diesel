-- =====================================================================
--  TESTES DOS BOLETOS DO PEDIDO (v21): lançar, pagar um por um, extrato do banco e travas.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Boletos do pedido de compra'

select teste.como('11111111-1111-1111-1111-111111111111');
insert into public.fornecedores (nome) values ('Fornecedor V21');
insert into public.produtos (codigo, descricao, preco_venda, custo) values ('V21-A', 'Peça boleto', 100, 40);
with x as (insert into public.pedidos_compra (fornecedor_id, status) select id, 'aberto' from public.fornecedores where nome = 'Fornecedor V21' returning id)
  insert into teste.ids select 'p21', id from x;
insert into public.pedido_itens (pedido_id, produto_id, quantidade, custo_unitario)
  select (select id from teste.ids where nome = 'p21'), id, 10, 40 from public.produtos where codigo = 'V21-A';
with x as (insert into public.contas_bancarias (nome, tipo, saldo_inicial, saldo_inicial_em) values ('Banco V21', 'banco', 1000, current_date - 30) returning id)
  insert into teste.ids select 'b21', id from x;

select teste.erro(format($q$select public.salvar_parcelas(%s, '46190', '[{"vencimento":"2027-01-04","valor":200}]')$q$, (select id from teste.ids where nome = 'p21')),
  'rascunho', 'pedido em rascunho não recebe boletos');
update public.pedidos_compra set status = 'enviado' where id = (select id from teste.ids where nome = 'p21');
select teste.erro(format($q$select public.salvar_parcelas(%s, '46190', '[{"vencimento":"2027-01-04","valor":0}]')$q$, (select id from teste.ids where nome = 'p21')),
  'valor', 'boleto sem valor é recusado');
select teste.erro(format($q$select public.salvar_parcelas(%s, '46190', '[{"valor":10}]')$q$, (select id from teste.ids where nome = 'p21')),
  'vencimento', 'boleto sem vencimento é recusado');

-- lança fora de ordem: numera pela data
select public.salvar_parcelas((select id from teste.ids where nome = 'p21'), ' 46190 ',
  '[{"vencimento":"2027-02-04","valor":200},{"vencimento":"2027-01-04","valor":200.004}]');
select teste.ok((select string_agg(numero || '=' || vencimento || ':' || valor, ' ' order by numero) from public.pedido_parcelas
  where pedido_id = (select id from teste.ids where nome = 'p21')) = '1=2027-01-04:200.00 2=2027-02-04:200.00', 'boletos numerados pela data de vencimento');
select teste.ok((select numero_nota from public.pedidos_compra where id = (select id from teste.ids where nome = 'p21')) = '46190', 'guarda o nº da nota');

insert into teste.ids select 'parc1', min(id) from public.pedido_parcelas where pedido_id = (select id from teste.ids where nome = 'p21');
-- funcionário não vê nem mexe
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select count(*) from public.pedido_parcelas) = 0, 'funcionário não vê boletos');
select teste.erro(format($q$select public.pagar_parcela(%s, %s, 200)$q$, (select id from teste.ids where nome = 'parc1'), 1), 'Só administradores', 'funcionário não paga boleto');
select teste.como('11111111-1111-1111-1111-111111111111');

select teste.erro(format('select public.pagar_pedido(%s, %s, 400)', (select id from teste.ids where nome = 'p21'), (select id from teste.ids where nome = 'b21')),
  'tem boletos', 'pedido com boletos não é pago inteiro');

-- paga o 1º boleto
select public.pagar_parcela((select id from public.pedido_parcelas where pedido_id = (select id from teste.ids where nome = 'p21') and numero = 1),
  (select id from teste.ids where nome = 'b21'), 200, current_date);
select teste.ok((select pago_em from public.pedidos_compra where id = (select id from teste.ids where nome = 'p21')) is null, 'com boleto em aberto, o pedido continua a pagar');
select teste.ok((select valor from public.extrato_bancario where origem = 'boleto' and conta_bancaria_id = (select id from teste.ids where nome = 'b21')) = -200,
  'boleto pago sai do banco no extrato');
select teste.ok((select descricao from public.extrato_bancario where origem = 'boleto' and conta_bancaria_id = (select id from teste.ids where nome = 'b21')) = 'Boleto 46190/1 · Fornecedor V21',
  'extrato mostra nota/parcela e fornecedor');
select teste.erro(format($q$select public.salvar_parcelas(%s, '46190', '[]')$q$, (select id from teste.ids where nome = 'p21')),
  'boleto pago', 'não muda os boletos depois de pagar um');
select teste.erro(format('select public.pagar_parcela(%s, %s, 200)', (select id from public.pedido_parcelas where pedido_id = (select id from teste.ids where nome = 'p21') and numero = 1),
  (select id from teste.ids where nome = 'b21')), 'já foi pago', 'boleto pago não é pago de novo');

-- paga o último: pedido fica pago, sem duplicar no extrato
select public.pagar_parcela((select id from public.pedido_parcelas where pedido_id = (select id from teste.ids where nome = 'p21') and numero = 2),
  (select id from teste.ids where nome = 'b21'), 210.5, current_date);
select teste.ok((select pago_em = current_date and valor_pago = 410.5 and pago_conta_bancaria_id is null from public.pedidos_compra where id = (select id from teste.ids where nome = 'p21')),
  'último boleto pago: pedido pago com a soma');
select teste.ok((select sum(valor) from public.extrato_bancario where conta_bancaria_id = (select id from teste.ids where nome = 'b21')) = -410.5,
  'extrato do banco tem só os boletos (o pedido não entra em dobro)');
select teste.erro(format('select public.desfazer_pagamento_pedido(%s)', (select id from teste.ids where nome = 'p21')), 'boletos', 'pagamento por boleto é desfeito pelo boleto');
select teste.ok((select count(*) from public.auditoria where tabela = 'pedido_parcelas' and campo = 'pago_em') = 2, 'pagamento de boleto vai para Alterações');

-- desfaz o 2º: pedido volta a pagar
select public.desfazer_pagamento_parcela((select id from public.pedido_parcelas where pedido_id = (select id from teste.ids where nome = 'p21') and numero = 2));
select teste.ok((select pago_em is null and valor_pago is null from public.pedidos_compra where id = (select id from teste.ids where nome = 'p21')), 'desfazer boleto: pedido volta a pagar');
select teste.erro(format('select public.desfazer_pagamento_parcela(%s)', (select id from public.pedido_parcelas where pedido_id = (select id from teste.ids where nome = 'p21') and numero = 2)),
  'não está pago', 'não desfaz boleto que não está pago');

-- pedido sem boletos continua pagando inteiro
with x as (insert into public.pedidos_compra (fornecedor_id, status) select id, 'enviado' from public.fornecedores where nome = 'Fornecedor V21' returning id)
  insert into teste.ids select 'p21b', id from x;
select public.pagar_pedido((select id from teste.ids where nome = 'p21b'), (select id from teste.ids where nome = 'b21'), 99);
select teste.ok((select valor_pago from public.pedidos_compra where id = (select id from teste.ids where nome = 'p21b')) = 99, 'pedido sem boletos continua com "Pagar pedido"');
select teste.erro(format($q$select public.salvar_parcelas(%s, '1', '[{"vencimento":"2027-01-04","valor":99}]')$q$, (select id from teste.ids where nome = 'p21b')),
  'pago inteiro', 'pedido já pago inteiro não recebe boletos');
\echo 'BOLETOS OK'
