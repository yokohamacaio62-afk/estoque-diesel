-- =====================================================================
--  ESTOQUE DIESEL — ATUALIZAÇÃO V12: SALDO e EXTRATO dos bancos
--  - Saldo inicial de cada banco (o que tinha na conta no dia em que começou a usar).
--  - Pagar pedido de compra: escolhe o banco e o valor sai do saldo.
--  - Lançamentos avulsos (tarifa, depósito, transferência, outros pagamentos).
--  - Extrato = Pix de vendas + Pix de contas a receber − pedidos pagos ± lançamentos.
--  Rode depois do v11. Cole tudo no SQL Editor e clique em Run.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

-- 1) Saldo inicial de cada banco
alter table public.contas_bancarias add column if not exists saldo_inicial    numeric(12,2) not null default 0;
alter table public.contas_bancarias add column if not exists saldo_inicial_em date not null default current_date;

-- 2) Pagamento do pedido de compra (sai do banco escolhido)
alter table public.pedidos_compra add column if not exists pago_em                date;
alter table public.pedidos_compra add column if not exists valor_pago             numeric(12,2);
alter table public.pedidos_compra add column if not exists pago_conta_bancaria_id bigint
  references public.contas_bancarias (id) on delete restrict;
create index if not exists pedidos_pago_banco_idx on public.pedidos_compra (pago_conta_bancaria_id);

-- Paga o pedido: só administrador. O valor sai do banco escolhido.
create or replace function public.pagar_pedido(
  p_pedido_id          bigint,
  p_conta_bancaria_id  bigint,
  p_valor              numeric,
  p_data               date default current_date
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
  v_pago   date;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem pagar pedidos.';
  end if;
  select status, pago_em into v_status, v_pago from public.pedidos_compra where id = p_pedido_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v_status = 'cancelado' then raise exception 'Este pedido está cancelado.'; end if;
  if v_pago is not null then raise exception 'Este pedido já foi pago.'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'Informe o valor pago.'; end if;
  if p_conta_bancaria_id is null then raise exception 'Escolha o banco de onde saiu o dinheiro.'; end if;

  update public.pedidos_compra
     set pago_em = coalesce(p_data, current_date),
         valor_pago = round(p_valor, 2),
         pago_conta_bancaria_id = private.banco_valido(p_conta_bancaria_id)
   where id = p_pedido_id;
end;
$$;

-- Desfaz o pagamento lançado errado (só administrador): o valor volta para o banco.
create or replace function public.desfazer_pagamento_pedido(p_pedido_id bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem desfazer pagamentos.';
  end if;
  update public.pedidos_compra set pago_em = null, valor_pago = null, pago_conta_bancaria_id = null
   where id = p_pedido_id and pago_em is not null;
  if not found then raise exception 'Este pedido não está pago.'; end if;
end;
$$;

revoke all on function public.pagar_pedido(bigint, bigint, numeric, date) from public, anon;
revoke all on function public.desfazer_pagamento_pedido(bigint) from public, anon;
grant execute on function public.pagar_pedido(bigint, bigint, numeric, date) to authenticated;
grant execute on function public.desfazer_pagamento_pedido(bigint) to authenticated;

-- 3) Lançamentos avulsos no banco (só administrador)
create table if not exists public.lancamentos_bancarios (
  id                 bigint generated always as identity primary key,
  conta_bancaria_id  bigint not null references public.contas_bancarias (id) on delete restrict,
  tipo               text not null check (tipo in ('entrada', 'saida')),
  valor              numeric(12,2) not null check (valor > 0),
  descricao          text not null,
  data               date not null default current_date,
  usuario_id         uuid references public.perfis (id) on delete set null default auth.uid(),
  criado_em          timestamptz not null default now()
);
create index if not exists lancamentos_banco_idx   on public.lancamentos_bancarios (conta_bancaria_id, data);
create index if not exists lancamentos_usuario_idx on public.lancamentos_bancarios (usuario_id);

alter table public.lancamentos_bancarios enable row level security;
revoke all on public.lancamentos_bancarios from anon, authenticated;
grant select, insert, delete on public.lancamentos_bancarios to authenticated;
drop policy if exists lancamentos_admin on public.lancamentos_bancarios;
create policy lancamentos_admin on public.lancamentos_bancarios for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- 4) EXTRATO de todos os bancos (as regras de acesso de cada tabela continuam valendo)
--    valor > 0 = entrou no banco · valor < 0 = saiu do banco
create or replace view public.extrato_bancario
with (security_invoker = true) as
  select 'venda'::text as origem, v.id as origem_id, v.conta_bancaria_id,
         (v.criado_em at time zone 'America/Sao_Paulo')::date as data,
         v.total as valor,
         'Venda #' || v.id || coalesce(' · ' || c.nome, '') as descricao
    from public.vendas v
    left join public.clientes c on c.id = v.cliente_id
   where v.forma_pagamento = 'pix' and v.status = 'concluida' and v.conta_bancaria_id is not null
  union all
  select 'recebimento', r.id, r.conta_bancaria_id, r.recebido_em, r.valor,
         'Recebimento da venda #' || cr.venda_id || coalesce(' · ' || c.nome, '')
    from public.recebimentos r
    join public.contas_receber cr on cr.id = r.conta_id
    left join public.clientes c on c.id = cr.cliente_id
   where r.conta_bancaria_id is not null
  union all
  select 'pedido', p.id, p.pago_conta_bancaria_id, p.pago_em, -p.valor_pago,
         'Pedido de compra #' || p.id || coalesce(' · ' || f.nome, '')
    from public.pedidos_compra p
    left join public.fornecedores f on f.id = p.fornecedor_id
   where p.pago_em is not null and p.pago_conta_bancaria_id is not null
  union all
  select 'lancamento', l.id, l.conta_bancaria_id, l.data,
         case when l.tipo = 'entrada' then l.valor else -l.valor end,
         l.descricao
    from public.lancamentos_bancarios l;

revoke all on public.extrato_bancario from anon;
grant select on public.extrato_bancario to authenticated;
