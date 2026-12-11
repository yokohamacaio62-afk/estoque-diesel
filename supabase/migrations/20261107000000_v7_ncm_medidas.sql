-- =====================================================================
--  ESTOQUE DIESEL — ATUALIZAÇÃO V7: NCM (classificação fiscal), medidas e peso da peça
--  Rode depois do v6. Cole tudo no SQL Editor e clique em Run.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

-- NCM: guardado só com os 8 números (ex.: 84212300). A tela mostra 8421.23.00.
alter table public.produtos add column if not exists ncm            text;
-- Medidas da peça (ou da embalagem) em centímetros e peso em quilos
alter table public.produtos add column if not exists altura_cm      numeric(10,2);
alter table public.produtos add column if not exists largura_cm     numeric(10,2);
alter table public.produtos add column if not exists comprimento_cm numeric(10,2);
alter table public.produtos add column if not exists peso_kg        numeric(10,3);

-- Regras: NCM com 8 números; medidas e peso não podem ser negativos
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'produtos_ncm_formato') then
    alter table public.produtos add constraint produtos_ncm_formato
      check (ncm is null or ncm ~ '^[0-9]{8}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produtos_medidas_positivas') then
    alter table public.produtos add constraint produtos_medidas_positivas
      check (coalesce(altura_cm, 0) >= 0 and coalesce(largura_cm, 0) >= 0
         and coalesce(comprimento_cm, 0) >= 0 and coalesce(peso_kg, 0) >= 0);
  end if;
end $$;

-- A tabela de peças libera coluna por coluna: sem isto, salvar daria "permissão negada".
-- (As regras de acesso continuam valendo: só administrador cadastra e edita peças.)
grant insert (ncm, altura_cm, largura_cm, comprimento_cm, peso_kg) on public.produtos to authenticated;
grant update (ncm, altura_cm, largura_cm, comprimento_cm, peso_kg) on public.produtos to authenticated;

create index if not exists produtos_ncm_idx on public.produtos (ncm);
