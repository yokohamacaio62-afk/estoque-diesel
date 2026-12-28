-- =====================================================================
--  TESTES (v28): correções da revisão de bugs.
--  1. backup com todas as tabelas · 2. transferência/boleto entram no banco
--  3. venda com dinheiro recebido não é cancelada direto
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Correções V28'

-- 1. backup completo (conferido como dono do banco; o admin baixa por baixar_backup) ---
reset role;
select teste.ok((select (private.montar_backup() ->> 'versao')::int >= 6), 'backup na versão 6 ou mais nova');
select teste.ok((select private.montar_backup() ?& array['contas_receber', 'recebimentos', 'contas_bancarias',
                   'lancamentos_bancarios', 'pedido_parcelas', 'garantias', 'garantia_itens', 'consultas_placa']),
  'backup leva contas a receber, recebimentos, bancos, boletos, garantias e consultas de placa');
select teste.ok((select jsonb_array_length(private.montar_backup() -> 'garantias') = (select count(*) from public.garantias)),
  'backup leva todas as garantias');
select teste.ok((
  select count(*) = 0
    from information_schema.tables t
   where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
     and t.table_name not in ('auditoria', 'uso_funcoes', 'batimento')
     and not (private.montar_backup() ? t.table_name)
), 'nenhuma tabela de dados fica fora do backup (se criar tabela nova, coloque no montar_backup)');

select teste.como('11111111-1111-1111-1111-111111111111');
select teste.ok((select (public.baixar_backup() ->> 'versao')::int >= 6), 'o admin baixa o backup novo pela tela');

-- 2. recebimento por transferência e boleto guarda o banco ------------------
insert into public.contas_bancarias (nome, tipo, saldo_inicial, saldo_inicial_em) values ('Banco V28', 'banco', 0, current_date - 1);
insert into public.produtos (codigo, descricao, custo, preco_venda) values ('C28-A', 'Filtro V28', 20, 100);
insert into public.movimentacoes (produto_id, tipo, quantidade) select id, 'entrada', 10 from public.produtos where codigo = 'C28-A';
insert into public.clientes (nome, prazo_liberado, prazo_dias) values ('Cliente V28', true, 30);

select public.registrar_venda(
  jsonb_build_array(jsonb_build_object('produto_id', (select id from public.produtos where codigo = 'C28-A'), 'quantidade', 3, 'preco_unitario', 100)),
  'prazo', 0, (select id from public.clientes where nome = 'Cliente V28'), null, null, current_date + 30) as v28 \gset
select id as cr28 from public.contas_receber where venda_id = :v28 \gset

select public.registrar_recebimento(:cr28, 100, 'transferencia', current_date, null, (select id from public.contas_bancarias where nome = 'Banco V28'));
select public.registrar_recebimento(:cr28, 50, 'boleto', current_date, null, (select id from public.contas_bancarias where nome = 'Banco V28'));
select public.registrar_recebimento(:cr28, 10, 'dinheiro', current_date, null, (select id from public.contas_bancarias where nome = 'Banco V28'));
select teste.ok((select sum(valor) = 150 from public.extrato_bancario
                  where conta_bancaria_id = (select id from public.contas_bancarias where nome = 'Banco V28')),
  'transferência (100) e boleto (50) entram no banco; dinheiro (10) não');

-- 3. venda com dinheiro recebido ---------------------------------------------
select teste.erro(format('select public.cancelar_venda(%s, %L)', :v28, 'teste'), 'Desfaça os recebimentos',
  'venda com R$ recebido não é cancelada direto');
select teste.ok((select status = 'concluida' from public.vendas where id = :v28), 'a venda continua valendo');
select public.estornar_recebimento(r.id) from public.recebimentos r where r.conta_id = :cr28;
select public.cancelar_venda(:v28, 'teste depois de desfazer');
select teste.ok((select status = 'cancelada' from public.vendas where id = :v28), 'sem recebimento, cancela normal');
select teste.ok((select status = 'cancelada' from public.contas_receber where id = :cr28), 'e a conta a receber é cancelada junto');
select teste.ok((select estoque = 10 from public.produtos where codigo = 'C28-A'), 'e o estoque volta (10)');

-- 4. situação da garantia só anda para a frente -------------------------------
insert into public.fornecedores (nome) values ('Fornecedor V28');
select public.registrar_garantia(
  jsonb_build_object('fornecedor_id', (select id from public.fornecedores where nome = 'Fornecedor V28')),
  jsonb_build_array(jsonb_build_object('produto_id', (select id from public.produtos where codigo = 'C28-A'), 'quantidade', 1)),
  true) as g28 \gset
select teste.erro(format('update public.garantias set status = %L, resultado = %L where id = %s', 'resolvida', 'troca', :g28),
  'não pode passar de aberta para resolvida', 'aberta não pula direto para resolvida');
select teste.erro(format('update public.garantias set baixou_estoque = false where id = %s', :g28),
  'não pode ser mudada', 'a marca de baixa no estoque não muda');
update public.garantias set status = 'enviada', numero_nota = '123' where id = :g28;
select teste.ok((select status = 'enviada' from public.garantias where id = :g28), 'aberta → enviada');
select public.cancelar_garantia(:g28);
select teste.erro(format('update public.garantias set status = %L, resultado = %L where id = %s', 'resolvida', 'troca', :g28),
  'já está cancelada', 'garantia cancelada (em outra tela) não vira resolvida');
select teste.ok((select estoque = 10 from public.produtos where codigo = 'C28-A'), 'cancelar devolveu a peça uma vez só (10)');

-- 5. ajuste e custo só com administrador -----------------------------------
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.erro($q$insert into public.movimentacoes (produto_id, tipo, quantidade) select id, 'ajuste', 999 from public.produtos where codigo = 'C28-A'$q$,
  'Só administradores fazem ajuste', 'funcionário não ajusta o estoque mandando direto ao banco');
select teste.erro($q$insert into public.movimentacoes (produto_id, tipo, quantidade, custo_unitario) select id, 'entrada', 1, 0.01 from public.produtos where codigo = 'C28-A'$q$,
  'Só administradores informam o custo', 'funcionário não muda o custo numa entrada');
insert into public.movimentacoes (produto_id, tipo, quantidade) select id, 'entrada', 1 from public.produtos where codigo = 'C28-A';
select teste.ok((select estoque = 11 from public.produtos where codigo = 'C28-A'), 'funcionário continua dando entrada sem custo (11)');
select teste.como('11111111-1111-1111-1111-111111111111');
insert into public.movimentacoes (produto_id, tipo, quantidade) select id, 'ajuste', 10 from public.produtos where codigo = 'C28-A';
select teste.ok((select estoque = 10 from public.produtos where codigo = 'C28-A'), 'administrador ajusta normal (10)');

\echo 'CORREÇÕES V28 OK'
