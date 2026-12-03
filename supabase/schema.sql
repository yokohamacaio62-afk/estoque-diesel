-- =====================================================================
--  ESTOQUE DIESEL — banco de dados (Supabase / Postgres)
--  Cole este arquivo inteiro no Supabase: SQL Editor > New query > Run
--  Pode rodar de novo sem problema numa base vazia.
-- =====================================================================

create schema if not exists private;

-- ---------------------------------------------------------------------
-- PERFIS (um por usuário de login)
-- O primeiro usuário criado vira ADMIN. Os demais entram desativados até o admin liberar.
-- ---------------------------------------------------------------------
create table if not exists public.perfis (
  id         uuid primary key references auth.users (id) on delete cascade,
  nome       text not null default '',
  email      text,
  papel      text not null default 'funcionario' check (papel in ('admin', 'funcionario')),
  ativo      boolean not null default true,
  criado_em  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- PRODUTOS (peças)
-- O campo "estoque" só muda através de movimentações (entrada/saída/ajuste).
-- ---------------------------------------------------------------------
create table if not exists public.produtos (
  id                 bigint generated always as identity primary key,
  codigo             text not null unique,          -- código interno da loja
  codigo_original    text,                          -- código da montadora / OEM
  codigo_fabricante  text,                          -- código da marca da peça (paralela)
  descricao          text not null,
  marca              text,
  categoria          text,                          -- ex.: Motor, Freio, Suspensão, Filtros
  aplicacao          text,                          -- veículos: Sprinter 415, Master 2.3, Volare W8...
  localizacao        text,                          -- prateleira / gaveta
  unidade            text not null default 'UN',
  custo              numeric(12,2) not null default 0 check (custo >= 0),
  preco_venda        numeric(12,2) not null default 0 check (preco_venda >= 0),
  estoque            numeric(12,2) not null default 0 check (estoque >= 0),
  estoque_minimo     numeric(12,2) not null default 0 check (estoque_minimo >= 0),
  ativo              boolean not null default true,
  observacoes        text,
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now()
);

create index if not exists produtos_codigo_original_idx   on public.produtos (codigo_original);
create index if not exists produtos_codigo_fabricante_idx on public.produtos (codigo_fabricante);

-- ---------------------------------------------------------------------
-- MOVIMENTAÇÕES (histórico — não pode ser editado nem apagado)
--  entrada : soma a quantidade
--  saida   : subtrai a quantidade (bloqueia se não tiver estoque)
--  ajuste  : define o estoque igual à quantidade contada (inventário)
-- ---------------------------------------------------------------------
create table if not exists public.movimentacoes (
  id                  bigint generated always as identity primary key,
  produto_id          bigint not null references public.produtos (id) on delete restrict,
  tipo                text not null check (tipo in ('entrada', 'saida', 'ajuste')),
  quantidade          numeric(12,2) not null check (quantidade >= 0),
  custo_unitario      numeric(12,2) check (custo_unitario >= 0),
  documento           text,                         -- NF, pedido, OS
  cliente_fornecedor  text,
  observacao          text,
  estoque_anterior    numeric(12,2),
  estoque_posterior   numeric(12,2),
  usuario_id          uuid references public.perfis (id) on delete set null,
  criado_em           timestamptz not null default now(),
  constraint quantidade_positiva check (tipo = 'ajuste' or quantidade > 0)
);

create index if not exists mov_produto_data_idx on public.movimentacoes (produto_id, criado_em desc);
create index if not exists mov_data_idx         on public.movimentacoes (criado_em desc);
create index if not exists mov_usuario_idx      on public.movimentacoes (usuario_id);

-- =====================================================================
-- FUNÇÕES AUXILIARES (schema "private", que não fica exposto na API)
-- =====================================================================
create or replace function private.is_ativo()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.perfis
    where id = (select auth.uid()) and ativo
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.perfis
    where id = (select auth.uid()) and ativo and papel = 'admin'
  );
$$;

revoke all on function private.is_ativo() from public, anon;
revoke all on function private.is_admin() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_ativo() to authenticated;
grant execute on function private.is_admin() to authenticated;

-- Cria o perfil quando um usuário é adicionado no Supabase Auth.
create or replace function private.criar_perfil()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- O primeiro usuário vira admin ativo. Os próximos entram como funcionário
  -- DESATIVADO, até o admin liberar na tela "Equipe" (segurança extra).
  insert into public.perfis (id, email, nome, papel, ativo)
  select
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), split_part(new.email, '@', 1)),
    case when primeiro then 'admin' else 'funcionario' end,
    primeiro
  from (select not exists (select 1 from public.perfis where papel = 'admin') as primeiro) x;
  return new;
end;
$$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function private.criar_perfil();

-- Impede que o sistema fique sem nenhum admin ativo.
create or replace function private.manter_um_admin()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.papel = 'admin' and old.ativo
     and (new.papel <> 'admin' or not new.ativo)
     and not exists (
       select 1 from public.perfis
       where papel = 'admin' and ativo and id <> old.id
     ) then
    raise exception 'O sistema precisa de pelo menos um administrador ativo.';
  end if;
  return new;
end;
$$;

drop trigger if exists manter_um_admin on public.perfis;
create trigger manter_um_admin
  before update on public.perfis
  for each row execute function private.manter_um_admin();

