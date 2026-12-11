-- =====================================================================
--  TESTES DA BUSCA DO ASSISTENTE (v17). Roda depois dos anteriores.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Busca de peças do assistente'

select teste.como('11111111-1111-1111-1111-111111111111');
insert into public.produtos (codigo, codigo_original, descricao, marca, aplicacao, preco_venda, custo) values
  ('FO-4567', 'A 651 180 01 09', 'Filtro de Óleo', 'MANN', 'Sprinter 311 CDI 2.2' || chr(10) || 'Sprinter 415', 90, 50),
  ('FA-100', null, 'Filtro de Ar', 'Tecfil', 'Sprinter 311', 70, 30),
  ('PF-9', null, 'Pastilha de freio dianteira', 'Cobreq', 'Ducato 2.3', 150, 80);
insert into public.movimentacoes (produto_id, tipo, quantidade) select id, 'entrada', 3 from public.produtos where codigo = 'FO-4567';

select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select codigo from public.buscar_pecas(array['filtro', 'oleo', 'sprinter']) limit 1) = 'FO-4567',
  'acha "filtro de oleo sprinter" (sem acento) e põe primeiro o que combina com mais palavras');
select teste.ok((select count(*) from public.buscar_pecas(array['sprinter'])) = 2, 'acha pela aplicação (as 2 peças da Sprinter)');
select teste.ok((select codigo from public.buscar_pecas(array['A6511800109'])) = 'FO-4567', 'acha pelo código original sem espaços');
select teste.ok((select count(*) from public.buscar_pecas(array['embreagem'])) = 0, 'não inventa: nada encontrado = lista vazia');
select teste.ok((select count(*) from public.buscar_pecas(array['a'])) = 0, 'termo de 1 letra é ignorado');
select teste.erro($q$select custo from public.buscar_pecas(array['filtro'])$q$, '', 'a busca não devolve o custo');
reset role;
select teste.erro($q$set role anon; select * from public.buscar_pecas(array['filtro'])$q$, '', 'sem login não busca');
reset role;
\echo 'BUSCA DO ASSISTENTE OK'
