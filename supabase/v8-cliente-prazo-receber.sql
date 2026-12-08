-- =====================================================================
--  ESTOQUE DIESEL — ATUALIZAÇÃO V8: dados do cliente, vendedor responsável,
--  venda a prazo e CONTAS A RECEBER
--  Rode depois do v7. Cole tudo no SQL Editor e clique em Run.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

-- Formata valor em reais para as mensagens de erro: 1234.5 -> 1.234,50
create or replace function private.brl(p numeric)
returns text
language sql immutable
set search_path = ''
as $$
  select translate(to_char(coalesce(p, 0), 'FM999,999,990.00'), ',.', '.,');
$$;

-- ---------------------------------------------------------------------
-- 1) CLIENTE: inscrição estadual, país, contato, vendedor e crédito
-- ---------------------------------------------------------------------
alter table public.clientes add column if not exists ie             text;     -- inscrição estadual ("ISENTO" se não tiver)
alter table public.clientes add column if not exists pais           text not null default 'Brasil';
alter table public.clientes add column if not exists contato        text;     -- pessoa de contato na empresa
alter table public.clientes add column if not exists vendedor_id    uuid references public.perfis (id) on delete set null;
alter table public.clientes add column if not exists prazo_liberado boolean not null default false;
alter table public.clientes add column if not exists prazo_dias     integer not null default 30;
alter table public.clientes add column if not exists limite_credito numeric(12,2);  -- vazio = sem limite

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clientes_prazo_dias_valido') then
    alter table public.clientes add constraint clientes_prazo_dias_valido check (prazo_dias between 0 and 365);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'clientes_limite_positivo') then
    alter table public.clientes add constraint clientes_limite_positivo check (limite_credito is null or limite_credito >= 0);
  end if;
end $$;

create index if not exists clientes_vendedor_idx on public.clientes (vendedor_id);

-- Só administrador libera venda a prazo, muda o prazo ou o limite de crédito.
create or replace function private.proteger_credito_cliente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select private.is_admin()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.prazo_liberado or new.limite_credito is not null or new.prazo_dias <> 30 then
      raise exception 'Só administradores liberam venda a prazo e definem prazo e limite de crédito.';
    end if;
  elsif new.prazo_liberado is distinct from old.prazo_liberado
     or new.prazo_dias     is distinct from old.prazo_dias
     or new.limite_credito is distinct from old.limite_credito then
    raise exception 'Só administradores liberam venda a prazo e definem prazo e limite de crédito.';
  end if;
  return new;
end;
$$;
revoke all on function private.proteger_credito_cliente() from public, anon, authenticated;

drop trigger if exists clientes_proteger_credito on public.clientes;
create trigger clientes_proteger_credito
  before insert or update on public.clientes
  for each row execute function private.proteger_credito_cliente();

-- ---------------------------------------------------------------------
-- 2) CONTAS A RECEBER e RECEBIMENTOS (pagamentos, inclusive parciais)
-- ---------------------------------------------------------------------
alter table public.vendas add column if not exists vencimento date;   -- só para venda a prazo / boleto
grant insert (vencimento) on public.vendas to authenticated;

create table if not exists public.contas_receber (
  id           bigint generated always as identity primary key,
  venda_id     bigint not null unique references public.vendas (id) on delete cascade,
  cliente_id   bigint references public.clientes (id) on delete set null,
  valor        numeric(12,2) not null check (valor > 0),
  valor_pago   numeric(12,2) not null default 0 check (valor_pago >= 0),
  vencimento   date not null,
  status       text not null default 'aberta' check (status in ('aberta', 'paga', 'cancelada')),
  pago_em      timestamptz,
  criado_em    timestamptz not null default now()
);
create index if not exists contas_receber_cliente_idx    on public.contas_receber (cliente_id);
create index if not exists contas_receber_vencimento_idx on public.contas_receber (vencimento) where status = 'aberta';