-- Atualiza a data de alteração do produto.
create or replace function private.tocar_atualizado_em()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists produtos_atualizado_em on public.produtos;
create trigger produtos_atualizado_em
  before update on public.produtos
  for each row execute function private.tocar_atualizado_em();

-- Aplica a movimentação no estoque do produto (de forma atômica).
create or replace function private.aplicar_movimentacao()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_atual  numeric(12,2);
  v_novo   numeric(12,2);
  v_desc   text;
begin
  -- quem registrou é sempre o usuário logado (não dá pra falsificar)
  if (select auth.uid()) is not null then
    new.usuario_id := (select auth.uid());
  end if;
  new.criado_em := now();

  select estoque, descricao into v_atual, v_desc
  from public.produtos
  where id = new.produto_id
  for update;

  if not found then
    raise exception 'Produto % não encontrado.', new.produto_id;
  end if;

  v_novo := case new.tipo
              when 'entrada' then v_atual + new.quantidade
              when 'saida'   then v_atual - new.quantidade
              else new.quantidade
            end;

  if v_novo < 0 then
    raise exception 'Estoque insuficiente para "%": disponível %, saída de %.',
      v_desc, v_atual, new.quantidade
      using errcode = 'P0001';
  end if;

  update public.produtos
     set estoque = v_novo,
         custo = case
                   when new.tipo = 'entrada' and new.custo_unitario is not null
                   then new.custo_unitario else custo
                 end
   where id = new.produto_id;

  new.estoque_anterior  := v_atual;
  new.estoque_posterior := v_novo;
  return new;
end;
$$;

drop trigger if exists aplicar_movimentacao on public.movimentacoes;
create trigger aplicar_movimentacao
  before insert on public.movimentacoes
  for each row execute function private.aplicar_movimentacao();

revoke all on function private.criar_perfil()         from public, anon, authenticated;
revoke all on function private.manter_um_admin()      from public, anon, authenticated;
revoke all on function private.tocar_atualizado_em()  from public, anon, authenticated;
revoke all on function private.aplicar_movimentacao() from public, anon, authenticated;

-- =====================================================================
-- PERMISSÕES DA API
-- Ninguém sem login acessa nada. Usuários logados só fazem o que está
-- liberado abaixo — e as políticas (RLS) conferem quem é admin.
-- =====================================================================
revoke all on public.perfis, public.produtos, public.movimentacoes from anon, authenticated;

grant select on public.perfis, public.produtos, public.movimentacoes to authenticated;

-- A função do servidor "gerenciar-equipe" (chave secreta) precisa ler e ativar perfis.
grant select, update on public.perfis to service_role;

grant update (nome, papel, ativo) on public.perfis to authenticated;

grant insert (codigo, codigo_original, codigo_fabricante, descricao, marca, categoria,
              aplicacao, localizacao, unidade, custo, preco_venda, estoque_minimo,
              ativo, observacoes)
  on public.produtos to authenticated;
grant update (codigo, codigo_original, codigo_fabricante, descricao, marca, categoria,
              aplicacao, localizacao, unidade, custo, preco_venda, estoque_minimo,
              ativo, observacoes)
  on public.produtos to authenticated;
grant delete on public.produtos to authenticated;

grant insert (produto_id, tipo, quantidade, custo_unitario, documento,
              cliente_fornecedor, observacao)
  on public.movimentacoes to authenticated;

-- =====================================================================
-- REGRAS DE ACESSO (RLS)
-- =====================================================================
alter table public.perfis        enable row level security;
alter table public.produtos      enable row level security;
alter table public.movimentacoes enable row level security;

-- PERFIS: usuários ativos veem os nomes da equipe; só admin altera.
drop policy if exists perfis_ver on public.perfis;
create policy perfis_ver on public.perfis
  for select to authenticated
  using ( id = (select auth.uid()) or (select private.is_ativo()) );

drop policy if exists perfis_admin_altera on public.perfis;
create policy perfis_admin_altera on public.perfis
  for update to authenticated
  using ( (select private.is_admin()) )
  with check ( (select private.is_admin()) );

-- PRODUTOS: todos os ativos consultam; só admin cadastra/edita/exclui.
drop policy if exists produtos_ver on public.produtos;
create policy produtos_ver on public.produtos
  for select to authenticated
  using ( (select private.is_ativo()) );

drop policy if exists produtos_admin_insere on public.produtos;
create policy produtos_admin_insere on public.produtos
  for insert to authenticated
  with check ( (select private.is_admin()) );

drop policy if exists produtos_admin_altera on public.produtos;
create policy produtos_admin_altera on public.produtos
  for update to authenticated
  using ( (select private.is_admin()) )
  with check ( (select private.is_admin()) );

drop policy if exists produtos_admin_exclui on public.produtos;
create policy produtos_admin_exclui on public.produtos
  for delete to authenticated
  using ( (select private.is_admin()) );

-- MOVIMENTAÇÕES: todos os ativos consultam e registram; ninguém edita/apaga.
drop policy if exists mov_ver on public.movimentacoes;
create policy mov_ver on public.movimentacoes
  for select to authenticated
  using ( (select private.is_ativo()) );

drop policy if exists mov_registrar on public.movimentacoes;
create policy mov_registrar on public.movimentacoes
  for insert to authenticated
  with check ( (select private.is_ativo()) );
