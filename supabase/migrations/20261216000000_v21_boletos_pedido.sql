-- =====================================================================
--  V21 — BOLETOS DO PEDIDO DE COMPRA (parcelas com vencimento)
--  - Pedido ganha o nº da nota (numero_nota) e uma lista de boletos: 46190/1 vence 04/01, 46190/2 vence 04/02...
--  - Cada boleto é pago separado, escolhendo o banco (sai do saldo do banco, como o "Pagar pedido").
--  - Quando o último boleto é pago, o pedido fica "pago" (pago_em = data do último, valor_pago = soma).
--  - Pedido SEM boletos continua igual: "Pagar pedido" paga tudo de uma vez.
--  - O extrato do banco passa a mostrar cada boleto pago.
--  - O calendário de contas (Financeiro) usa o vencimento de cada boleto.
--  Só administrador vê e mexe (como os pedidos).
-- =====================================================================

alter table public.pedidos_compra add column if not exists numero_nota text;

create table if not exists public.pedido_parcelas (
  id                bigint generated always as identity primary key,
  pedido_id         bigint not null references public.pedidos_compra (id) on delete cascade,
  numero            integer not null check (numero between 1 and 60),
  vencimento        date not null,
  valor             numeric(12,2) not null check (valor > 0),
  pago_em           date,
  valor_pago        numeric(12,2) check (valor_pago > 0),
  conta_bancaria_id bigint references public.contas_bancarias (id) on delete restrict,
  criado_em         timestamptz not null default now(),
  constraint pedido_parcelas_numero_unico unique (pedido_id, numero),
  constraint pedido_parcelas_pagamento_completo check ((pago_em is null) = (valor_pago is null))
);
create index if not exists pedido_parcelas_abertas_idx on public.pedido_parcelas (vencimento) where pago_em is null;
create index if not exists pedido_parcelas_banco_idx   on public.pedido_parcelas (conta_bancaria_id);

