-- =====================================================================
--  ESTOQUE DIESEL — ATUALIZAÇÃO V6: endereço do cliente, chassi e série do motor
--  Rode depois do v5. Cole tudo no SQL Editor e clique em Run.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

-- Endereço completo do cliente (a coluna "cidade" já existia)
alter table public.clientes add column if not exists cep         text;
alter table public.clientes add column if not exists logradouro  text;   -- nome da rua
alter table public.clientes add column if not exists numero      text;
alter table public.clientes add column if not exists complemento text;
alter table public.clientes add column if not exists bairro      text;
alter table public.clientes add column if not exists uf          text;   -- estado (SP, MG...)

-- Veículo: número do chassi e série do motor (substituem o "nº da frota" na tela)
alter table public.veiculos add column if not exists chassi      text;
alter table public.veiculos add column if not exists serie_motor text;

-- O "nº da frota" (coluna prefixo) sai da tela, mas não é apagado do banco.
-- Para não perder o que já foi digitado, ele é copiado para as observações do veículo.
update public.veiculos
   set observacoes = concat_ws(' · ', nullif(trim(observacoes), ''), 'Frota: ' || trim(prefixo))
 where nullif(trim(prefixo), '') is not null
   and coalesce(observacoes, '') not like '%Frota: ' || trim(prefixo) || '%';

-- Busca rápida de veículo pelo chassi
create index if not exists veiculos_chassi_idx on public.veiculos (upper(chassi))
  where chassi is not null and chassi <> '';
