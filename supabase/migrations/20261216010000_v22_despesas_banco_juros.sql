-- =====================================================================
--  V22 — DESPESA PAGA PELO BANCO, COM JUROS
--  - Pagar uma despesa (fixa ou variável): escolhe o banco (ou dinheiro, sem banco), a data e os juros/multa.
--    O valor + juros sai do saldo do banco e aparece no extrato. Despesas pagas antes continuam como estavam.
--  - despesas.juros: juros/multa pagos além do valor da despesa (entram no total das despesas e no lucro).
--  - Extrato: despesas pagas pelo banco; boleto pago com juros mostra o juros na descrição.
--  - Alterações: mudança de valor, pagamento e exclusão de despesa ficam no histórico.
-- =====================================================================

alter table public.despesas add column if not exists pago_conta_bancaria_id bigint
  references public.contas_bancarias (id) on delete restrict;
alter table public.despesas add column if not exists juros numeric(12,2) not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'despesas_juros_valido') then
    alter table public.despesas add constraint despesas_juros_valido check (juros >= 0);
  end if;
end $$;
create index if not exists despesas_pago_banco_idx on public.despesas (pago_conta_bancaria_id);

-- Paga (ou corrige o pagamento de) uma despesa. p_conta_bancaria_id vazio = pago em dinheiro (não mexe em banco).
create or replace function public.pagar_despesa(
  p_despesa_id         bigint,
  p_conta_bancaria_id  bigint,
  p_data               date default current_date,
  p_juros              numeric default 0
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem pagar despesas.';
  end if;
  if coalesce(p_juros, 0) < 0 then raise exception 'Juros não pode ser negativo.'; end if;
  update public.despesas
     set pago = true,
         pago_em = coalesce(p_data, current_date),
         pago_conta_bancaria_id = private.banco_valido(p_conta_bancaria_id),
         juros = round(coalesce(p_juros, 0), 2)
   where id = p_despesa_id;
  if not found then raise exception 'Despesa não encontrada.'; end if;
end;
$$;

-- Desfaz o pagamento: volta a "a pagar" e o valor volta para o banco.
create or replace function public.desfazer_pagamento_despesa(p_despesa_id bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem desfazer pagamentos.';
  end if;
  update public.despesas set pago = false, pago_em = null, pago_conta_bancaria_id = null, juros = 0
   where id = p_despesa_id and pago;
  if not found then raise exception 'Esta despesa não está paga.'; end if;
end;
$$;

revoke all on function public.pagar_despesa(bigint, bigint, date, numeric) from public, anon;
revoke all on function public.desfazer_pagamento_despesa(bigint) from public, anon;
grant execute on function public.pagar_despesa(bigint, bigint, date, numeric) to authenticated;
grant execute on function public.desfazer_pagamento_despesa(bigint) to authenticated;

-- "R$ 1.234,56" dentro do texto do extrato
create or replace function private.reais(v numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'R$ ' || translate(to_char(round(v, 2), 'FM999,999,990.00'), ',.', '.,')
$$;
grant execute on function private.reais(numeric) to authenticated;

-- ---------------------------------------------------------------------
-- EXTRATO: + despesas pagas pelo banco; boleto mostra juros/desconto (o resto igual ao v21)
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
           || case when pp.valor_pago > pp.valor then ' (juros ' || private.reais(pp.valor_pago - pp.valor) || ')'
                   when pp.valor_pago < pp.valor then ' (desconto ' || private.reais(pp.valor - pp.valor_pago) || ')'
                   else '' end
    from public.pedido_parcelas pp
    join public.pedidos_compra p on p.id = pp.pedido_id
    left join public.fornecedores f on f.id = p.fornecedor_id
   where pp.pago_em is not null and pp.conta_bancaria_id is not null
  union all
  select 'despesa', d.id, d.pago_conta_bancaria_id, d.pago_em, -(d.valor + d.juros),
         'Despesa · ' || d.descricao || case when d.juros > 0 then ' (juros ' || private.reais(d.juros) || ')' else '' end
    from public.despesas d
   where d.pago and d.pago_em is not null and d.pago_conta_bancaria_id is not null;

revoke all on public.extrato_bancario from anon;
grant select on public.extrato_bancario to authenticated;

-- ---------------------------------------------------------------------
-- Alterações: despesas entram no histórico (v16)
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
    when 'despesas' then concat_ws(' · ', v_linha ->> 'descricao', to_char((v_linha ->> 'data')::date, 'DD/MM/YYYY'))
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

drop trigger if exists despesas_auditoria on public.despesas;
create trigger despesas_auditoria after update or delete on public.despesas
  for each row execute function private.auditar('valor', 'data', 'pago_em', 'juros', 'pago_conta_bancaria_id');
