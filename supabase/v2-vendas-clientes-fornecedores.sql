-- =====================================================================
--  ESTOQUE DIESEL — ATUALIZAÇÃO V2
--  Vendas (balcão), clientes e veículos, fornecedores e pedidos de compra,
--  peças equivalentes, fotos das peças e backup diário.
--
--  Rode DEPOIS do schema.sql. Cole tudo no SQL Editor e clique em Run.
--  Pode rodar de novo sem problema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- PRODUTOS: equivalência e foto
-- Peças com o mesmo "grupo_equivalencia" substituem umas às outras.
-- ---------------------------------------------------------------------
alter table public.produtos add column if not exists grupo_equivalencia uuid;
alter table public.produtos add column if not exists foto_path text;
create index if not exists produtos_grupo_idx on public.produtos (grupo_equivalencia)
  where grupo_equivalencia is not null;

grant update (grupo_equivalencia, foto_path) on public.produtos to authenticated;
grant insert (grupo_equivalencia, foto_path) on public.produtos to authenticated;

-- ---------------------------------------------------------------------
-- CLIENTES e VEÍCULOS
-- ---------------------------------------------------------------------
create table if not exists public.clientes (
  id           bigint generated always as identity primary key,
  nome         text not null,
  documento    text,                 -- CNPJ / CPF
  telefone     text,
  email        text,
  cidade       text,
  observacoes  text,
  ativo        boolean not null default true,
  criado_em    timestamptz not null default now()
);

create table if not exists public.veiculos (
  id           bigint generated always as identity primary key,
  cliente_id   bigint references public.clientes (id) on delete set null,
  placa        text,
  modelo       text,                 -- ex.: Sprinter 515 CDI, Volare W9
  ano          text,
  prefixo      text,                 -- número do carro na frota
  observacoes  text,
  ativo        boolean not null default true,
  criado_em    timestamptz not null default now()
);
create unique index if not exists veiculos_placa_unica on public.veiculos (upper(placa))
  where placa is not null and placa <> '';
create index if not exists veiculos_cliente_idx on public.veiculos (cliente_id);

-- ---------------------------------------------------------------------
-- FORNECEDORES e quem vende cada peça
-- ---------------------------------------------------------------------
create table if not exists public.fornecedores (
  id                  bigint generated always as identity primary key,
  nome                text not null,
  cnpj                text,
  contato             text,
  telefone            text,
  whatsapp            text,
  email               text,
  cidade              text,
  prazo_entrega_dias  integer check (prazo_entrega_dias >= 0),
  observacoes         text,
  ativo               boolean not null default true,
  criado_em           timestamptz not null default now()
);

create table if not exists public.produto_fornecedores (
  produto_id         bigint not null references public.produtos (id) on delete cascade,
  fornecedor_id      bigint not null references public.fornecedores (id) on delete cascade,
  codigo_fornecedor  text,
  custo              numeric(12,2) check (custo >= 0),
  preferencial       boolean not null default false,
  primary key (produto_id, fornecedor_id)
);
create index if not exists prod_forn_fornecedor_idx on public.produto_fornecedores (fornecedor_id);

-- ---------------------------------------------------------------------
-- VENDAS (balcão)
-- ---------------------------------------------------------------------
create table if not exists public.vendas (
  id                   bigint generated always as identity primary key,
  cliente_id           bigint references public.clientes (id) on delete set null,
  veiculo_id           bigint references public.veiculos (id) on delete set null,
  subtotal             numeric(12,2) not null default 0,
  desconto             numeric(12,2) not null default 0 check (desconto >= 0),
  total                numeric(12,2) not null default 0 check (total >= 0),
  forma_pagamento      text not null default 'dinheiro'
                       check (forma_pagamento in ('dinheiro','pix','debito','credito','boleto','prazo')),
  status               text not null default 'concluida' check (status in ('concluida','cancelada')),
  observacao           text,
  usuario_id           uuid references public.perfis (id) on delete set null,
  criado_em            timestamptz not null default now(),
  cancelada_em         timestamptz,
  cancelada_por        uuid references public.perfis (id) on delete set null,
  motivo_cancelamento  text
);
create index if not exists vendas_data_idx    on public.vendas (criado_em desc);
create index if not exists vendas_cliente_idx on public.vendas (cliente_id);
create index if not exists vendas_veiculo_idx on public.vendas (veiculo_id);
create index if not exists vendas_usuario_idx on public.vendas (usuario_id);