create table if not exists public.recebimentos (
  id           bigint generated always as identity primary key,
  conta_id     bigint not null references public.contas_receber (id) on delete cascade,
  valor        numeric(12,2) not null check (valor > 0),
  forma        text not null default 'dinheiro'
               check (forma in ('dinheiro', 'pix', 'debito', 'credito', 'boleto', 'transferencia', 'cheque')),
  recebido_em  date not null default current_date,
  observacao   text,
  usuario_id   uuid references public.perfis (id) on delete set null,
  criado_em    timestamptz not null default now()
);
create index if not exists recebimentos_conta_idx on public.recebimentos (conta_id);
create index if not exists recebimentos_usuario_idx on public.recebimentos (usuario_id);

-- Todos os ativos consultam. Ninguém grava direto: só pelas funções abaixo.
alter table public.contas_receber enable row level security;
alter table public.recebimentos   enable row level security;
revoke all on public.contas_receber, public.recebimentos from anon, authenticated;
grant select on public.contas_receber, public.recebimentos to authenticated;

drop policy if exists contas_receber_ver on public.contas_receber;
create policy contas_receber_ver on public.contas_receber
  for select to authenticated using ((select private.is_ativo()));
drop policy if exists recebimentos_ver on public.recebimentos;
create policy recebimentos_ver on public.recebimentos
  for select to authenticated using ((select private.is_ativo()));

-- Quando uma venda a prazo ou boleto é registrada: confere a liberação e o limite
-- do cliente e cria a conta a receber. Se não puder, a venda inteira é desfeita.
create or replace function private.criar_conta_receber()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cli        public.clientes%rowtype;
  v_em_aberto  numeric(12,2);
begin
  if new.forma_pagamento not in ('prazo', 'boleto') or new.total <= 0 then
    return new;
  end if;
  if new.cliente_id is null then
    raise exception 'Para venda a prazo ou boleto, escolha o cliente.';
  end if;

  select * into v_cli from public.clientes where id = new.cliente_id;
  if not v_cli.prazo_liberado then
    raise exception 'O cliente % não está liberado para comprar a prazo. Peça a um administrador.', v_cli.nome;
  end if;

  if v_cli.limite_credito is not null then
    select coalesce(sum(valor - valor_pago), 0) into v_em_aberto
      from public.contas_receber
     where cliente_id = new.cliente_id and status = 'aberta';
    if v_em_aberto + new.total > v_cli.limite_credito then
      raise exception 'Limite de crédito estourado: o cliente já deve R$ % e o limite é R$ %.',
        private.brl(v_em_aberto), private.brl(v_cli.limite_credito);
    end if;
  end if;

  insert into public.contas_receber (venda_id, cliente_id, valor, vencimento)
  values (new.id, new.cliente_id, new.total,
          coalesce(new.vencimento, current_date + v_cli.prazo_dias));
  return new;
end;
$$;
revoke all on function private.criar_conta_receber() from public, anon, authenticated;

drop trigger if exists vendas_criar_conta_receber on public.vendas;
create trigger vendas_criar_conta_receber
  after insert on public.vendas
  for each row execute function private.criar_conta_receber();

-- Venda cancelada: a conta a receber também é cancelada.
create or replace function private.cancelar_conta_receber()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'cancelada' and old.status <> 'cancelada' then
    update public.contas_receber set status = 'cancelada' where venda_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function private.cancelar_conta_receber() from public, anon, authenticated;

drop trigger if exists vendas_cancelar_conta_receber on public.vendas;
create trigger vendas_cancelar_conta_receber
  after update of status on public.vendas
  for each row execute function private.cancelar_conta_receber();

