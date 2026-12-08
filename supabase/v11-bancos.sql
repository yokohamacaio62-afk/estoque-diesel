-- =====================================================================
--  ESTOQUE DIESEL — ATUALIZAÇÃO V11: BANCOS / CONTAS que recebem o dinheiro
--  (Bradesco, Mercado Pago, Nubank...). No Pix, escolhe-se o banco que recebeu.
--  Rode depois do v8. Cole tudo no SQL Editor e clique em Run.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

create table if not exists public.contas_bancarias (
  id          bigint generated always as identity primary key,
  nome        text not null,                                   -- ex.: Bradesco, Mercado Pago
  tipo        text not null default 'banco'
              check (tipo in ('banco', 'carteira', 'maquininha', 'outro')),
  detalhes    text,                                            -- agência/conta, chave Pix...
  padrao      boolean not null default false,                  -- já vem escolhido no Pix
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now()
);
create unique index if not exists contas_bancarias_nome_unico on public.contas_bancarias (lower(nome));
create unique index if not exists contas_bancarias_um_padrao on public.contas_bancarias (padrao) where padrao;

-- Todos os ativos consultam (para escolher no Pix); só administrador cadastra e altera.
alter table public.contas_bancarias enable row level security;
revoke all on public.contas_bancarias from anon, authenticated;
grant select, insert, update, delete on public.contas_bancarias to authenticated;

drop policy if exists contas_bancarias_ver on public.contas_bancarias;
create policy contas_bancarias_ver on public.contas_bancarias
  for select to authenticated using ((select private.is_ativo()));
drop policy if exists contas_bancarias_admin_insere on public.contas_bancarias;
create policy contas_bancarias_admin_insere on public.contas_bancarias
  for insert to authenticated with check ((select private.is_admin()));
drop policy if exists contas_bancarias_admin_altera on public.contas_bancarias;
create policy contas_bancarias_admin_altera on public.contas_bancarias
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists contas_bancarias_admin_exclui on public.contas_bancarias;
create policy contas_bancarias_admin_exclui on public.contas_bancarias
  for delete to authenticated using ((select private.is_admin()));

-- Banco de cada venda e de cada recebimento (contas a receber).
-- "restrict": um banco que já recebeu dinheiro não pode ser apagado, só desativado.
alter table public.vendas       add column if not exists conta_bancaria_id bigint references public.contas_bancarias (id) on delete restrict;
alter table public.recebimentos add column if not exists conta_bancaria_id bigint references public.contas_bancarias (id) on delete restrict;
create index if not exists vendas_conta_bancaria_idx       on public.vendas (conta_bancaria_id);
create index if not exists recebimentos_conta_bancaria_idx on public.recebimentos (conta_bancaria_id);
grant insert (conta_bancaria_id) on public.vendas to authenticated;

-- Confere se o banco existe e está ativo (devolve null quando não se aplica).
create or replace function private.banco_valido(p_id bigint)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_id is null then return null; end if;
  if not exists (select 1 from public.contas_bancarias where id = p_id and ativo) then
    raise exception 'Banco não encontrado ou desativado.';
  end if;
  return p_id;