create table if not exists public.venda_itens (
  id              bigint generated always as identity primary key,
  venda_id        bigint not null references public.vendas (id) on delete cascade,
  produto_id      bigint not null references public.produtos (id) on delete restrict,
  quantidade      numeric(12,2) not null check (quantidade > 0),
  preco_unitario  numeric(12,2) not null check (preco_unitario >= 0),
  custo_unitario  numeric(12,2) not null default 0
);
create index if not exists venda_itens_venda_idx   on public.venda_itens (venda_id);
create index if not exists venda_itens_produto_idx on public.venda_itens (produto_id);

-- ---------------------------------------------------------------------
-- PEDIDOS DE COMPRA
-- ---------------------------------------------------------------------
create table if not exists public.pedidos_compra (
  id             bigint generated always as identity primary key,
  fornecedor_id  bigint references public.fornecedores (id) on delete set null,
  status         text not null default 'aberto'
                 check (status in ('aberto','enviado','recebido','cancelado')),
  observacao     text,
  usuario_id     uuid references public.perfis (id) on delete set null default auth.uid(),
  criado_em      timestamptz not null default now(),
  enviado_em     timestamptz,
  recebido_em    timestamptz
);
create index if not exists pedidos_fornecedor_idx on public.pedidos_compra (fornecedor_id);
create index if not exists pedidos_usuario_idx    on public.pedidos_compra (usuario_id);

create table if not exists public.pedido_itens (
  id                   bigint generated always as identity primary key,
  pedido_id            bigint not null references public.pedidos_compra (id) on delete cascade,
  produto_id           bigint not null references public.produtos (id) on delete restrict,
  quantidade           numeric(12,2) not null check (quantidade > 0),
  custo_unitario       numeric(12,2) check (custo_unitario >= 0),
  quantidade_recebida  numeric(12,2) check (quantidade_recebida >= 0)
);
create index if not exists pedido_itens_pedido_idx  on public.pedido_itens (pedido_id);
create index if not exists pedido_itens_produto_idx on public.pedido_itens (produto_id);

-- Movimentações passam a apontar para a venda / pedido que as gerou.
alter table public.movimentacoes add column if not exists venda_id  bigint references public.vendas (id) on delete set null;
alter table public.movimentacoes add column if not exists pedido_id bigint references public.pedidos_compra (id) on delete set null;
create index if not exists mov_venda_idx  on public.movimentacoes (venda_id);
create index if not exists mov_pedido_idx on public.movimentacoes (pedido_id);

-- =====================================================================
-- PERMISSÕES DA API
-- =====================================================================
revoke all on public.clientes, public.veiculos, public.fornecedores, public.produto_fornecedores,
              public.vendas, public.venda_itens, public.pedidos_compra, public.pedido_itens
  from anon, authenticated;

grant select on public.clientes, public.veiculos, public.fornecedores, public.produto_fornecedores,
                public.vendas, public.venda_itens, public.pedidos_compra, public.pedido_itens
  to authenticated;

grant insert, update, delete on public.clientes, public.veiculos to authenticated;
grant insert, update, delete on public.fornecedores, public.produto_fornecedores to authenticated;
grant insert, update, delete on public.pedidos_compra, public.pedido_itens to authenticated;
-- vendas só são criadas/canceladas pelas funções abaixo, mas elas rodam com a permissão do usuário:
grant insert (cliente_id, veiculo_id, subtotal, desconto, total, forma_pagamento, observacao, usuario_id)
  on public.vendas to authenticated;
grant update (status, cancelada_em, cancelada_por, motivo_cancelamento) on public.vendas to authenticated;
grant insert (venda_id, produto_id, quantidade, preco_unitario, custo_unitario) on public.venda_itens to authenticated;
grant insert (venda_id, pedido_id) on public.movimentacoes to authenticated;

-- =====================================================================
-- REGRAS DE ACESSO (RLS)
-- =====================================================================
alter table public.clientes             enable row level security;
alter table public.veiculos             enable row level security;
alter table public.fornecedores         enable row level security;
alter table public.produto_fornecedores enable row level security;
alter table public.vendas               enable row level security;
alter table public.venda_itens          enable row level security;
alter table public.pedidos_compra       enable row level security;
alter table public.pedido_itens         enable row level security;

-- CLIENTES / VEÍCULOS: toda a equipe consulta, cadastra e edita (no balcão); só admin exclui.
drop policy if exists clientes_ver on public.clientes;
create policy clientes_ver on public.clientes for select to authenticated using ((select private.is_ativo()));
drop policy if exists clientes_inserir on public.clientes;
create policy clientes_inserir on public.clientes for insert to authenticated with check ((select private.is_ativo()));
drop policy if exists clientes_alterar on public.clientes;
create policy clientes_alterar on public.clientes for update to authenticated
  using ((select private.is_ativo())) with check ((select private.is_ativo()));
drop policy if exists clientes_excluir on public.clientes;
create policy clientes_excluir on public.clientes for delete to authenticated using ((select private.is_admin()));

