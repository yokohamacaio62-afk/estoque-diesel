-- =====================================================================
--  V27 — GARANTIAS (peça com defeito que volta para o fornecedor)
--
--  O pedido de garantia guarda o que a nota de garantia precisa (para emitir
--  no emissor de NF-e): fornecedor, CFOP (padrão 5949), "Destacar ICMS",
--  "Incluir despesas no ICMS/IPI", transporte, frete por conta de quem,
--  frete / seguro / outras despesas / descontos, NF-e referenciada (a nota
--  da compra) e as peças com valor, NCM, CST, % ICMS, % IPI e o defeito.
--
--  1. fornecedores: garantia_destacar_icms e garantia_incluir_despesas = o que
--     cada fornecedor EXIGE na nota de garantia (vem preenchido na garantia).
--  2. garantias + garantia_itens. Situação: aberta → enviada (nota emitida,
--     peça mandada) → resolvida (troca, crédito, reembolso ou recusada);
--     ou cancelada.
--  3. Estoque: em cada garantia dá para escolher se a peça SAI do estoque
--     (baixou_estoque). Cancelar uma garantia que deu baixa devolve ao estoque.
--     As movimentações apontam para a garantia (movimentacoes.garantia_id).
--  4. registrar_garantia / alterar_garantia / cancelar_garantia: fazem tudo
--     de uma vez (ou nada), só para administradores.
--
--  Pode rodar de novo sem problema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) O que cada fornecedor exige na nota de garantia
-- ---------------------------------------------------------------------
alter table public.fornecedores
  add column if not exists garantia_destacar_icms    boolean not null default false,
  add column if not exists garantia_incluir_despesas boolean not null default false;

-- ---------------------------------------------------------------------
-- 2) Garantias e as peças de cada uma
-- ---------------------------------------------------------------------
create table if not exists public.garantias (
  id               bigint generated always as identity primary key,
  fornecedor_id    bigint not null references public.fornecedores (id) on delete restrict,
  status           text not null default 'aberta',
  cfop             text not null default '5949',
  destacar_icms    boolean not null default false,
  incluir_despesas boolean not null default false,
  transporte       text,                                   -- ex.: "Nosso carro", transportadora
  frete_por_conta  text not null default 'destinatario',
  frete            numeric(12,2) not null default 0,
  seguro           numeric(12,2) not null default 0,
  outras_despesas  numeric(12,2) not null default 0,
  descontos        numeric(12,2) not null default 0,
  nfe_referenciada text,                                   -- chave (44 números) da nota da compra
  numero_nota      text,                                   -- nº da nota de garantia emitida
  observacao       text,
  baixou_estoque   boolean not null default false,
  resultado        text,                                   -- como o fornecedor resolveu
  usuario_id       uuid references public.perfis (id) on delete set null default auth.uid(),
  criado_em        timestamptz not null default now(),
  enviada_em       timestamptz,
  resolvida_em     timestamptz
);
create index if not exists garantias_fornecedor_idx on public.garantias (fornecedor_id);
create index if not exists garantias_usuario_idx    on public.garantias (usuario_id);
create index if not exists garantias_status_idx     on public.garantias (status, criado_em desc);

create table if not exists public.garantia_itens (
  id             bigint generated always as identity primary key,
  garantia_id    bigint not null references public.garantias (id) on delete cascade,
  produto_id     bigint not null references public.produtos (id) on delete restrict,
  quantidade     numeric(12,2) not null,
  valor_unitario numeric(12,2) not null default 0,         -- valor da compra (vai na nota)
  ncm            text,
  cst            text,
  icms_pct       numeric(5,2),
  ipi_pct        numeric(5,2),
  defeito        text                                     -- o que a peça apresentou
);
create index if not exists garantia_itens_garantia_idx on public.garantia_itens (garantia_id);
create index if not exists garantia_itens_produto_idx  on public.garantia_itens (produto_id);

