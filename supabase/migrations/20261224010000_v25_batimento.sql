-- =====================================================================
--  V25 — BATIMENTO: para o Supabase grátis não PAUSAR o projeto.
--
--  O plano grátis pausa o projeto que passa uns 7 dias sem uso de verdade do
--  banco. O "health" do login e o backup interno (pg_cron) não contam: em
--  dez/2026 os dois projetos pausaram mesmo com eles rodando.
--  Solução: o Vigia (GitHub Actions, de hora em hora) LÊ esta tabelinha.
--
--  Segurança: a tabela tem 1 linha só, sem nenhum dado da loja (só uma data).
--  É a ÚNICA tabela que um visitante sem login (anon) pode ler, e só ler
--  (o teste 90-seguranca reprova se aparecer outra).
-- =====================================================================
create table if not exists public.batimento (
  id int primary key default 1 check (id = 1),
  criado_em timestamptz not null default now()
);
insert into public.batimento (id) values (1) on conflict (id) do nothing;

alter table public.batimento enable row level security;
revoke all on public.batimento from public, anon, authenticated;
grant select on public.batimento to anon, authenticated;

drop policy if exists batimento_ver on public.batimento;
create policy batimento_ver on public.batimento
  for select to anon, authenticated
  using (true);