drop policy if exists veiculos_ver on public.veiculos;
create policy veiculos_ver on public.veiculos for select to authenticated using ((select private.is_ativo()));
drop policy if exists veiculos_inserir on public.veiculos;
create policy veiculos_inserir on public.veiculos for insert to authenticated with check ((select private.is_ativo()));
drop policy if exists veiculos_alterar on public.veiculos;
create policy veiculos_alterar on public.veiculos for update to authenticated
  using ((select private.is_ativo())) with check ((select private.is_ativo()));
drop policy if exists veiculos_excluir on public.veiculos;
create policy veiculos_excluir on public.veiculos for delete to authenticated using ((select private.is_admin()));

-- FORNECEDORES e PEDIDOS: só admin mexe. Fornecedores podem ser consultados pela equipe.
drop policy if exists fornecedores_ver on public.fornecedores;
create policy fornecedores_ver on public.fornecedores for select to authenticated using ((select private.is_ativo()));
drop policy if exists fornecedores_admin on public.fornecedores;
create policy fornecedores_admin on public.fornecedores for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists prod_forn_ver on public.produto_fornecedores;
create policy prod_forn_ver on public.produto_fornecedores for select to authenticated using ((select private.is_ativo()));
drop policy if exists prod_forn_admin on public.produto_fornecedores;
create policy prod_forn_admin on public.produto_fornecedores for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists pedidos_admin on public.pedidos_compra;
create policy pedidos_admin on public.pedidos_compra for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists pedido_itens_admin on public.pedido_itens;
create policy pedido_itens_admin on public.pedido_itens for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- VENDAS: toda a equipe vende e consulta; só admin cancela.
drop policy if exists vendas_ver on public.vendas;
create policy vendas_ver on public.vendas for select to authenticated using ((select private.is_ativo()));
drop policy if exists vendas_inserir on public.vendas;
create policy vendas_inserir on public.vendas for insert to authenticated
  with check ((select private.is_ativo()) and usuario_id = (select auth.uid()));
drop policy if exists vendas_cancelar on public.vendas;
create policy vendas_cancelar on public.vendas for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists venda_itens_ver on public.venda_itens;
create policy venda_itens_ver on public.venda_itens for select to authenticated using ((select private.is_ativo()));
drop policy if exists venda_itens_inserir on public.venda_itens;
create policy venda_itens_inserir on public.venda_itens for insert to authenticated
  with check ((select private.is_ativo()));

-- =====================================================================
-- FUNÇÕES (chamadas pelo sistema)
-- Rodam com a permissão de quem chama (security invoker): as regras acima valem.
-- =====================================================================

