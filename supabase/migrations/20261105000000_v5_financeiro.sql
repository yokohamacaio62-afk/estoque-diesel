-- =====================================================================
--  ESTOQUE DIESEL — ATUALIZAÇÃO V5: financeiro (despesas da loja)
--  Rode depois do v4. Cole tudo no SQL Editor e clique em Run.
--  Só administradores veem e lançam despesas.
-- =====================================================================

-- Categorias de despesa (você pode criar as suas pelo sistema)
create table if not exists public.despesa_categorias (
  id     bigint generated always as identity primary key,
  nome   text not null unique,
  ordem  integer not null default 100,
  ativo  boolean not null default true
);
insert into public.despesa_categorias (nome, ordem) values
  ('Salários e funcionários', 1), ('Encargos (INSS, FGTS)', 2), ('Pró-labore', 3), ('Aluguel', 4),
  ('Energia elétrica', 5), ('Água', 6), ('Internet e telefone', 7), ('Impostos', 8), ('Contador', 9),
  ('Sistemas e assinaturas', 10), ('Frete e combustível', 11), ('Manutenção', 12), ('Taxas de cartão', 13),
  ('Material de escritório e limpeza', 14), ('Outros', 99)
on conflict (nome) do nothing;

-- Despesas fixas: modelo que se repete todo mês (salário, aluguel, luz…)
create table if not exists public.despesas_fixas (
  id          bigint generated always as identity primary key,
  descricao   text not null,
  categoria   text not null,
  valor       numeric(12,2) not null check (valor >= 0),
  dia         integer not null default 5 check (dia between 1 and 31),
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now()
);

-- Despesas lançadas
create table if not exists public.despesas (
  id           bigint generated always as identity primary key,
  descricao    text not null,
  categoria    text not null,
  valor        numeric(12,2) not null check (valor >= 0),
  data         date not null,                -- mês a que a despesa pertence / vencimento
  pago         boolean not null default false,
  pago_em      date,
  observacao   text,
  fixa_id      bigint references public.despesas_fixas (id) on delete set null,
  usuario_id   uuid references public.perfis (id) on delete set null default auth.uid(),
  criado_em    timestamptz not null default now()
);
create index if not exists despesas_data_idx    on public.despesas (data);
create index if not exists despesas_usuario_idx on public.despesas (usuario_id);
-- uma despesa fixa só pode ser lançada uma vez por mês
create unique index if not exists despesas_fixa_mes_unica
  on public.despesas (fixa_id, (date_trunc('month', data::timestamp))) where fixa_id is not null;

-- Permissões: só admin
revoke all on public.despesa_categorias, public.despesas_fixas, public.despesas from anon, authenticated;
grant select, insert, update, delete on public.despesa_categorias, public.despesas_fixas, public.despesas to authenticated;

alter table public.despesa_categorias enable row level security;
alter table public.despesas_fixas     enable row level security;
alter table public.despesas           enable row level security;

drop policy if exists despesa_categorias_admin on public.despesa_categorias;
create policy despesa_categorias_admin on public.despesa_categorias for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists despesas_fixas_admin on public.despesas_fixas;
create policy despesas_fixas_admin on public.despesas_fixas for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists despesas_admin on public.despesas;
create policy despesas_admin on public.despesas for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Lança as despesas fixas ativas no mês informado (não duplica as já lançadas).
create or replace function public.lancar_despesas_fixas(p_mes date)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_inicio date := date_trunc('month', p_mes)::date;
  v_ultimo integer := extract(day from (date_trunc('month', p_mes) + interval '1 month - 1 day'))::integer;
  v_qtd integer;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores lançam despesas.';
  end if;
  insert into public.despesas (descricao, categoria, valor, data, fixa_id)
  select f.descricao, f.categoria, f.valor, v_inicio + (least(f.dia, v_ultimo) - 1), f.id
    from public.despesas_fixas f
   where f.ativo
     and not exists (
       select 1 from public.despesas d
        where d.fixa_id = f.id and date_trunc('month', d.data) = date_trunc('month', p_mes)
     );
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;
revoke all on function public.lancar_despesas_fixas(date) from public, anon;
grant execute on function public.lancar_despesas_fixas(date) to authenticated;

-- O backup diário passa a incluir o financeiro.
create or replace function private.montar_backup()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'versao', 5,
    'gerado_em', now(),
    'perfis',               (select coalesce(jsonb_agg(t), '[]') from public.perfis t),
    'produtos',             (select coalesce(jsonb_agg(t), '[]') from public.produtos t),
    'movimentacoes',        (select coalesce(jsonb_agg(t), '[]') from public.movimentacoes t),
    'clientes',             (select coalesce(jsonb_agg(t), '[]') from public.clientes t),
    'veiculos',             (select coalesce(jsonb_agg(t), '[]') from public.veiculos t),
    'fornecedores',         (select coalesce(jsonb_agg(t), '[]') from public.fornecedores t),
    'produto_fornecedores', (select coalesce(jsonb_agg(t), '[]') from public.produto_fornecedores t),
    'vendas',               (select coalesce(jsonb_agg(t), '[]') from public.vendas t),
    'venda_itens',          (select coalesce(jsonb_agg(t), '[]') from public.venda_itens t),
    'pedidos_compra',       (select coalesce(jsonb_agg(t), '[]') from public.pedidos_compra t),
    'pedido_itens',         (select coalesce(jsonb_agg(t), '[]') from public.pedido_itens t),
    'cotacoes',             (select coalesce(jsonb_agg(t), '[]') from public.cotacoes t),
    'cotacao_itens',        (select coalesce(jsonb_agg(t), '[]') from public.cotacao_itens t),
    'despesa_categorias',   (select coalesce(jsonb_agg(t), '[]') from public.despesa_categorias t),
    'despesas_fixas',       (select coalesce(jsonb_agg(t), '[]') from public.despesas_fixas t),
    'despesas',             (select coalesce(jsonb_agg(t), '[]') from public.despesas t)
  );
$$;
revoke all on function private.montar_backup() from public, anon, authenticated;
