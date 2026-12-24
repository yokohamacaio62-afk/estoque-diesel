-- =====================================================================
--  TESTES (v24 e v25): limite de uso das funções pagas, tamanho máximo dos textos e batimento.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Limite de uso e tamanho dos textos'

-- ---------- limite de uso (quem chama é o servidor; aqui o teste roda como dono do banco)
reset role;
select teste.ok(public.consumir_cota('22222222-2222-2222-2222-222222222222', 'placa-teste', 2, 10), '1º uso liberado');
select teste.ok(public.consumir_cota('22222222-2222-2222-2222-222222222222', 'placa-teste', 2, 10), '2º uso liberado');
select teste.ok(not public.consumir_cota('22222222-2222-2222-2222-222222222222', 'placa-teste', 2, 10), '3º uso na mesma hora é recusado');
select teste.ok(public.consumir_cota('11111111-1111-1111-1111-111111111111', 'placa-teste', 2, 10), 'o limite é por usuário');
select teste.ok(public.consumir_cota('22222222-2222-2222-2222-222222222222', 'ia-teste', 2, 10), 'o limite é por função');
-- usos de 2 horas atrás não contam na hora, mas contam no dia
update public.uso_funcoes set criado_em = now() - interval '2 hours' where funcao = 'placa-teste';
select teste.ok(public.consumir_cota('22222222-2222-2222-2222-222222222222', 'placa-teste', 2, 3), 'passada 1 hora, libera de novo');
select teste.ok(not public.consumir_cota('22222222-2222-2222-2222-222222222222', 'placa-teste', 2, 3), 'mas o limite do dia continua valendo');
-- usos de mais de 1 dia são apagados
update public.uso_funcoes set criado_em = now() - interval '25 hours' where funcao = 'placa-teste';
select teste.ok(public.consumir_cota('22222222-2222-2222-2222-222222222222', 'placa-teste', 2, 3), 'no dia seguinte zera');
select teste.ok((select count(*) from public.uso_funcoes where funcao = 'placa-teste' and usuario = '22222222-2222-2222-2222-222222222222') = 1, 'uso antigo é apagado');

-- ninguém do site mexe no limite: só o servidor
select teste.ok(not has_function_privilege('authenticated', 'public.consumir_cota(uuid, text, int, int)', 'EXECUTE'), 'usuário logado não chama consumir_cota');
select teste.ok(has_function_privilege('service_role', 'public.consumir_cota(uuid, text, int, int)', 'EXECUTE'), 'o servidor chama consumir_cota');
select teste.ok(not has_table_privilege('authenticated', 'public.uso_funcoes', 'SELECT')
  and not has_table_privilege('authenticated', 'public.uso_funcoes', 'DELETE'), 'usuário logado não vê nem apaga os usos');

-- ---------- tamanho dos textos
select teste.como('11111111-1111-1111-1111-111111111111');
select teste.erro(format('insert into public.clientes (nome) values (%L)', repeat('a', 301)), 'clientes_nome_tamanho', 'nome com mais de 300 letras é recusado');
select teste.erro(format('insert into public.clientes (nome, observacoes) values (%L, %L)', 'Cliente V24', repeat('a', 5001)), 'clientes_observacoes_tamanho', 'observação com mais de 5000 letras é recusada');
with x as (insert into public.clientes (nome, observacoes) values (repeat('a', 300), repeat('b', 5000)) returning id)
  insert into teste.ids select 'c24', id from x;
select teste.ok((select char_length(nome) = 300 from public.clientes where id = (select id from teste.ids where nome = 'c24')), 'no limite exato é aceito');

-- ---------- batimento (V25): o Vigia lê sem login, para o Supabase não pausar
select teste.ok((select count(*) from public.batimento) = 1, 'batimento tem 1 linha');
reset role;
set role anon;
select count(*) = 1 as anon_le from public.batimento \gset
reset role;
select teste.ok(:'anon_le'::boolean, 'sem login dá para ler o batimento');
select teste.erro($q$set role anon; update public.batimento set criado_em = now()$q$, '', 'sem login não altera o batimento');
select teste.erro($q$set role anon; select * from public.produtos$q$, '', 'sem login não lê as peças');

\echo 'LIMITES OK'
