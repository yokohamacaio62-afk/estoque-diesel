-- =====================================================================
--  ESTOQUE DIESEL — ATUALIZAÇÃO V14: MODO OFFLINE
--  Quando a internet cai, o sistema guarda vendas, orçamentos e clientes novos
--  no computador e envia quando ela volta. Este arquivo prepara o banco para isso:
--   - id_offline: um código único gerado no computador. Se o envio for repetido
--     (a internet caiu no meio), o banco reconhece e NÃO duplica.
--   - registrar_venda passa a aceitar a data/hora em que a venda foi feita sem
--     internet (até 7 dias atrás), para a venda cair no dia certo nos relatórios.
--  Rode depois do v12. Cole tudo no SQL Editor e clique em Run.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

-- 1) Código do modo offline em cada tabela que pode receber dados guardados
alter table public.vendas   add column if not exists id_offline uuid;
alter table public.clientes add column if not exists id_offline uuid;
alter table public.veiculos add column if not exists id_offline uuid;
alter table public.cotacoes add column if not exists id_offline uuid;

create unique index if not exists vendas_id_offline_uni   on public.vendas   (id_offline);
create unique index if not exists clientes_id_offline_uni on public.clientes (id_offline);
create unique index if not exists veiculos_id_offline_uni on public.veiculos (id_offline);
create unique index if not exists cotacoes_id_offline_uni on public.cotacoes (id_offline);

-- vendas tem permissão por coluna: libera gravar o código (a data continua protegida)
grant insert (id_offline) on public.vendas to authenticated;

-- 2) Acha a venda que já chegou com aquele código (para não duplicar)
create or replace function private.venda_por_id_offline(p_id_offline uuid)
returns bigint
language sql stable security definer set search_path = ''
as $$
  select id from public.vendas where id_offline = p_id_offline;
$$;
revoke all on function private.venda_por_id_offline(uuid) from public, anon, authenticated;
grant execute on function private.venda_por_id_offline(uuid) to authenticated;

-- 3) Coloca a venda (e a baixa do estoque) no dia/hora em que foi feita sem internet.
--    Só para a venda que o próprio usuário acabou de registrar, e só até 7 dias atrás.
create or replace function private.datar_venda_offline(p_venda bigint, p_feito_em timestamptz)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_quando text := to_char(p_feito_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI');
begin
  if p_feito_em is null then return; end if;
  if not exists (
    select 1 from public.vendas
     where id = p_venda and usuario_id = (select auth.uid()) and criado_em > now() - interval '5 minutes'
  ) then
    return;
  end if;
  if p_feito_em between now() - interval '7 days' and now() + interval '10 minutes' then
    update public.vendas set criado_em = p_feito_em,
           observacao = concat_ws(' · ', observacao, 'feita sem internet em ' || v_quando)
     where id = p_venda;
    update public.movimentacoes set criado_em = p_feito_em where venda_id = p_venda;
  else
    -- muito antiga: fica com a data do envio, mas anota quando foi feita
    update public.vendas set observacao = concat_ws(' · ', observacao, 'feita sem internet em ' || v_quando)
     where id = p_venda;
  end if;
end;
$$;
revoke all on function private.datar_venda_offline(bigint, timestamptz) from public, anon, authenticated;
grant execute on function private.datar_venda_offline(bigint, timestamptz) to authenticated;

-- 4) REGISTRAR VENDA (substitui a versão do v11): + p_id_offline e p_feito_em
drop function if exists public.registrar_venda(jsonb, text, numeric, bigint, bigint, text, date, bigint);

create or replace function public.registrar_venda(
  p_itens              jsonb,
  p_forma_pagamento    text default 'dinheiro',
  p_desconto           numeric default 0,
  p_cliente_id         bigint default null,
  p_veiculo_id         bigint default null,
  p_observacao         text default null,
  p_vencimento         date default null,
  p_conta_bancaria_id  bigint default null,
  p_id_offline         uuid default null,
  p_feito_em           timestamptz default null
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

  if p_feito_em is not null then
    perform private.datar_venda_offline(v_venda, p_feito_em);
  end if;

  return v_venda;
end;
$$;

revoke all on function public.registrar_venda(jsonb, text, numeric, bigint, bigint, text, date, bigint, uuid, timestamptz) from public, anon;
grant execute on function public.registrar_venda(jsonb, text, numeric, bigint, bigint, text, date, bigint, uuid, timestamptz) to authenticated;
