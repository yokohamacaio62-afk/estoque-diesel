-- =====================================================================
--  ESTOQUE DIESEL — V17: BUSCA DE PEÇAS PARA O ASSISTENTE COM IA
--  public.buscar_pecas(termos): procura peças ativas que tenham as palavras/códigos
--  na descrição, marca, categoria, aplicação ou códigos — ignorando acentos e
--  maiúsculas ("oleo" acha "Óleo") e, nos códigos, pontos/traços/espaços.
--  Devolve as que mais combinam primeiro (e as com estoque na frente).
--  Usada pela Edge Function "assistente". Não devolve custo.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================
create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;

create or replace function public.buscar_pecas(p_termos text[], p_limite int default 15)
returns table (
  id bigint, codigo text, codigo_original text, codigo_fabricante text, descricao text, marca text,
  categoria text, aplicacao text, localizacao text, unidade text, estoque numeric, preco_venda numeric, combinou int
)
language sql stable security invoker set search_path = ''
as $$
  with termos as (
    select extensions.unaccent(lower(trim(t))) as texto,
           regexp_replace(lower(t), '[^a-z0-9]', '', 'g') as codigo
      from unnest(coalesce(p_termos, '{}')) t
     where length(trim(t)) >= 2
     limit 8
  ), pecas as (
    select p.*,
           extensions.unaccent(lower(concat_ws(' ', p.codigo, p.codigo_original, p.codigo_fabricante,
             p.descricao, p.marca, p.categoria, p.aplicacao))) as texto_busca,
           regexp_replace(lower(concat_ws(' ', p.codigo, p.codigo_original, p.codigo_fabricante)), '[^a-z0-9]', '', 'g') as codigos
      from public.produtos p
     where p.ativo
  )
  select x.id, x.codigo, x.codigo_original, x.codigo_fabricante, x.descricao, x.marca, x.categoria, x.aplicacao,
         x.localizacao, x.unidade, x.estoque, x.preco_venda, x.combinou
    from (
      select p.*,
             (select count(*)::int from termos t
               where p.texto_busca like '%' || t.texto || '%'
                  or (length(t.codigo) >= 3 and p.codigos like '%' || t.codigo || '%')) as combinou
        from pecas p
    ) x
   where x.combinou > 0
   order by x.combinou desc, (x.estoque > 0) desc, x.descricao
   limit least(greatest(coalesce(p_limite, 15), 1), 30);
$$;

revoke all on function public.buscar_pecas(text[], int) from public, anon;
grant execute on function public.buscar_pecas(text[], int) to authenticated, service_role;