-- Registra uma venda inteira de uma vez. Se faltar estoque de qualquer item,
-- NADA é gravado.
-- p_itens: [{"produto_id": 1, "quantidade": 2, "preco_unitario": 65.00}, ...]
create or replace function public.registrar_venda(
  p_itens            jsonb,
  p_forma_pagamento  text default 'dinheiro',
  p_desconto         numeric default 0,
  p_cliente_id       bigint default null,
  p_veiculo_id       bigint default null,
  p_observacao       text default null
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

  insert into public.vendas (cliente_id, veiculo_id, subtotal, desconto, total, forma_pagamento, observacao, usuario_id)
  values (p_cliente_id, p_veiculo_id, v_subtotal, coalesce(p_desconto, 0),
          v_subtotal - coalesce(p_desconto, 0), coalesce(p_forma_pagamento, 'dinheiro'),
          nullif(trim(p_observacao), ''), (select auth.uid()))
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

-- Cancela uma venda (só admin) e devolve as peças ao estoque.
create or replace function public.cancelar_venda(p_venda_id bigint, p_motivo text default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem cancelar vendas.';
  end if;

  select status into v_status from public.vendas where id = p_venda_id for update;
  if not found then raise exception 'Venda não encontrada.'; end if;
  if v_status = 'cancelada' then raise exception 'Esta venda já foi cancelada.'; end if;

  update public.vendas
     set status = 'cancelada', cancelada_em = now(), cancelada_por = (select auth.uid()),
         motivo_cancelamento = nullif(trim(p_motivo), '')
   where id = p_venda_id;

  insert into public.movimentacoes (produto_id, tipo, quantidade, documento, observacao, venda_id)
  select produto_id, 'entrada', quantidade, 'Venda #' || p_venda_id,
         'Cancelamento' || coalesce(': ' || nullif(trim(p_motivo), ''), ''), p_venda_id
    from public.venda_itens where venda_id = p_venda_id;
end;
$$;

-- Recebe um pedido de compra (só admin): dá entrada no estoque do que chegou.
-- p_itens: [{"item_id": 10, "quantidade_recebida": 5, "custo_unitario": 30.00}, ...]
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
    v_qtd   := coalesce((v_item ->> 'quantidade_recebida')::numeric, 0);
    v_custo := (v_item ->> 'custo_unitario')::numeric;

    update public.pedido_itens
       set quantidade_recebida = v_qtd,
           custo_unitario = coalesce(v_custo, custo_unitario)
     where id = (v_item ->> 'item_id')::bigint and pedido_id = p_pedido_id
     returning produto_id into v_produto;

    if v_produto is not null and v_qtd > 0 then
      insert into public.movimentacoes (produto_id, tipo, quantidade, custo_unitario, documento, cliente_fornecedor, pedido_id)
      values (v_produto, 'entrada', v_qtd, v_custo,
              coalesce(nullif(trim(p_nota), ''), 'Pedido #' || p_pedido_id), v_fornecedor, p_pedido_id);
    end if;
  end loop;

  update public.pedidos_compra set status = 'recebido', recebido_em = now() where id = p_pedido_id;
end;
$$;

revoke all on function public.registrar_venda(jsonb, text, numeric, bigint, bigint, text) from public, anon;
revoke all on function public.cancelar_venda(bigint, text) from public, anon;
revoke all on function public.receber_pedido(bigint, jsonb, text) from public, anon;
grant execute on function public.registrar_venda(jsonb, text, numeric, bigint, bigint, text) to authenticated;
grant execute on function public.cancelar_venda(bigint, text) to authenticated;
grant execute on function public.receber_pedido(bigint, jsonb, text) to authenticated;

-- =====================================================================
-- FOTOS DAS PEÇAS (Supabase Storage)
-- Pasta pública "fotos-pecas": qualquer um com o link vê a foto; só admin envia/apaga.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-pecas', 'fotos-pecas', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists fotos_pecas_ver on storage.objects;
create policy fotos_pecas_ver on storage.objects for select to authenticated
  using (bucket_id = 'fotos-pecas');
drop policy if exists fotos_pecas_enviar on storage.objects;
create policy fotos_pecas_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-pecas' and (select private.is_admin()));
drop policy if exists fotos_pecas_trocar on storage.objects;
create policy fotos_pecas_trocar on storage.objects for update to authenticated
  using (bucket_id = 'fotos-pecas' and (select private.is_admin()))
  with check (bucket_id = 'fotos-pecas' and (select private.is_admin()));
drop policy if exists fotos_pecas_apagar on storage.objects;
create policy fotos_pecas_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-pecas' and (select private.is_admin()));

-- =====================================================================
-- BACKUP DIÁRIO (cópia de todos os dados guardada no próprio banco)
-- Guarda os últimos 30 dias. O admin baixa pelo sistema (tela "Backup").
-- O agendamento automático está no arquivo v2-backup-agendado.sql.
-- =====================================================================
create table if not exists private.backups (
  id         bigint generated always as identity primary key,
  criado_em  timestamptz not null default now(),
  origem     text not null default 'automatico',
  dados      jsonb not null
);

create or replace function private.montar_backup()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'versao', 2,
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
    'pedido_itens',         (select coalesce(jsonb_agg(t), '[]') from public.pedido_itens t)
  );
$$;

create or replace function private.fazer_backup(p_origem text default 'automatico')
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_id bigint;
begin
  insert into private.backups (origem, dados) values (p_origem, private.montar_backup())
  returning id into v_id;
  delete from private.backups where criado_em < now() - interval '30 days';
  return v_id;
end;
$$;
revoke all on function private.montar_backup() from public, anon, authenticated;
revoke all on function private.fazer_backup(text) from public, anon, authenticated;

-- Funções que o sistema chama (conferem se é admin antes de qualquer coisa).
create or replace function public.listar_backups()
returns table (id bigint, criado_em timestamptz, origem text, tamanho_kb integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem ver os backups.';
  end if;
  return query
    select b.id, b.criado_em, b.origem, (pg_column_size(b.dados) / 1024)::integer
      from private.backups b order by b.criado_em desc;
end;
$$;

create or replace function public.baixar_backup(p_id bigint default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_dados jsonb;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem baixar backups.';
  end if;
  if p_id is null then
    perform private.fazer_backup('manual');   -- backup agora
    return private.montar_backup();
  end if;
  select dados into v_dados from private.backups where id = p_id;
  if v_dados is null then raise exception 'Backup não encontrado.'; end if;
  return v_dados;
end;
$$;

revoke all on function public.listar_backups() from public, anon;
revoke all on function public.baixar_backup(bigint) from public, anon;
grant execute on function public.listar_backups() to authenticated;
grant execute on function public.baixar_backup(bigint) to authenticated;

-- primeiro backup já na instalação
select private.fazer_backup('instalacao');
