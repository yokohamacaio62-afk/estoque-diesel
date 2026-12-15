-- =====================================================================
--  V18 — PEDIDOS DE COMPRA: marcador (urgente / aguardando complemento / produtos em falta)
--        e IMPOSTO + NCM no recebimento da mercadoria
--
--  1) pedidos_compra.marcador + marcador_data: aparece embaixo do fornecedor, com cor
--       urgente = vermelho · aguardando_complemento = azul · em_falta = amarelo
--     Um por vez; a data é a que a pessoa escolhe (ex.: precisa chegar até / previsão).
--  2) pedido_itens.imposto_pct: imposto da nota (IPI, ST…) em % por peça.
--     No recebimento, o custo que entra no estoque = custo da NF × (1 + imposto/100).
--  3) receber_pedido() aceita "imposto_pct" e "ncm" em cada item:
--     o NCM informado é gravado na peça (8 números, com ou sem pontos).
-- =====================================================================

alter table public.pedidos_compra add column if not exists marcador text;
alter table public.pedidos_compra add column if not exists marcador_data date;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pedidos_compra_marcador_valido') then
    alter table public.pedidos_compra add constraint pedidos_compra_marcador_valido
      check (marcador is null or marcador in ('urgente', 'aguardando_complemento', 'em_falta'));
  end if;
end $$;

alter table public.pedido_itens add column if not exists imposto_pct numeric(6,2) not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pedido_itens_imposto_valido') then
    alter table public.pedido_itens add constraint pedido_itens_imposto_valido
      check (imposto_pct >= 0 and imposto_pct <= 100);
  end if;
end $$;

-- RECEBER PEDIDO: igual ao da v2, mais imposto (% por peça) e NCM
create or replace function public.receber_pedido(p_pedido_id bigint, p_itens jsonb, p_nota text default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status     text;
  v_fornecedor text;
  v_item       jsonb;
  v_produto    bigint;
  v_qtd        numeric(12,2);
  v_custo      numeric(12,2);
  v_imposto    numeric(6,2);
  v_custo_final numeric(12,2);
  v_ncm        text;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem receber pedidos.';
  end if;

  select pc.status, f.nome into v_status, v_fornecedor
    from public.pedidos_compra pc
    left join public.fornecedores f on f.id = pc.fornecedor_id
   where pc.id = p_pedido_id
   for update of pc;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v_status in ('recebido', 'cancelado') then raise exception 'Este pedido já está %.', v_status; end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    v_qtd     := coalesce((v_item ->> 'quantidade_recebida')::numeric, 0);
    v_custo   := (v_item ->> 'custo_unitario')::numeric;
    v_imposto := coalesce(nullif(v_item ->> 'imposto_pct', '')::numeric, 0);
    v_ncm     := nullif(regexp_replace(coalesce(v_item ->> 'ncm', ''), '[^0-9]', '', 'g'), '');

    if v_imposto < 0 or v_imposto > 100 then
      raise exception 'Imposto inválido (% %%): use de 0 a 100.', v_imposto;
    end if;
    if v_ncm is not null and length(v_ncm) <> 8 then
      raise exception 'NCM inválido (%): são 8 números, ex.: 8421.23.00.', v_item ->> 'ncm';
    end if;

    update public.pedido_itens
       set quantidade_recebida = v_qtd,
           custo_unitario = coalesce(v_custo, custo_unitario),
           imposto_pct = v_imposto
     where id = (v_item ->> 'item_id')::bigint and pedido_id = p_pedido_id
     returning produto_id, custo_unitario into v_produto, v_custo;

    -- custo que entra no estoque já com o imposto
    v_custo_final := case when v_custo is null then null else round(v_custo * (1 + v_imposto / 100), 2) end;

    if v_produto is not null and v_ncm is not null then
      update public.produtos set ncm = v_ncm where id = v_produto and ncm is distinct from v_ncm;
    end if;

    if v_produto is not null and v_qtd > 0 then
      insert into public.movimentacoes (produto_id, tipo, quantidade, custo_unitario, documento, cliente_fornecedor, pedido_id)
      values (v_produto, 'entrada', v_qtd, v_custo_final,
              coalesce(nullif(trim(p_nota), ''), 'Pedido #' || p_pedido_id), v_fornecedor, p_pedido_id);
    end if;
  end loop;

  update public.pedidos_compra set status = 'recebido', recebido_em = now() where id = p_pedido_id;
end;
$$;

revoke all on function public.receber_pedido(bigint, jsonb, text) from public, anon;
grant execute on function public.receber_pedido(bigint, jsonb, text) to authenticated;
