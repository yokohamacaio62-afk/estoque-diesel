-- =====================================================================
--  V26 — DADOS FISCAIS no cadastro da peça e no pedido de compra
--
--  Para o fornecedor emitir a nota fiscal certa, o pedido de compra agora
--  leva, por peça: preço, NCM (classificação fiscal), CST, CFOP, % ICMS e % IPI.
--
--  1. produtos: cst, cfop, icms_pct, ipi_pct (o NCM já existia). São o PADRÃO
--     da peça: entram sozinhos quando ela é colocada num pedido.
--  2. pedido_itens: ncm, cst, cfop, icms_pct, ipi_pct. Ficam gravados no item
--     (dá para mudar em cada pedido, ex.: CFOP de outro estado), e o pedido
--     antigo não muda se a peça for alterada depois.
--
--  Regras: CST/CSOSN = 2 ou 3 números (ex.: 000, 060, 102); CFOP = 4 números
--  (ex.: 5102, mostrado como 5.102); NCM = 8 números; % de 0 a 100.
--  Pode rodar de novo sem problema.
-- =====================================================================

alter table public.produtos
  add column if not exists cst      text,
  add column if not exists cfop     text,
  add column if not exists icms_pct numeric(5,2),
  add column if not exists ipi_pct  numeric(5,2);

alter table public.pedido_itens
  add column if not exists ncm      text,
  add column if not exists cst      text,
  add column if not exists cfop     text,
  add column if not exists icms_pct numeric(5,2),
  add column if not exists ipi_pct  numeric(5,2);

alter table public.produtos
  drop constraint if exists produtos_cst_tamanho,
  add constraint produtos_cst_tamanho check (char_length(cst) <= 3),
  drop constraint if exists produtos_cfop_tamanho,
  add constraint produtos_cfop_tamanho check (char_length(cfop) <= 4),
  drop constraint if exists produtos_cst_valido,
  add constraint produtos_cst_valido check (cst ~ '^[0-9]{2,3}$'),
  drop constraint if exists produtos_cfop_valido,
  add constraint produtos_cfop_valido check (cfop ~ '^[0-9]{4}$'),
  drop constraint if exists produtos_icms_valido,
  add constraint produtos_icms_valido check (icms_pct between 0 and 100),
  drop constraint if exists produtos_ipi_valido,
  add constraint produtos_ipi_valido check (ipi_pct between 0 and 100);

alter table public.pedido_itens
  drop constraint if exists pedido_itens_ncm_tamanho,
  add constraint pedido_itens_ncm_tamanho check (char_length(ncm) <= 8),
  drop constraint if exists pedido_itens_cst_tamanho,
  add constraint pedido_itens_cst_tamanho check (char_length(cst) <= 3),
  drop constraint if exists pedido_itens_cfop_tamanho,
  add constraint pedido_itens_cfop_tamanho check (char_length(cfop) <= 4),
  drop constraint if exists pedido_itens_ncm_valido,
  add constraint pedido_itens_ncm_valido check (ncm ~ '^[0-9]{8}$'),
  drop constraint if exists pedido_itens_cst_valido,
  add constraint pedido_itens_cst_valido check (cst ~ '^[0-9]{2,3}$'),
  drop constraint if exists pedido_itens_cfop_valido,
  add constraint pedido_itens_cfop_valido check (cfop ~ '^[0-9]{4}$'),
  drop constraint if exists pedido_itens_icms_valido,
  add constraint pedido_itens_icms_valido check (icms_pct between 0 and 100),
  drop constraint if exists pedido_itens_ipi_valido,
  add constraint pedido_itens_ipi_valido check (ipi_pct between 0 and 100);

-- a peça só deixa gravar as colunas liberadas uma a uma (ver v1 e v7)
grant insert (cst, cfop, icms_pct, ipi_pct) on public.produtos to authenticated;
grant update (cst, cfop, icms_pct, ipi_pct) on public.produtos to authenticated;