end;
$$;
revoke all on function private.banco_valido(bigint) from public, anon;
grant execute on function private.banco_valido(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- REGISTRAR VENDA: agora guarda o banco quando o pagamento é Pix
-- (substitui a versão do v8; o resto funciona igual)
-- ---------------------------------------------------------------------
drop function if exists public.registrar_venda(jsonb, text, numeric, bigint, bigint, text, date);

create or replace function public.registrar_venda(
  p_itens              jsonb,
  p_forma_pagamento    text default 'dinheiro',
  p_desconto           numeric default 0,
  p_cliente_id         bigint default null,
  p_veiculo_id         bigint default null,
  p_observacao         text default null,
  p_vencimento         date default null,
  p_conta_bancaria_id  bigint default null
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_venda     bigint;
  v_subtotal  numeric(12,2) := 0;
  v_item      jsonb;
  v_ref       text;
  v_cliente   text;
  v_placa     text;
  v_banco     bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Você precisa estar logado.';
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

  if p_vencimento is not null and p_vencimento < current_date then
    raise exception 'O vencimento não pode ser antes de hoje.';
  end if;

  -- banco só vale para Pix
  if coalesce(p_forma_pagamento, 'dinheiro') = 'pix' then
    v_banco := private.banco_valido(p_conta_bancaria_id);
  end if;

  insert into public.vendas (cliente_id, veiculo_id, subtotal, desconto, total, forma_pagamento, observacao,
                             usuario_id, vencimento, conta_bancaria_id)
  values (p_cliente_id, p_veiculo_id, v_subtotal, coalesce(p_desconto, 0),
          v_subtotal - coalesce(p_desconto, 0), coalesce(p_forma_pagamento, 'dinheiro'),
          nullif(trim(p_observacao), ''), (select auth.uid()),
          case when coalesce(p_forma_pagamento, 'dinheiro') in ('prazo', 'boleto') then p_vencimento end,
          v_banco)
  returning id into v_venda;

  select nome into v_cliente from public.clientes where id = p_cliente_id;
  select placa into v_placa from public.veiculos where id = p_veiculo_id;
  v_ref := concat_ws(' · ', v_cliente, v_placa);

  for v_item in select * from jsonb_array_elements(p_itens) loop
    if (v_item ->> 'quantidade')::numeric <= 0 then
      raise exception 'Quantidade inválida.';
    end if;

    insert into public.venda_itens (venda_id, produto_id, quantidade, preco_unitario, custo_unitario)
    select v_venda, p.id, (v_item ->> 'quantidade')::numeric, (v_item ->> 'preco_unitario')::numeric, p.custo
      from public.produtos p
     where p.id = (v_item ->> 'produto_id')::bigint;

    if not found then
      raise exception 'Peça % não encontrada.', v_item ->> 'produto_id';
    end if;

    insert into public.movimentacoes (produto_id, tipo, quantidade, documento, cliente_fornecedor, venda_id)
    values ((v_item ->> 'produto_id')::bigint, 'saida', (v_item ->> 'quantidade')::numeric,
            'Venda #' || v_venda, nullif(v_ref, ''), v_venda);
  end loop;

  return v_venda;
end;
$$;

revoke all on function public.registrar_venda(jsonb, text, numeric, bigint, bigint, text, date, bigint) from public, anon;
grant execute on function public.registrar_venda(jsonb, text, numeric, bigint, bigint, text, date, bigint) to authenticated;

-- ---------------------------------------------------------------------
-- REGISTRAR RECEBIMENTO (contas a receber): agora guarda o banco no Pix
-- (substitui a versão do v8)
-- ---------------------------------------------------------------------
drop function if exists public.registrar_recebimento(bigint, numeric, text, date, text);

create or replace function public.registrar_recebimento(
  p_conta_id           bigint,
  p_valor              numeric,
  p_forma              text default 'dinheiro',
  p_data               date default current_date,
  p_observacao         text default null,
  p_conta_bancaria_id  bigint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta public.contas_receber%rowtype;
begin
  if not (select private.is_ativo()) then
    raise exception 'Você precisa estar logado.';
  end if;
  select * into v_conta from public.contas_receber where id = p_conta_id for update;
  if not found then raise exception 'Conta não encontrada.'; end if;
  if v_conta.status <> 'aberta' then raise exception 'Esta conta não está em aberto.'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'Informe o valor recebido.'; end if;
  if p_valor > v_conta.valor - v_conta.valor_pago then
    raise exception 'O valor é maior que o saldo em aberto (R$ %).',
      private.brl(v_conta.valor - v_conta.valor_pago);
  end if;

  insert into public.recebimentos (conta_id, valor, forma, recebido_em, observacao, usuario_id, conta_bancaria_id)
  values (p_conta_id, p_valor, coalesce(p_forma, 'dinheiro'), coalesce(p_data, current_date),
          nullif(trim(p_observacao), ''), (select auth.uid()),
          case when coalesce(p_forma, 'dinheiro') = 'pix' then private.banco_valido(p_conta_bancaria_id) end);
  perform private.recalcular_conta(p_conta_id);
end;
$$;

revoke all on function public.registrar_recebimento(bigint, numeric, text, date, text, bigint) from public, anon;
grant execute on function public.registrar_recebimento(bigint, numeric, text, date, text, bigint) to authenticated;
