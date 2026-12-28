-- =====================================================================
--  V29 — CUSTO SÓ PARA O ADMINISTRADOR e ORÇAMENTO VENDIDO TRAVADO
--
--  Achado no teste de invasão (V28.3):
--
--  1. CUSTO DAS PEÇAS. A tela já escondia o custo do funcionário, mas o banco
--     entregava se alguém pedisse direto (com a chave do site, fora da tela):
--     produtos.custo, venda_itens.custo_unitario, movimentacoes.custo_unitario e
--     produto_fornecedores.custo. Agora quem está logado NÃO tem permissão de ler
--     essas colunas (todas as outras continuam). O administrador recebe o custo
--     pela função public.custos(...) e public.custos_fornecedores(...), que só
--     respondem para administrador (para o funcionário voltam vazias).
--     Gravar custo (cadastro da peça, entrada, pedido) continua igual.
--     Atenção: coluna NOVA nessas 4 tabelas precisa de "grant select (coluna)"
--     (o teste 86-custos.sql avisa se faltar).
--
--  2. ORÇAMENTO QUE JÁ VIROU VENDA não muda mais (nem os itens), a não ser pelo
--     administrador. Antes o funcionário conseguia alterar ou apagar os itens
--     de um orçamento vendido, mexendo no histórico.
--
--  Pode rodar de novo sem problema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1a. Ninguém logado lê as colunas de custo; as outras continuam liberadas
-- ---------------------------------------------------------------------
do $$
declare
  v_tabela text;
  v_custo  text;
  v_colunas text;
begin
  for v_tabela, v_custo in
    values ('produtos', 'custo'), ('venda_itens', 'custo_unitario'),
           ('movimentacoes', 'custo_unitario'), ('produto_fornecedores', 'custo')
  loop
    execute format('revoke select on public.%I from authenticated', v_tabela);
    execute format('revoke select (%I) on public.%I from authenticated', v_custo, v_tabela);
    select string_agg(format('%I', column_name), ', ')
      into v_colunas
      from information_schema.columns
     where table_schema = 'public' and table_name = v_tabela and column_name <> v_custo;
    execute format('grant select (%s) on public.%I to authenticated', v_colunas, v_tabela);
  end loop;
end
$$;

-- ---------------------------------------------------------------------
-- 1b. A venda guarda o custo da hora (a função da venda roda como quem vende:
--     ela lê o custo por esta função, que tem a permissão)
-- ---------------------------------------------------------------------
create or replace function private.custo_da_peca(p_produto_id bigint)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select custo from public.produtos where id = p_produto_id;
$$;
revoke all on function private.custo_da_peca(bigint) from public, anon, authenticated;
grant execute on function private.custo_da_peca(bigint) to authenticated;

