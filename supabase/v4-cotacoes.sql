-- =====================================================================
--  ESTOQUE DIESEL — ATUALIZAÇÃO V4: cotações (orçamentos)
--  Rode depois do v3. Cole tudo no SQL Editor e clique em Run.
-- =====================================================================

create table if not exists public.cotacoes (
  id                bigint generated always as identity primary key,
  cliente_id        bigint references public.clientes (id) on delete set null,
  veiculo_id        bigint references public.veiculos (id) on delete set null,
  contato_nome      text,            -- para quem não é cliente cadastrado
  contato_telefone  text,
  subtotal          numeric(12,2) not null default 0,
  desconto          numeric(12,2) not null default 0 check (desconto >= 0),
  total             numeric(12,2) not null default 0 check (total >= 0),
  status            text not null default 'aberta' check (status in ('aberta', 'vendida', 'perdida')),
  valido_ate        date,
  motivo_perda      text,
  observacao        text,
  venda_id          bigint references public.vendas (id) on delete set null,
  usuario_id        uuid references public.perfis (id) on delete set null default auth.uid(),
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  fechada_em        timestamptz
);
create index if not exists cotacoes_data_idx    on public.cotacoes (criado_em desc);
create index if not exists cotacoes_status_idx  on public.cotacoes (status);
create index if not exists cotacoes_cliente_idx on public.cotacoes (cliente_id);
create index if not exists cotacoes_veiculo_idx on public.cotacoes (veiculo_id);
create index if not exists cotacoes_venda_idx   on public.cotacoes (venda_id);
create index if not exists cotacoes_usuario_idx on public.cotacoes (usuario_id);

-- Itens: podem ser peças do estoque ou itens livres (peça que a loja não tem e vai encomendar)
create table if not exists public.cotacao_itens (
  id              bigint generated always as identity primary key,
  cotacao_id      bigint not null references public.cotacoes (id) on delete cascade,
  produto_id      bigint references public.produtos (id) on delete set null,
  codigo          text,
  descricao       text not null,
  quantidade      numeric(12,2) not null check (quantidade > 0),
  preco_unitario  numeric(12,2) not null check (preco_unitario >= 0)
);
create index if not exists cotacao_itens_cotacao_idx on public.cotacao_itens (cotacao_id);
create index if not exists cotacao_itens_produto_idx on public.cotacao_itens (produto_id);

drop trigger if exists cotacoes_atualizado_em on public.cotacoes;
create trigger cotacoes_atualizado_em
  before update on public.cotacoes
  for each row execute function private.tocar_atualizado_em();

-- Permissões: toda a equipe faz cotações; só admin exclui.
revoke all on public.cotacoes, public.cotacao_itens from anon, authenticated;
grant select, insert, update, delete on public.cotacoes, public.cotacao_itens to authenticated;
grant select on public.cotacoes, public.cotacao_itens to service_role;

alter table public.cotacoes      enable row level security;
alter table public.cotacao_itens enable row level security;

drop policy if exists cotacoes_ver on public.cotacoes;
create policy cotacoes_ver on public.cotacoes for select to authenticated using ((select private.is_ativo()));
drop policy if exists cotacoes_inserir on public.cotacoes;
create policy cotacoes_inserir on public.cotacoes for insert to authenticated with check ((select private.is_ativo()));
drop policy if exists cotacoes_alterar on public.cotacoes;
create policy cotacoes_alterar on public.cotacoes for update to authenticated
  using ((select private.is_ativo())) with check ((select private.is_ativo()));
drop policy if exists cotacoes_excluir on public.cotacoes;
create policy cotacoes_excluir on public.cotacoes for delete to authenticated using ((select private.is_admin()));

drop policy if exists cotacao_itens_ver on public.cotacao_itens;
create policy cotacao_itens_ver on public.cotacao_itens for select to authenticated using ((select private.is_ativo()));
drop policy if exists cotacao_itens_inserir on public.cotacao_itens;
create policy cotacao_itens_inserir on public.cotacao_itens for insert to authenticated with check ((select private.is_ativo()));
drop policy if exists cotacao_itens_alterar on public.cotacao_itens;
create policy cotacao_itens_alterar on public.cotacao_itens for update to authenticated
  using ((select private.is_ativo())) with check ((select private.is_ativo()));
drop policy if exists cotacao_itens_excluir on public.cotacao_itens;
create policy cotacao_itens_excluir on public.cotacao_itens for delete to authenticated using ((select private.is_ativo()));

-- O backup diário passa a incluir as cotações.
create or replace function private.montar_backup()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'versao', 4,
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
    'cotacao_itens',        (select coalesce(jsonb_agg(t), '[]') from public.cotacao_itens t)
  );
$$;
revoke all on function private.montar_backup() from public, anon, authenticated;