-- Recalcula quanto já foi pago e se a conta está quitada.
create or replace function private.recalcular_conta(p_conta bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.contas_receber c
     set valor_pago = r.total,
         status = case when c.status = 'cancelada' then 'cancelada'
                       when r.total >= c.valor then 'paga' else 'aberta' end,
         pago_em = case when r.total >= c.valor then coalesce(r.ultimo::timestamptz, now()) else null end
    from (select coalesce(sum(valor), 0) as total, max(recebido_em) as ultimo
            from public.recebimentos where conta_id = p_conta) r
   where c.id = p_conta;
$$;
revoke all on function private.recalcular_conta(bigint) from public, anon, authenticated;

-- Registra um pagamento (total ou parcial). Qualquer funcionário ativo pode receber.
create or replace function public.registrar_recebimento(
  p_conta_id    bigint,
  p_valor       numeric,
  p_forma       text default 'dinheiro',
  p_data        date default current_date,
  p_observacao  text default null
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

  insert into public.recebimentos (conta_id, valor, forma, recebido_em, observacao, usuario_id)
  values (p_conta_id, p_valor, coalesce(p_forma, 'dinheiro'), coalesce(p_data, current_date),
          nullif(trim(p_observacao), ''), (select auth.uid()));
  perform private.recalcular_conta(p_conta_id);
end;
$$;

-- Desfaz um recebimento lançado errado (só administrador).
create or replace function public.estornar_recebimento(p_recebimento_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta bigint;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem desfazer um recebimento.';
  end if;
  delete from public.recebimentos where id = p_recebimento_id returning conta_id into v_conta;
  if v_conta is null then raise exception 'Recebimento não encontrado.'; end if;
  perform private.recalcular_conta(v_conta);
end;
$$;

-- Muda o vencimento de uma conta em aberto (só administrador).
create or replace function public.alterar_vencimento(p_conta_id bigint, p_vencimento date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem mudar o vencimento.';
  end if;
  if p_vencimento is null then raise exception 'Informe a data.'; end if;
  update public.contas_receber set vencimento = p_vencimento where id = p_conta_id and status = 'aberta';
  if not found then raise exception 'Conta não encontrada ou já quitada.'; end if;
end;
$$;

revoke all on function public.registrar_recebimento(bigint, numeric, text, date, text) from public, anon;
revoke all on function public.estornar_recebimento(bigint) from public, anon;
revoke all on function public.alterar_vencimento(bigint, date) from public, anon;
grant execute on function public.registrar_recebimento(bigint, numeric, text, date, text) to authenticated;
grant execute on function public.estornar_recebimento(bigint) to authenticated;
grant execute on function public.alterar_vencimento(bigint, date) to authenticated;

-- ---------------------------------------------------------------------
-- 3) REGISTRAR VENDA: agora aceita a data de vencimento (venda a prazo)
--    (substitui a versão do v2; o resto funciona igual)
-- ---------------------------------------------------------------------
drop function if exists public.registrar_venda(jsonb, text, numeric, bigint, bigint, text);

create or replace function public.registrar_venda(
  p_itens            jsonb,
  p_forma_pagamento  text default 'dinheiro',
  p_desconto         numeric default 0,
  p_cliente_id       bigint default null,
  p_veiculo_id       bigint default null,
  p_observacao       text default null,
  p_vencimento       date default null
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

  insert into public.vendas (cliente_id, veiculo_id, subtotal, desconto, total, forma_pagamento, observacao, usuario_id, vencimento)
  values (p_cliente_id, p_veiculo_id, v_subtotal, coalesce(p_desconto, 0),
          v_subtotal - coalesce(p_desconto, 0), coalesce(p_forma_pagamento, 'dinheiro'),
          nullif(trim(p_observacao), ''), (select auth.uid()),
          case when coalesce(p_forma_pagamento, 'dinheiro') in ('prazo', 'boleto') then p_vencimento end)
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

revoke all on function public.registrar_venda(jsonb, text, numeric, bigint, bigint, text, date) from public, anon;
grant execute on function public.registrar_venda(jsonb, text, numeric, bigint, bigint, text, date) to authenticated;

-- ---------------------------------------------------------------------
-- 4) VENDAS A PRAZO ANTIGAS: cria a conta a receber das que já existiam
--    (vencimento = data da venda + prazo do cliente)
-- ---------------------------------------------------------------------
insert into public.contas_receber (venda_id, cliente_id, valor, vencimento)
select v.id, v.cliente_id, v.total,
       (v.criado_em at time zone 'America/Sao_Paulo')::date + coalesce(c.prazo_dias, 30)
  from public.vendas v
  left join public.clientes c on c.id = v.cliente_id
 where v.forma_pagamento in ('prazo', 'boleto')
   and v.status = 'concluida'
   and v.total > 0
   and not exists (select 1 from public.contas_receber r where r.venda_id = v.id);