alter table public.garantias
  drop constraint if exists garantias_status_valido,
  add constraint garantias_status_valido check (status in ('aberta', 'enviada', 'resolvida', 'cancelada')),
  drop constraint if exists garantias_resultado_valido,
  add constraint garantias_resultado_valido check (resultado in ('troca', 'credito', 'reembolso', 'recusada')),
  drop constraint if exists garantias_resolvida_tem_resultado,
  add constraint garantias_resolvida_tem_resultado check (status <> 'resolvida' or resultado is not null),
  drop constraint if exists garantias_cfop_valido,
  add constraint garantias_cfop_valido check (cfop ~ '^[0-9]{4}$'),
  drop constraint if exists garantias_frete_por_conta_valido,
  add constraint garantias_frete_por_conta_valido
    check (frete_por_conta in ('emitente', 'destinatario', 'terceiros', 'sem_frete')),
  drop constraint if exists garantias_valores_validos,
  add constraint garantias_valores_validos check (frete >= 0 and seguro >= 0 and outras_despesas >= 0 and descontos >= 0),
  drop constraint if exists garantias_nfe_valida,
  add constraint garantias_nfe_valida check (nfe_referenciada ~ '^[0-9]{44}$'),
  -- tamanho máximo dos textos (regra da V24)
  drop constraint if exists garantias_status_tamanho,
  add constraint garantias_status_tamanho check (char_length(status) <= 20),
  drop constraint if exists garantias_cfop_tamanho,
  add constraint garantias_cfop_tamanho check (char_length(cfop) <= 4),
  drop constraint if exists garantias_transporte_tamanho,
  add constraint garantias_transporte_tamanho check (char_length(transporte) <= 300),
  drop constraint if exists garantias_frete_por_conta_tamanho,
  add constraint garantias_frete_por_conta_tamanho check (char_length(frete_por_conta) <= 20),
  drop constraint if exists garantias_nfe_referenciada_tamanho,
  add constraint garantias_nfe_referenciada_tamanho check (char_length(nfe_referenciada) <= 44),
  drop constraint if exists garantias_numero_nota_tamanho,
  add constraint garantias_numero_nota_tamanho check (char_length(numero_nota) <= 300),
  drop constraint if exists garantias_observacao_tamanho,
  add constraint garantias_observacao_tamanho check (char_length(observacao) <= 5000),
  drop constraint if exists garantias_resultado_tamanho,
  add constraint garantias_resultado_tamanho check (char_length(resultado) <= 20);

alter table public.garantia_itens
  drop constraint if exists garantia_itens_quantidade_valida,
  add constraint garantia_itens_quantidade_valida check (quantidade > 0),
  drop constraint if exists garantia_itens_valor_valido,
  add constraint garantia_itens_valor_valido check (valor_unitario >= 0),
  drop constraint if exists garantia_itens_ncm_valido,
  add constraint garantia_itens_ncm_valido check (ncm ~ '^[0-9]{8}$'),
  drop constraint if exists garantia_itens_cst_valido,
  add constraint garantia_itens_cst_valido check (cst ~ '^[0-9]{2,3}$'),
  drop constraint if exists garantia_itens_icms_valido,
  add constraint garantia_itens_icms_valido check (icms_pct between 0 and 100),
  drop constraint if exists garantia_itens_ipi_valido,
  add constraint garantia_itens_ipi_valido check (ipi_pct between 0 and 100),
  drop constraint if exists garantia_itens_ncm_tamanho,
  add constraint garantia_itens_ncm_tamanho check (char_length(ncm) <= 8),
  drop constraint if exists garantia_itens_cst_tamanho,
  add constraint garantia_itens_cst_tamanho check (char_length(cst) <= 3),
  drop constraint if exists garantia_itens_defeito_tamanho,
  add constraint garantia_itens_defeito_tamanho check (char_length(defeito) <= 2000);

-- só administrador vê e mexe (igual aos pedidos de compra)
alter table public.garantias      enable row level security;
alter table public.garantia_itens enable row level security;
revoke all on public.garantias, public.garantia_itens from public, anon;
grant select, insert, update, delete on public.garantias, public.garantia_itens to authenticated;