create or replace function public.registrar_venda(p_itens jsonb, p_forma_pagamento text DEFAULT 'dinheiro'::text, p_desconto numeric DEFAULT 0, p_cliente_id bigint DEFAULT NULL::bigint, p_veiculo_id bigint DEFAULT NULL::bigint, p_observacao text DEFAULT NULL::text, p_vencimento date DEFAULT NULL::date, p_conta_bancaria_id bigint DEFAULT NULL::bigint, p_id_offline uuid DEFAULT NULL::uuid, p_feito_em timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_venda     bigint;
  v_subtotal  numeric(12,2) := 0;
  v_item      jsonb;
  v_ref       text;
  v_cliente   text;
  v_placa     text;
  v_banco     bigint;
  v_dia       date := coalesce((p_feito_em at time zone 'America/Sao_Paulo')::date, current_date);
begin
  if (select auth.uid()) is null then
    raise exception 'Você precisa estar logado.';
  end if;

  -- reenvio da mesma venda (a internet caiu no meio): devolve a que já existe
  if p_id_offline is not null then
    v_venda := private.venda_por_id_offline(p_id_offline);
    if v_venda is not null then return v_venda; end if;
  end if;

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A venda não tem itens.';
  end if;

  select coalesce(sum((i ->> 'quantidade')::numeric * (i ->> 'preco_unitario')::numeric), 0)
    into v_subtotal
    from jsonb_array_elements(p_itens) i;

  if coalesce(p_desconto, 0) < 0 or coalesce(p_desconto, 0) > v_subtotal then
    raise exception 'Desconto inválido.';
  end if;

  if p_veiculo_id is not null and p_cliente_id is null then
    select cliente_id into p_cliente_id from public.veiculos where id = p_veiculo_id;
  end if;

  if p_vencimento is not null and p_vencimento < least(v_dia, current_date) then
    raise exception 'O vencimento não pode ser antes do dia da venda.';
  end if;

  -- banco só vale para Pix
  if coalesce(p_forma_pagamento, 'dinheiro') = 'pix' then
    v_banco := private.banco_valido(p_conta_bancaria_id);
  end if;

  insert into public.vendas (cliente_id, veiculo_id, subtotal, desconto, total, forma_pagamento, observacao,
                             usuario_id, vencimento, conta_bancaria_id, id_offline)
  values (p_cliente_id, p_veiculo_id, v_subtotal, coalesce(p_desconto, 0),
          v_subtotal - coalesce(p_desconto, 0), coalesce(p_forma_pagamento, 'dinheiro'),
          nullif(trim(p_observacao), ''), (select auth.uid()),
          case when coalesce(p_forma_pagamento, 'dinheiro') in ('prazo', 'boleto') then p_vencimento end,
          v_banco, p_id_offline)
  returning id into v_venda;

  select nome into v_cliente from public.clientes where id = p_cliente_id;
  select placa into v_placa from public.veiculos where id = p_veiculo_id;
  v_ref := concat_ws(' · ', v_cliente, v_placa);

  for v_item in select * from jsonb_array_elements(p_itens) loop
    if (v_item ->> 'quantidade')::numeric <= 0 then
      raise exception 'Quantidade inválida.';
    end if;

    insert into public.venda_itens (venda_id, produto_id, quantidade, preco_unitario, custo_unitario)
    select v_venda, p.id, (v_item ->> 'quantidade')::numeric, (v_item ->> 'preco_unitario')::numeric,
           private.custo_da_peca(p.id) -- (v29) o funcionário não lê o custo; esta função lê por ele
      from public.produtos p
     where p.id = (v_item ->> 'produto_id')::bigint;

    if not found then
      raise exception 'Peça % não encontrada.', v_item ->> 'produto_id';
    end if;

    insert into public.movimentacoes (produto_id, tipo, quantidade, documento, cliente_fornecedor, venda_id)
    values ((v_item ->> 'produto_id')::bigint, 'saida', (v_item ->> 'quantidade')::numeric,
            'Venda #' || v_venda, nullif(v_ref, ''), v_venda);
  end loop;

  if p_feito_em is not null then
    perform private.datar_venda_offline(v_venda, p_feito_em);
  end if;

  return v_venda;
end;
$function$;
revoke all on function public.registrar_venda(jsonb, text, numeric, bigint, bigint, text, date, bigint, uuid, timestamptz) from public, anon;
grant execute on function public.registrar_venda(jsonb, text, numeric, bigint, bigint, text, date, bigint, uuid, timestamptz) to authenticated;

-- A busca de peças (Balcão, assistente) também roda como quem busca: sem "p.*"
create or replace function public.buscar_pecas(p_termos text[], p_limite integer DEFAULT 15)
 RETURNS TABLE(id bigint, codigo text, codigo_original text, codigo_fabricante text, descricao text, marca text, categoria text, aplicacao text, localizacao text, unidade text, estoque numeric, preco_venda numeric, combinou integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with termos as (
    select extensions.unaccent(lower(trim(t))) as texto,
           regexp_replace(lower(t), '[^a-z0-9]', '', 'g') as codigo
      from unnest(coalesce(p_termos, '{}')) t
     where length(trim(t)) >= 2
     limit 8
  ), pecas as (
    -- (v29) colunas uma a uma: quem busca não tem permissão de ler o custo
    select p.id, p.codigo, p.codigo_original, p.codigo_fabricante, p.descricao, p.marca, p.categoria,
           p.aplicacao, p.localizacao, p.unidade, p.estoque, p.preco_venda,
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
$function$;

-- ---------------------------------------------------------------------
-- 1c. A porta do administrador: custo por id (peças, itens vendidos, movimentações)
--     p_ids nulo = todas (só para peças). Para quem não é administrador volta vazio.
-- ---------------------------------------------------------------------
create or replace function public.custos(p_tabela text, p_ids bigint[] default null)
returns table (id bigint, custo numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    return;
  end if;
  if p_tabela = 'produtos' then
    return query select p.id, p.custo from public.produtos p where p_ids is null or p.id = any (p_ids);
  elsif p_ids is null then
    raise exception 'Informe os itens.';
  elsif p_tabela = 'venda_itens' then
    return query select i.id, i.custo_unitario from public.venda_itens i where i.id = any (p_ids);
  elsif p_tabela = 'movimentacoes' then
    return query select m.id, m.custo_unitario from public.movimentacoes m where m.id = any (p_ids);
  else
    raise exception 'Tabela sem custo: %.', p_tabela;
  end if;
end;
$$;
revoke all on function public.custos(text, bigint[]) from public, anon;
grant execute on function public.custos(text, bigint[]) to authenticated;

create or replace function public.custos_fornecedores(p_produto_id bigint default null)
returns table (produto_id bigint, fornecedor_id bigint, custo numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select v.produto_id, v.fornecedor_id, v.custo
    from public.produto_fornecedores v
   where (select private.is_admin())
     and (p_produto_id is null or v.produto_id = p_produto_id);
$$;
revoke all on function public.custos_fornecedores(bigint) from public, anon;
grant execute on function public.custos_fornecedores(bigint) to authenticated;

-- Gravar o fornecedor da peça: o "upsert" do site precisa LER o custo para atualizar,
-- então passa a ser por esta função (só administrador; cria ou atualiza o vínculo)
create or replace function public.salvar_fornecedor_da_peca(
  p_produto_id bigint,
  p_fornecedor_id bigint,
  p_codigo_fornecedor text default null,
  p_custo numeric default null,
  p_preferencial boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores mudam os fornecedores da peça.';
  end if;
  if p_custo is not null and p_custo < 0 then
    raise exception 'Custo inválido.';
  end if;
  insert into public.produto_fornecedores (produto_id, fornecedor_id, codigo_fornecedor, custo, preferencial)
  values (p_produto_id, p_fornecedor_id, nullif(trim(p_codigo_fornecedor), ''), p_custo, coalesce(p_preferencial, false))
  on conflict (produto_id, fornecedor_id) do update
     set codigo_fornecedor = excluded.codigo_fornecedor,
         custo = excluded.custo,
         preferencial = excluded.preferencial;
end;
$$;
revoke all on function public.salvar_fornecedor_da_peca(bigint, bigint, text, numeric, boolean) from public, anon;
grant execute on function public.salvar_fornecedor_da_peca(bigint, bigint, text, numeric, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Orçamento vendido: só o administrador mexe
-- ---------------------------------------------------------------------
create or replace function private.conferir_orcamento_vendido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cotacao bigint;
  v_vendido boolean;
begin
  if (select auth.uid()) is null or (select private.is_admin()) then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'cotacoes' then
    v_vendido := old.status = 'vendida' and old.venda_id is not null;
  else
    v_cotacao := coalesce(new.cotacao_id, old.cotacao_id);
    select status = 'vendida' and venda_id is not null into v_vendido from public.cotacoes where id = v_cotacao;
  end if;
  if coalesce(v_vendido, false) then
    raise exception 'Este orçamento já virou venda e não pode mais ser mudado (só pelo administrador).';
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function private.conferir_orcamento_vendido() from public, anon, authenticated;

drop trigger if exists cotacoes_vendida_travada on public.cotacoes;
create trigger cotacoes_vendida_travada
  before update or delete on public.cotacoes
  for each row execute function private.conferir_orcamento_vendido();

drop trigger if exists cotacao_itens_vendida_travada on public.cotacao_itens;
create trigger cotacao_itens_vendida_travada
  before insert or update or delete on public.cotacao_itens
  for each row execute function private.conferir_orcamento_vendido();
