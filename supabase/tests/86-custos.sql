-- =====================================================================
--  TESTES (v29): custo só para o administrador + orçamento vendido travado.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Custo só para o administrador (V29)'

-- dados: uma peça com custo e estoque, um fornecedor com custo
insert into public.produtos (codigo, descricao, custo, preco_venda) values ('C29-A', 'Bico V29', 80, 150);
insert into public.movimentacoes (produto_id, tipo, quantidade, custo_unitario) select id, 'entrada', 10, 80 from public.produtos where codigo = 'C29-A';
insert into public.fornecedores (nome) values ('Fornecedor V29');
insert into public.produto_fornecedores (produto_id, fornecedor_id, custo)
  select p.id, f.id, 77 from public.produtos p, public.fornecedores f where p.codigo = 'C29-A' and f.nome = 'Fornecedor V29';

-- todas as colunas que não são custo continuam legíveis (coluna nova sem "grant select" reprova aqui)
select teste.ok((
  select count(*) = 0 from information_schema.columns c
   where c.table_schema = 'public'
     and c.table_name in ('produtos', 'venda_itens', 'movimentacoes', 'produto_fornecedores')
     and c.column_name not in ('custo', 'custo_unitario')
     and not has_column_privilege('authenticated', format('public.%I', c.table_name), c.column_name, 'SELECT')
), 'todas as colunas sem custo continuam legíveis (coluna nova precisa de grant select)');

-- FUNCIONÁRIO
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.erro('select custo from public.produtos', 'permission denied', 'funcionário não lê o custo da peça');
select teste.erro('select custo_unitario from public.venda_itens', 'permission denied', 'nem o custo dos itens vendidos');
select teste.erro('select custo_unitario from public.movimentacoes', 'permission denied', 'nem o custo das movimentações');
select teste.erro('select custo from public.produto_fornecedores', 'permission denied', 'nem o custo do fornecedor');
select teste.ok((select count(*) > 0 from public.produtos where codigo = 'C29-A'), 'mas vê a peça (código, preço, estoque)');
select teste.ok((select count(*) = 0 from public.custos('produtos')), 'a porta do administrador volta vazia para o funcionário');
select teste.ok((select count(*) = 0 from public.custos_fornecedores()), 'idem para o custo do fornecedor');
select public.registrar_venda(
  jsonb_build_array(jsonb_build_object('produto_id', (select id from public.produtos where codigo = 'C29-A'), 'quantidade', 2, 'preco_unitario', 150)),
  'dinheiro', 0) as v29 \gset

-- ADMINISTRADOR
select teste.como('11111111-1111-1111-1111-111111111111');
select teste.ok((select custo = 80 from public.custos('produtos', array[(select id from public.produtos where codigo = 'C29-A')])), 'administrador recebe o custo da peça');
select teste.ok((select custo = 80 from public.custos('venda_itens', (select array_agg(id) from public.venda_itens where venda_id = :v29))),
  'a venda do funcionário guardou o custo da hora (80)');
select teste.ok((select count(*) = 1 from public.custos('movimentacoes', (select array_agg(m.id) from public.movimentacoes m join public.produtos p on p.id = m.produto_id where p.codigo = 'C29-A' and m.tipo = 'entrada'))),
  'administrador recebe o custo das movimentações');
select teste.ok((select custo = 77 from public.custos_fornecedores((select id from public.produtos where codigo = 'C29-A'))), 'e o custo do fornecedor');
select teste.erro($q$select * from public.custos('perfis', array[1])$q$, 'Tabela sem custo', 'a porta só serve para as tabelas de custo');
-- gravar custo continua funcionando (cadastro e fornecedor)
update public.produtos set custo = 90 where codigo = 'C29-A';
select public.salvar_fornecedor_da_peca((select id from public.produtos where codigo = 'C29-A'),
  (select id from public.fornecedores where nome = 'Fornecedor V29'), 'F-29', 79, true);
select teste.ok((select custo = 90 from public.custos('produtos', array[(select id from public.produtos where codigo = 'C29-A')])), 'administrador grava o custo da peça');
select teste.ok((select custo = 79 from public.custos_fornecedores((select id from public.produtos where codigo = 'C29-A'))), 'e o do fornecedor (como o site grava)');

select teste.como('22222222-2222-2222-2222-222222222222');
select teste.erro(format('select public.salvar_fornecedor_da_peca(%s, %s, null, 1)', (select id from public.produtos where codigo = 'C29-A'),
  (select id from public.fornecedores where nome = 'Fornecedor V29')), 'Só administradores', 'funcionário não muda o fornecedor da peça');
select teste.como('11111111-1111-1111-1111-111111111111');

-- ORÇAMENTO VENDIDO
insert into public.cotacoes (status, total) values ('aberta', 150) returning id as c29 \gset
insert into public.cotacao_itens (cotacao_id, produto_id, descricao, quantidade, preco_unitario)
  select :c29, id, descricao, 1, 150 from public.produtos where codigo = 'C29-A';
select teste.como('22222222-2222-2222-2222-222222222222');
update public.cotacoes set status = 'vendida', venda_id = :v29 where id = :c29;
select teste.ok((select status = 'vendida' from public.cotacoes where id = :c29), 'funcionário marca o orçamento como vendido');
select teste.erro(format('update public.cotacoes set total = 1 where id = %s', :c29), 'já virou venda', 'e depois não muda mais');
select teste.erro(format('delete from public.cotacao_itens where cotacao_id = %s', :c29), 'já virou venda', 'nem os itens');
select teste.erro(format('insert into public.cotacao_itens (cotacao_id, descricao, quantidade, preco_unitario) values (%s, %L, 1, 1)', :c29, 'x'), 'já virou venda', 'nem ganha item novo');
select teste.como('11111111-1111-1111-1111-111111111111');
update public.cotacoes set observacao = 'acerto do administrador' where id = :c29;
select teste.ok((select observacao = 'acerto do administrador' from public.cotacoes where id = :c29), 'o administrador ainda consegue acertar');

\echo 'CUSTO SÓ PARA O ADMINISTRADOR OK'
