-- =====================================================================
--  TESTES (v31): emissão da NF-e — marcação Caixa, uma nota por venda,
--  pasta dos arquivos e venda com nota autorizada não é cancelada.
--  (as notas são gravadas aqui como "postgres", fazendo o papel do servidor)
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Emissão da NF-e (V31)'

-- CAIXA
insert into auth.users (id, email, raw_user_meta_data) values ('33333333-3333-3333-3333-333333333333', 'ex31@teste', '{"nome":"Ex"}')
  on conflict (id) do nothing;
update public.perfis set ativo = false where id = '33333333-3333-3333-3333-333333333333';
select teste.como('22222222-2222-2222-2222-222222222222');
update public.perfis set caixa = true where id = '22222222-2222-2222-2222-222222222222';
select teste.ok((select not caixa from public.perfis where id = '22222222-2222-2222-2222-222222222222'),
  'funcionário não se marca como Caixa sozinho');

select teste.como('11111111-1111-1111-1111-111111111111');
select teste.ok((select count(*) = 0 from public.perfis where caixa), 'ninguém começa como Caixa');
update public.perfis set caixa = true where id = '22222222-2222-2222-2222-222222222222';
select teste.ok((select caixa from public.perfis where id = '22222222-2222-2222-2222-222222222222'),
  'administrador marca o funcionário como Caixa');
select teste.ok((select count(*) = 1 from public.auditoria where tabela = 'perfis' and campo = 'caixa'),
  'a marcação de Caixa fica no histórico de alterações');

-- VENDA PARA AS NOTAS
insert into public.produtos (codigo, descricao, custo, preco_venda, ncm) values ('N31-A', 'Filtro V31', 20, 100, '84212300');
insert into public.movimentacoes (produto_id, tipo, quantidade) select id, 'entrada', 10 from public.produtos where codigo = 'N31-A';
select public.registrar_venda(
  jsonb_build_array(jsonb_build_object('produto_id', (select id from public.produtos where codigo = 'N31-A'), 'quantidade', 1, 'preco_unitario', 100)),
  'dinheiro') as v31 \gset

-- O SITE SÓ LÊ AS NOTAS
select teste.erro(format($q$insert into public.notas_fiscais (venda_id, modelo, serie, ambiente, referencia) values (%s, 55, 1, 'homologacao', 'site-tenta')$q$, :v31),
  'permission', 'nem o administrador grava nota pelo site (só o servidor)');

-- O SERVIDOR GRAVA (aqui: postgres)
reset role;
insert into public.notas_fiscais (venda_id, modelo, serie, ambiente, referencia, situacao, destinatario, status_sefaz)
values (:v31, 55, 1, 'homologacao', 'teste-v31-1', 'processando', 'CLIENTE TESTE', null);
select teste.erro(format($q$insert into public.notas_fiscais (venda_id, modelo, serie, ambiente, referencia, situacao) values (%s, 55, 1, 'homologacao', 'teste-v31-2', 'processando')$q$, :v31),
  'notas_fiscais_uma_por_venda', 'a mesma venda não fica com duas notas em andamento (dois cliques)');
update public.notas_fiscais set situacao = 'rejeitada', motivo = 'Rejeição: teste' where referencia = 'teste-v31-1';
insert into public.notas_fiscais (venda_id, modelo, serie, ambiente, referencia, situacao) values (:v31, 55, 1, 'homologacao', 'teste-v31-2', 'processando');
select teste.ok((select count(*) = 2 from public.notas_fiscais where venda_id = :v31), 'depois de uma rejeição dá para tentar de novo');
update public.notas_fiscais
   set situacao = 'autorizada', numero = 1, chave = repeat('3', 44), autorizada_em = now()
 where referencia = 'teste-v31-2';

select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select count(*) = 2 from public.notas_fiscais where venda_id = :v31), 'funcionário vê as notas da venda');
select teste.erro($q$update public.notas_fiscais set situacao = 'cancelada' where referencia = 'teste-v31-2'$q$,
  'permission', 'mas não muda a situação (cancelar é pelo servidor, na Focus)');

-- VENDA COM NOTA AUTORIZADA NÃO É CANCELADA
select teste.como('11111111-1111-1111-1111-111111111111');
select teste.erro(format('select public.cancelar_venda(%s, %L)', :v31, 'teste'), 'Cancele a nota primeiro',
  'venda com nota autorizada não é cancelada');
select teste.ok((select status = 'concluida' from public.vendas where id = :v31), 'a venda continua valendo');
reset role;
update public.notas_fiscais set situacao = 'cancelada', cancelada_em = now() where referencia = 'teste-v31-2';
select teste.como('11111111-1111-1111-1111-111111111111');
select public.cancelar_venda(:v31, 'nota cancelada antes');
select teste.ok((select status = 'cancelada' from public.vendas where id = :v31), 'com a nota cancelada, a venda cancela normal');

-- PASTA DOS ARQUIVOS
reset role;
select teste.ok((select not public from storage.buckets where id = 'notas-fiscais'), 'a pasta notas-fiscais é privada');
insert into storage.objects (bucket_id, name) values ('notas-fiscais', 'homologacao/2027-01/teste-nfe.xml');
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select count(*) = 1 from storage.objects where bucket_id = 'notas-fiscais'), 'usuário ativo abre o XML e o DANFE');
select teste.erro($q$insert into storage.objects (bucket_id, name) values ('notas-fiscais', 'homologacao/2027-01/falso.xml')$q$,
  'row-level security', 'ninguém grava arquivo de nota pelo site');
select teste.como('33333333-3333-3333-3333-333333333333');
select teste.ok((select count(*) = 0 from storage.objects where bucket_id = 'notas-fiscais'), 'usuário desativado não abre');
reset role;
