-- =====================================================================
--  TESTES (v27): garantias para o fornecedor (com e sem baixa no estoque).
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Garantias'

select teste.como('11111111-1111-1111-1111-111111111111');
insert into public.fornecedores (nome, garantia_destacar_icms, garantia_incluir_despesas)
  values ('Vannucci V27', true, false);
insert into public.produtos (codigo, descricao, custo, preco_venda) values ('G27-A', 'Bomba injetora V27', 300, 600);
insert into public.movimentacoes (produto_id, tipo, quantidade) select id, 'entrada', 5 from public.produtos where codigo = 'G27-A';
select teste.ok((select garantia_destacar_icms and not garantia_incluir_despesas from public.fornecedores where nome = 'Vannucci V27'),
  'fornecedor guarda o que exige na nota de garantia');

-- com baixa no estoque
select public.registrar_garantia(
  jsonb_build_object('fornecedor_id', (select id from public.fornecedores where nome = 'Vannucci V27'),
                     'destacar_icms', true, 'frete_por_conta', 'destinatario', 'transporte', 'Nosso carro',
                     'nfe_referenciada', repeat('1', 44), 'observacao', 'Teste V27'),
  jsonb_build_array(jsonb_build_object('produto_id', (select id from public.produtos where codigo = 'G27-A'),
                    'quantidade', 2, 'valor_unitario', 232.64, 'ncm', '84133090', 'cst', '000', 'icms_pct', 18,
                    'defeito', 'Vazando')),
  true) as g1 \gset
select teste.ok((select estoque = 3 from public.produtos where codigo = 'G27-A'), 'com baixa: o estoque cai 2');
select teste.ok((select count(*) = 1 from public.movimentacoes where garantia_id = :g1 and tipo = 'saida'),
  'a saída aponta para a garantia');
select teste.ok((select cfop = '5949' and status = 'aberta' and baixou_estoque from public.garantias where id = :g1),
  'CFOP padrão 5949 e situação aberta');
select teste.erro(format($q$select public.alterar_garantia(%s, '{"fornecedor_id": %s}'::jsonb, '[{"produto_id": 1, "quantidade": 1}]'::jsonb)$q$,
  :g1, (select id from public.fornecedores where nome = 'Vannucci V27')),
  'já deu baixa', 'com baixa, as peças não mudam');
select public.alterar_garantia(:g1,
  jsonb_build_object('fornecedor_id', (select id from public.fornecedores where nome = 'Vannucci V27'), 'frete', 15, 'destacar_icms', true));
select teste.ok((select frete = 15 and transporte is null from public.garantias where id = :g1), 'o cabeçalho muda');
select public.cancelar_garantia(:g1);
select teste.ok((select estoque = 5 from public.produtos where codigo = 'G27-A'), 'cancelar devolve ao estoque');
select teste.erro(format('select public.cancelar_garantia(%s)', :g1), 'já está cancelada', 'não cancela duas vezes');

-- sem baixa no estoque
select public.registrar_garantia(
  jsonb_build_object('fornecedor_id', (select id from public.fornecedores where nome = 'Vannucci V27')),
  jsonb_build_array(jsonb_build_object('produto_id', (select id from public.produtos where codigo = 'G27-A'), 'quantidade', 1)),
  false) as g2 \gset
select teste.ok((select estoque = 5 from public.produtos where codigo = 'G27-A'), 'sem baixa: o estoque não muda');
select public.alterar_garantia(:g2, jsonb_build_object('fornecedor_id', (select id from public.fornecedores where nome = 'Vannucci V27')),
  jsonb_build_array(jsonb_build_object('produto_id', (select id from public.produtos where codigo = 'G27-A'), 'quantidade', 3)));
select teste.ok((select quantidade = 3 from public.garantia_itens where garantia_id = :g2), 'sem baixa, as peças mudam');
update public.garantias set status = 'enviada', enviada_em = now() where id = :g2;
select teste.erro(format($q$update public.garantias set status = 'resolvida' where id = %s$q$, :g2),
  'garantias_resolvida_tem_resultado', 'resolvida precisa do resultado');
update public.garantias set status = 'resolvida', resultado = 'troca', resolvida_em = now() where id = :g2;
select teste.erro(format('select public.alterar_garantia(%s, %L::jsonb)', :g2, '{"fornecedor_id": 1}'), 'garantia',
  'garantia resolvida não muda');

-- regras
select teste.erro($q$select public.registrar_garantia('{"fornecedor_id": 1}'::jsonb, '[]'::jsonb)$q$,
  'pelo menos uma peça', 'garantia sem peça é recusada');
select public.registrar_garantia(
  jsonb_build_object('fornecedor_id', (select id from public.fornecedores where nome = 'Vannucci V27')),
  jsonb_build_array(jsonb_build_object('produto_id', (select id from public.produtos where codigo = 'G27-A'), 'quantidade', 1))) as g3 \gset
select teste.erro(format($q$select public.alterar_garantia(%s, '{"fornecedor_id": %s, "nfe_referenciada": "123"}'::jsonb)$q$,
                         :g3, (select id from public.fornecedores where nome = 'Vannucci V27')),
  'garantias_nfe_valida', 'chave da NF-e precisa de 44 números');

-- funcionário não vê nem registra
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select count(*) = 0 from public.garantias), 'funcionário não vê as garantias');
select teste.erro($q$select public.registrar_garantia('{"fornecedor_id": 1}'::jsonb, '[{"produto_id": 1, "quantidade": 1}]'::jsonb)$q$,
  'Só administradores', 'funcionário não registra garantia');

\echo 'GARANTIAS OK'