alter table public.pedido_parcelas enable row level security;
revoke all on public.pedido_parcelas from anon, authenticated;
grant select, insert, update, delete on public.pedido_parcelas to authenticated;
drop policy if exists pedido_parcelas_admin on public.pedido_parcelas;
create policy pedido_parcelas_admin on public.pedido_parcelas for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- ---------------------------------------------------------------------
-- Lança (ou troca) os boletos do pedido. p_parcelas = [{"vencimento":"2027-01-04","valor":283.95}, ...]
-- Lista vazia = tira os boletos. Não deixa mudar se algum boleto já foi pago.
-- ---------------------------------------------------------------------
create or replace function public.salvar_parcelas(p_pedido_id bigint, p_numero_nota text, p_parcelas jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
  v_pago   date;
  v_p      jsonb;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem lançar boletos.';
  end if;
  select status, pago_em into v_status, v_pago from public.pedidos_compra where id = p_pedido_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v_status = 'cancelado' then raise exception 'Este pedido está cancelado.'; end if;
  if v_status = 'aberto' then raise exception 'Pedido em rascunho: marque como enviado (ou receba a mercadoria) antes de lançar os boletos.'; end if;
  if exists (select 1 from public.pedido_parcelas where pedido_id = p_pedido_id and pago_em is not null) then
    raise exception 'Já tem boleto pago neste pedido: desfaça o pagamento antes de mudar os boletos.';
  end if;
  if v_pago is not null then raise exception 'Este pedido já foi pago inteiro.'; end if;
  if jsonb_typeof(coalesce(p_parcelas, '[]'::jsonb)) <> 'array' then raise exception 'Lista de boletos inválida.'; end if;
  if jsonb_array_length(coalesce(p_parcelas, '[]'::jsonb)) > 60 then raise exception 'No máximo 60 boletos por pedido.'; end if;

  for v_p in select * from jsonb_array_elements(coalesce(p_parcelas, '[]'::jsonb)) loop
    if nullif(v_p ->> 'vencimento', '') is null then raise exception 'Informe o vencimento de todos os boletos.'; end if;
    if coalesce((v_p ->> 'valor')::numeric, 0) <= 0 then raise exception 'Informe o valor de todos os boletos.'; end if;
  end loop;

  delete from public.pedido_parcelas where pedido_id = p_pedido_id;
  insert into public.pedido_parcelas (pedido_id, numero, vencimento, valor)
  select p_pedido_id, row_number() over (order by (e ->> 'vencimento')::date, n), (e ->> 'vencimento')::date, round((e ->> 'valor')::numeric, 2)
    from jsonb_array_elements(coalesce(p_parcelas, '[]'::jsonb)) with ordinality as t(e, n);

  update public.pedidos_compra set numero_nota = nullif(btrim(p_numero_nota), '') where id = p_pedido_id;
end;
$$;

-- Paga um boleto. Quando é o último, o pedido fica pago.
create or replace function public.pagar_parcela(
  p_parcela_id         bigint,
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
  v_pedido bigint;
  v_pago   date;
  v_status text;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem pagar boletos.';
  end if;
  select pedido_id, pago_em into v_pedido, v_pago from public.pedido_parcelas where id = p_parcela_id for update;
  if not found then raise exception 'Boleto não encontrado.'; end if;
  select status into v_status from public.pedidos_compra where id = v_pedido for update;
  if v_status = 'cancelado' then raise exception 'Este pedido está cancelado.'; end if;
  if v_pago is not null then raise exception 'Este boleto já foi pago.'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'Informe o valor pago.'; end if;
  if p_conta_bancaria_id is null then raise exception 'Escolha o banco de onde saiu o dinheiro.'; end if;

  update public.pedido_parcelas
     set pago_em = coalesce(p_data, current_date),
         valor_pago = round(p_valor, 2),
         conta_bancaria_id = private.banco_valido(p_conta_bancaria_id)
   where id = p_parcela_id;

  if not exists (select 1 from public.pedido_parcelas where pedido_id = v_pedido and pago_em is null) then
    -- pago_conta_bancaria_id fica vazio: o dinheiro já saiu do banco boleto por boleto
    update public.pedidos_compra
       set pago_em = (select max(pago_em) from public.pedido_parcelas where pedido_id = v_pedido),
           valor_pago = (select sum(valor_pago) from public.pedido_parcelas where pedido_id = v_pedido),
           pago_conta_bancaria_id = null
     where id = v_pedido;
  end if;
end;
$$;

-- Desfaz o pagamento de um boleto lançado errado: o valor volta para o banco e o pedido volta a "a pagar".
create or replace function public.desfazer_pagamento_parcela(p_parcela_id bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pedido bigint;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem desfazer pagamentos.';
  end if;
  update public.pedido_parcelas set pago_em = null, valor_pago = null, conta_bancaria_id = null
   where id = p_parcela_id and pago_em is not null
  returning pedido_id into v_pedido;
  if not found then raise exception 'Este boleto não está pago.'; end if;
  update public.pedidos_compra set pago_em = null, valor_pago = null, pago_conta_bancaria_id = null where id = v_pedido;
end;
$$;

-- "Pagar pedido" inteiro só para pedido sem boletos (com boletos, paga boleto por boleto)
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
  if exists (select 1 from public.pedido_parcelas where pedido_id = p_pedido_id) then
    raise exception 'Este pedido tem boletos: pague cada boleto na lista de boletos do pedido.';
  end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'Informe o valor pago.'; end if;
  if p_conta_bancaria_id is null then raise exception 'Escolha o banco de onde saiu o dinheiro.'; end if;

  update public.pedidos_compra
     set pago_em = coalesce(p_data, current_date),
         valor_pago = round(p_valor, 2),
         pago_conta_bancaria_id = private.banco_valido(p_conta_bancaria_id)
   where id = p_pedido_id;
end;
$$;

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
  if exists (select 1 from public.pedido_parcelas where pedido_id = p_pedido_id) then
    raise exception 'Este pedido foi pago por boletos: desfaça o pagamento do boleto na lista de boletos.';
  end if;
  update public.pedidos_compra set pago_em = null, valor_pago = null, pago_conta_bancaria_id = null
   where id = p_pedido_id and pago_em is not null;
  if not found then raise exception 'Este pedido não está pago.'; end if;
end;
$$;

revoke all on function public.salvar_parcelas(bigint, text, jsonb) from public, anon;
revoke all on function public.pagar_parcela(bigint, bigint, numeric, date) from public, anon;
revoke all on function public.desfazer_pagamento_parcela(bigint) from public, anon;
grant execute on function public.salvar_parcelas(bigint, text, jsonb) to authenticated;
grant execute on function public.pagar_parcela(bigint, bigint, numeric, date) to authenticated;
grant execute on function public.desfazer_pagamento_parcela(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- EXTRATO: agora com cada boleto pago (o resto igual ao v12)
-- ---------------------------------------------------------------------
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
    from public.lancamentos_bancarios l
  union all
  select 'boleto', pp.id, pp.conta_bancaria_id, pp.pago_em, -pp.valor_pago,
         'Boleto ' || coalesce(p.numero_nota || '/', 'pedido #' || p.id || ' parcela ') || pp.numero
           || coalesce(' · ' || f.nome, '')
    from public.pedido_parcelas pp
    join public.pedidos_compra p on p.id = pp.pedido_id
    left join public.fornecedores f on f.id = p.fornecedor_id
   where pp.pago_em is not null and pp.conta_bancaria_id is not null;

revoke all on public.extrato_bancario from anon;
grant select on public.extrato_bancario to authenticated;

-- ---------------------------------------------------------------------
-- Alterações: pagamento e mudança de boleto aparecem no histórico (v16)
-- ---------------------------------------------------------------------
create or replace function private.auditar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_antes  jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_depois jsonb := case when tg_op = 'UPDATE' then to_jsonb(new) end;
  v_linha  jsonb := coalesce(v_depois, v_antes);
  v_desc   text;
  v_col    text;
begin
  v_desc := case tg_table_name
    when 'produtos' then concat_ws(' · ', v_linha ->> 'codigo', v_linha ->> 'descricao')
    when 'pedido_parcelas' then 'Pedido #' || (v_linha ->> 'pedido_id') || ' · boleto ' || (v_linha ->> 'numero')
    else coalesce(v_linha ->> 'nome', v_linha ->> 'email')
  end;

  if tg_op = 'DELETE' then
    insert into public.auditoria (tabela, registro_id, descricao, campo, valor_antigo, usuario_id)
    values (tg_table_name, v_antes ->> 'id', v_desc, '(excluído)', v_desc, (select auth.uid()));
    return old;
  end if;

  foreach v_col in array tg_argv loop
    if (v_antes -> v_col) is distinct from (v_depois -> v_col) then
      insert into public.auditoria (tabela, registro_id, descricao, campo, valor_antigo, valor_novo, usuario_id)
      values (tg_table_name, v_depois ->> 'id', v_desc, v_col, v_antes ->> v_col, v_depois ->> v_col, (select auth.uid()));
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function private.auditar() from public, anon, authenticated;

drop trigger if exists pedido_parcelas_auditoria on public.pedido_parcelas;
create trigger pedido_parcelas_auditoria after update on public.pedido_parcelas
  for each row execute function private.auditar('vencimento', 'valor', 'pago_em', 'valor_pago', 'conta_bancaria_id');
