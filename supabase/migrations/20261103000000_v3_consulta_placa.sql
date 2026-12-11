-- =====================================================================
--  ESTOQUE DIESEL — ATUALIZAÇÃO V3: consulta de veículo pela placa
--  Rode depois do v2. Cole tudo no SQL Editor e clique em Run.
-- =====================================================================

-- Guarda cada placa já consultada: a segunda consulta da mesma placa é grátis.
create table if not exists public.consultas_placa (
  placa          text primary key,
  resultado      text not null check (resultado in ('found', 'not_found')),
  dados          jsonb,
  consultado_em  timestamptz not null default now(),
  usuario_id     uuid references public.perfis (id) on delete set null
);
create index if not exists consultas_placa_usuario_idx on public.consultas_placa (usuario_id);

alter table public.consultas_placa enable row level security;
revoke all on public.consultas_placa from anon, authenticated;
grant select on public.consultas_placa to authenticated;
-- só a função do servidor "consulta-placa" grava aqui
grant select, insert, update on public.consultas_placa to service_role;

drop policy if exists consultas_placa_ver on public.consultas_placa;
create policy consultas_placa_ver on public.consultas_placa
  for select to authenticated using ((select private.is_ativo()));

-- Mais dados no cadastro do veículo
alter table public.veiculos add column if not exists marca       text;
alter table public.veiculos add column if not exists versao      text;
alter table public.veiculos add column if not exists cor         text;
alter table public.veiculos add column if not exists combustivel text;