drop policy if exists garantias_admin on public.garantias;
create policy garantias_admin on public.garantias for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists garantia_itens_admin on public.garantia_itens;
create policy garantia_itens_admin on public.garantia_itens for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- movimentação de estoque que veio de uma garantia
alter table public.movimentacoes
  add column if not exists garantia_id bigint references public.garantias (id) on delete set null;
create index if not exists mov_garantia_idx on public.movimentacoes (garantia_id);
grant insert (garantia_id) on public.movimentacoes to authenticated;

-- ---------------------------------------------------------------------
-- 3) Funções: registrar, alterar e cancelar (tudo ou nada)
-- ---------------------------------------------------------------------

-- texto vazio → null
create or replace function private.texto(p_valor text)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(p_valor), '')
$$;
revoke all on function private.texto(text) from public, anon;
grant execute on function private.texto(text) to authenticated;

-- grava as peças da garantia (apaga as que havia antes)
create or replace function private.gravar_itens_garantia(p_garantia_id bigint, p_itens jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if jsonb_array_length(coalesce(p_itens, '[]'::jsonb)) = 0 then
    raise exception 'Coloque pelo menos uma peça na garantia.';
  end if;
  delete from public.garantia_itens where garantia_id = p_garantia_id;
  insert into public.garantia_itens (garantia_id, produto_id, quantidade, valor_unitario, ncm, cst, icms_pct, ipi_pct, defeito)
  select p_garantia_id,
         (i ->> 'produto_id')::bigint,
         (i ->> 'quantidade')::numeric,
         coalesce((i ->> 'valor_unitario')::numeric, 0),
         private.texto(i ->> 'ncm'),
         private.texto(i ->> 'cst'),
         (i ->> 'icms_pct')::numeric,
         (i ->> 'ipi_pct')::numeric,
         private.texto(i ->> 'defeito')
    from jsonb_array_elements(p_itens) as i;
end;
$$;
revoke all on function private.gravar_itens_garantia(bigint, jsonb) from public, anon;
grant execute on function private.gravar_itens_garantia(bigint, jsonb) to authenticated;

-- entrada ou saída de estoque de todas as peças da garantia
create or replace function private.mover_estoque_garantia(p_garantia_id bigint, p_tipo text, p_observacao text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.movimentacoes (produto_id, tipo, quantidade, documento, cliente_fornecedor, observacao, garantia_id)
  select gi.produto_id, p_tipo, gi.quantidade, 'Garantia #' || g.id, f.nome, p_observacao, g.id
    from public.garantia_itens gi
    join public.garantias g on g.id = gi.garantia_id
    left join public.fornecedores f on f.id = g.fornecedor_id
   where gi.garantia_id = p_garantia_id
   order by gi.id;
end;
$$;
revoke all on function private.mover_estoque_garantia(bigint, text, text) from public, anon;
grant execute on function private.mover_estoque_garantia(bigint, text, text) to authenticated;

/*
 * registrar_garantia(cabeçalho, peças, dar baixa?) → nº da garantia
 * cabeçalho: fornecedor_id, cfop, destacar_icms, incluir_despesas, transporte, frete_por_conta,
 *            frete, seguro, outras_despesas, descontos, nfe_referenciada, observacao
 * peças: [{ produto_id, quantidade, valor_unitario, ncm, cst, icms_pct, ipi_pct, defeito }]
 */
create or replace function public.registrar_garantia(p_garantia jsonb, p_itens jsonb, p_baixar_estoque boolean default false)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id bigint;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem registrar garantias.';
  end if;

  insert into public.garantias (fornecedor_id, cfop, destacar_icms, incluir_despesas, transporte, frete_por_conta,
                                frete, seguro, outras_despesas, descontos, nfe_referenciada, observacao, baixou_estoque)
  values ((p_garantia ->> 'fornecedor_id')::bigint,
          coalesce(private.texto(p_garantia ->> 'cfop'), '5949'),
          coalesce((p_garantia ->> 'destacar_icms')::boolean, false),
          coalesce((p_garantia ->> 'incluir_despesas')::boolean, false),
          private.texto(p_garantia ->> 'transporte'),
          coalesce(private.texto(p_garantia ->> 'frete_por_conta'), 'destinatario'),
          coalesce((p_garantia ->> 'frete')::numeric, 0),
          coalesce((p_garantia ->> 'seguro')::numeric, 0),
          coalesce((p_garantia ->> 'outras_despesas')::numeric, 0),
          coalesce((p_garantia ->> 'descontos')::numeric, 0),
          private.texto(p_garantia ->> 'nfe_referenciada'),
          private.texto(p_garantia ->> 'observacao'),
          coalesce(p_baixar_estoque, false))
  returning id into v_id;

  perform private.gravar_itens_garantia(v_id, p_itens);

  if coalesce(p_baixar_estoque, false) then
    perform private.mover_estoque_garantia(v_id, 'saida', 'Peça enviada em garantia ao fornecedor');
  end if;
  return v_id;
end;
$$;
revoke all on function public.registrar_garantia(jsonb, jsonb, boolean) from public, anon;
grant execute on function public.registrar_garantia(jsonb, jsonb, boolean) to authenticated;

/*
 * alterar_garantia(nº, cabeçalho, peças): só garantia ABERTA. Se ela deu baixa no estoque,
 * as peças não mudam (mande p_itens = null); para trocar as peças, cancele e faça outra.
 */
create or replace function public.alterar_garantia(p_id bigint, p_garantia jsonb, p_itens jsonb default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
  v_baixou boolean;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem alterar garantias.';
  end if;
  select status, baixou_estoque into v_status, v_baixou from public.garantias where id = p_id for update;
  if not found then raise exception 'Garantia não encontrada.'; end if;
  if v_status <> 'aberta' then raise exception 'Só dá para alterar garantia aberta (esta está %).', v_status; end if;
  if v_baixou and p_itens is not null then
    raise exception 'Esta garantia já deu baixa no estoque: as peças não podem mudar. Cancele e faça outra.';
  end if;

  update public.garantias set
    fornecedor_id    = (p_garantia ->> 'fornecedor_id')::bigint,
    cfop             = coalesce(private.texto(p_garantia ->> 'cfop'), '5949'),
    destacar_icms    = coalesce((p_garantia ->> 'destacar_icms')::boolean, false),
    incluir_despesas = coalesce((p_garantia ->> 'incluir_despesas')::boolean, false),
    transporte       = private.texto(p_garantia ->> 'transporte'),
    frete_por_conta  = coalesce(private.texto(p_garantia ->> 'frete_por_conta'), 'destinatario'),
    frete            = coalesce((p_garantia ->> 'frete')::numeric, 0),
    seguro           = coalesce((p_garantia ->> 'seguro')::numeric, 0),
    outras_despesas  = coalesce((p_garantia ->> 'outras_despesas')::numeric, 0),
    descontos        = coalesce((p_garantia ->> 'descontos')::numeric, 0),
    nfe_referenciada = private.texto(p_garantia ->> 'nfe_referenciada'),
    observacao       = private.texto(p_garantia ->> 'observacao')
  where id = p_id;

  if p_itens is not null then
    perform private.gravar_itens_garantia(p_id, p_itens);
  end if;
end;
$$;
revoke all on function public.alterar_garantia(bigint, jsonb, jsonb) from public, anon;
grant execute on function public.alterar_garantia(bigint, jsonb, jsonb) to authenticated;

-- cancelar_garantia(nº): se tinha dado baixa, as peças voltam ao estoque.
create or replace function public.cancelar_garantia(p_id bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
  v_baixou boolean;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem cancelar garantias.';
  end if;
  select status, baixou_estoque into v_status, v_baixou from public.garantias where id = p_id for update;
  if not found then raise exception 'Garantia não encontrada.'; end if;
  if v_status in ('resolvida', 'cancelada') then raise exception 'Esta garantia já está %.', v_status; end if;

  if v_baixou then
    perform private.mover_estoque_garantia(p_id, 'entrada', 'Garantia cancelada: peça volta ao estoque');
  end if;
  update public.garantias set status = 'cancelada' where id = p_id;
end;
$$;
revoke all on function public.cancelar_garantia(bigint) from public, anon;
grant execute on function public.cancelar_garantia(bigint) to authenticated;
