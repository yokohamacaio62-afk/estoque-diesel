-- =====================================================================
--  TESTES DOS PEDIDOS DE COMPRA (v18): marcador e imposto/NCM no recebimento. Roda depois dos anteriores.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Pedido: marcador, imposto e NCM'

select teste.como('11111111-1111-1111-1111-111111111111');
insert into public.fornecedores (nome) values ('Fornecedor V18');
insert into public.produtos (codigo, descricao, preco_venda, custo, ncm) values
  ('V18-A', 'Peça com imposto', 100, 40, null),
  ('V18-B', 'Peça sem imposto', 50, 20, '84212300');
insert into public.pedidos_compra (fornecedor_id, status) select id, 'enviado' from public.fornecedores where nome = 'Fornecedor V18';
insert into public.pedido_itens (pedido_id, produto_id, quantidade, custo_unitario)
  select (select max(id) from public.pedidos_compra), id, 10, private.custo_da_peca(id) from public.produtos where codigo in ('V18-A', 'V18-B');

-- marcador
update public.pedidos_compra set marcador = 'urgente', marcador_data = current_date + 2 where id = (select max(id) from public.pedidos_compra);
select teste.ok((select marcador from public.pedidos_compra where id = (select max(id) from public.pedidos_compra)) = 'urgente', 'admin marca o pedido como urgente com data');
select teste.erro($q$update public.pedidos_compra set marcador = 'importante' where id = (select max(id) from public.pedidos_compra)$q$,
  'pedidos_compra_marcador_valido', 'marcador fora da lista é recusado');

-- funcionário não mexe em pedido
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select count(*) from public.pedidos_compra where marcador is not null) = 0, 'funcionário não vê pedidos (nem o marcador)');
select teste.erro($q$select public.receber_pedido((select 1::bigint), '[]'::jsonb)$q$, 'Só administradores', 'funcionário não recebe pedido');

-- recebimento com imposto e NCM
select teste.como('11111111-1111-1111-1111-111111111111');
select teste.erro($q$select public.receber_pedido((select max(id) from public.pedidos_compra),
  jsonb_build_array(jsonb_build_object('item_id', (select i.id from public.pedido_itens i join public.produtos p on p.id = i.produto_id where p.codigo = 'V18-A'),
    'quantidade_recebida', 10, 'custo_unitario', 50, 'imposto_pct', 120)))$q$, 'Imposto inválido', 'imposto acima de 100% é recusado');
select teste.erro($q$select public.receber_pedido((select max(id) from public.pedidos_compra),
  jsonb_build_array(jsonb_build_object('item_id', (select i.id from public.pedido_itens i join public.produtos p on p.id = i.produto_id where p.codigo = 'V18-A'),
    'quantidade_recebida', 10, 'custo_unitario', 50, 'ncm', '8421.23')))$q$, 'NCM inválido', 'NCM com menos de 8 números é recusado');

select public.receber_pedido((select max(id) from public.pedidos_compra), jsonb_build_array(
  jsonb_build_object('item_id', (select i.id from public.pedido_itens i join public.produtos p on p.id = i.produto_id where p.codigo = 'V18-A'),
    'quantidade_recebida', 10, 'custo_unitario', 50, 'imposto_pct', 10, 'ncm', '8708.30.90'),
  jsonb_build_object('item_id', (select i.id from public.pedido_itens i join public.produtos p on p.id = i.produto_id where p.codigo = 'V18-B'),
    'quantidade_recebida', 4, 'custo_unitario', 20)), 'NF 999');

select teste.ok((select private.custo_da_peca(id) from public.produtos where codigo = 'V18-A') = 55.00, 'custo da peça = custo da NF + 10% de imposto (50 → 55)');
select teste.ok((select ncm from public.produtos where codigo = 'V18-A') = '87083090', 'NCM informado no recebimento vai para a peça (sem os pontos)');
select teste.ok((select estoque from public.produtos where codigo = 'V18-A') = 10, 'a quantidade entrou no estoque');
select teste.ok((select private.custo_da_peca(id) from public.produtos where codigo = 'V18-B') = 20.00, 'sem imposto, o custo fica o da NF');
select teste.ok((select ncm from public.produtos where codigo = 'V18-B') = '84212300', 'NCM não informado: continua o que já tinha');
select teste.ok((select imposto_pct from public.pedido_itens i join public.produtos p on p.id = i.produto_id where p.codigo = 'V18-A') = 10,
  'o pedido guarda o imposto de cada peça');
select teste.ok((select c.custo from public.custos('movimentacoes', (select array_agg(m.id) from public.movimentacoes m join public.produtos p on p.id = m.produto_id where p.codigo = 'V18-A' and m.tipo = 'entrada')) c) = 55.00,
  'a entrada no estoque registra o custo com imposto');
reset role;
\echo 'PEDIDO V18 OK'

\echo '== PDF do pedido (pasta pedidos-pdf, v19)'
select teste.ok((select not public from storage.buckets where id = 'pedidos-pdf'), 'a pasta dos PDFs de pedido é PRIVADA (só abre por link assinado)');
select teste.como('11111111-1111-1111-1111-111111111111');
insert into storage.objects (bucket_id, name) values ('pedidos-pdf', 'pedido-1-teste.pdf');
select teste.ok((select count(*) from storage.objects where bucket_id = 'pedidos-pdf') = 1, 'admin guarda o PDF do pedido');
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select count(*) from storage.objects where bucket_id = 'pedidos-pdf') = 0, 'funcionário não vê os PDFs de pedido');
select teste.erro($q$insert into storage.objects (bucket_id, name) values ('pedidos-pdf', 'x.pdf')$q$, 'row-level security', 'funcionário não envia PDF de pedido');
reset role;
select teste.erro($q$set role anon; insert into storage.objects (bucket_id, name) values ('pedidos-pdf', 'y.pdf')$q$, '', 'sem login não envia nada');
reset role;
\echo 'PDF DO PEDIDO OK'
select teste.ok((select 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' = any (allowed_mime_types) and 'application/pdf' = any (allowed_mime_types)
  from storage.buckets where id = 'pedidos-pdf'), 'a pasta aceita PDF e Excel (v20)');
