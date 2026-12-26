-- =====================================================================
--  TESTES (v26): dados fiscais da peça e do item do pedido de compra.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Dados fiscais (NCM, CST, CFOP, ICMS, IPI)'

select teste.como('11111111-1111-1111-1111-111111111111');
insert into public.produtos (codigo, descricao, preco_venda, custo, ncm, cst, cfop, icms_pct, ipi_pct)
  values ('V26-A', 'Bomba d''água V26', 200, 100, '84133090', '000', '5102', 18, 3.25);
select teste.ok((select cst = '000' and cfop = '5102' and icms_pct = 18 and ipi_pct = 3.25 from public.produtos where codigo = 'V26-A'),
  'peça grava CST, CFOP, ICMS e IPI');

select teste.erro($q$update public.produtos set cst = '0A0' where codigo = 'V26-A'$q$, 'produtos_cst_valido', 'CST com letra é recusado');
select teste.erro($q$update public.produtos set cfop = '510' where codigo = 'V26-A'$q$, 'produtos_cfop_valido', 'CFOP com 3 números é recusado');
select teste.erro($q$update public.produtos set icms_pct = 101 where codigo = 'V26-A'$q$, 'produtos_icms_valido', 'ICMS acima de 100% é recusado');
select teste.erro($q$update public.produtos set ipi_pct = -1 where codigo = 'V26-A'$q$, 'produtos_ipi_valido', 'IPI negativo é recusado');

insert into public.fornecedores (nome) values ('Fornecedor V26');
insert into public.pedidos_compra (fornecedor_id) select id from public.fornecedores where nome = 'Fornecedor V26';
insert into public.pedido_itens (pedido_id, produto_id, quantidade, custo_unitario, ncm, cst, cfop, icms_pct, ipi_pct)
  select (select max(id) from public.pedidos_compra), id, 2, 95.5, '84133090', '060', '6102', 12, 0
    from public.produtos where codigo = 'V26-A';
select teste.ok((select cfop = '6102' and cst = '060' from public.pedido_itens where pedido_id = (select max(id) from public.pedidos_compra)),
  'item do pedido guarda os próprios dados fiscais (CFOP de outro estado)');
update public.produtos set cfop = '5405' where codigo = 'V26-A';
select teste.ok((select cfop = '6102' from public.pedido_itens where pedido_id = (select max(id) from public.pedidos_compra)),
  'mudar a peça depois não muda o pedido já feito');
select teste.erro($q$update public.pedido_itens set ncm = '8413.30' where pedido_id = (select max(id) from public.pedidos_compra)$q$,
  'pedido_itens_ncm_valido', 'NCM do item precisa de 8 números');

\echo 'DADOS FISCAIS OK'
