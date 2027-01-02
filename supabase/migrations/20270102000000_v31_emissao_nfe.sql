-- =====================================================================
--  V31 — EMISSÃO DA NF-e (nota A4) PELA FOCUS NFe
--
--  A emissão de verdade fica na função do servidor "nota-fiscal" (supabase/functions/nota-fiscal):
--  ela pega a venda aqui no banco, monta a nota com as regras da pré-nota (src/lib/notaFiscal.js),
--  manda para a Focus NFe e grava o resultado em notas_fiscais. O site só LÊ as notas.
--
--  1. MARCAÇÃO "CAIXA" NA EQUIPE: só quem é Caixa (ou administrador) emite e cancela nota.
--     Quem marca é o administrador, na tela Equipe (fica no histórico de alterações).
--
--  2. NOTAS: colunas novas (código da SEFAZ, destinatário para a lista, quem cancelou, XML do
--     cancelamento, quantas tentativas) e no máximo UMA nota em andamento ou autorizada por venda
--     (dois cliques seguidos não geram duas notas).
--
--  3. PASTA PRIVADA "notas-fiscais" no Storage: XML e DANFE (PDF) de cada nota. Todos os usuários
--     ativos abrem (reimprimir o DANFE); só o servidor grava.
--
--  4. VENDA COM NOTA AUTORIZADA NÃO É CANCELADA: primeiro cancela a nota, depois a venda.
--
--  Quem numera as notas é a Focus (o próximo número fica no painel da Focus).
--  Pode rodar de novo sem problema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Caixa
-- ---------------------------------------------------------------------
alter table public.perfis add column if not exists caixa boolean not null default false;
-- quem pode mudar continua sendo só o administrador (regra perfis_admin_altera)
grant update (caixa) on public.perfis to authenticated;

drop trigger if exists perfis_auditoria on public.perfis;
create trigger perfis_auditoria after update on public.perfis
  for each row execute function private.auditar('papel', 'ativo', 'caixa');

-- ---------------------------------------------------------------------
-- 2. Notas fiscais: colunas novas e uma nota viva por venda
-- ---------------------------------------------------------------------
alter table public.notas_fiscais add column if not exists status_sefaz text;
alter table public.notas_fiscais add column if not exists destinatario text;
alter table public.notas_fiscais add column if not exists cancelada_por uuid references auth.users (id) on delete set null;
alter table public.notas_fiscais add column if not exists xml_cancelamento_path text;
alter table public.notas_fiscais add column if not exists tentativas smallint not null default 1;
alter table public.notas_fiscais add column if not exists atualizada_em timestamptz not null default now();

do $$
declare v_col text;
begin
  foreach v_col in array array['status_sefaz', 'destinatario', 'xml_cancelamento_path']
  loop
    if not exists (select 1 from pg_constraint where conname = 'notas_fiscais_' || v_col || '_tamanho') then
      execute format('alter table public.notas_fiscais add constraint %I check (char_length(%I) <= 500)',
                     'notas_fiscais_' || v_col || '_tamanho', v_col);
    end if;
  end loop;
end
$$;

create unique index if not exists notas_fiscais_uma_por_venda on public.notas_fiscais (venda_id)
  where situacao in ('processando', 'autorizada');
create index if not exists notas_fiscais_criado_em on public.notas_fiscais (criado_em);
create index if not exists notas_fiscais_cancelada_por on public.notas_fiscais (cancelada_por);

-- ---------------------------------------------------------------------
-- 3. Pasta privada dos arquivos das notas (XML e DANFE)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notas-fiscais', 'notas-fiscais', false, 5242880, array['application/xml', 'text/xml', 'application/pdf'])
on conflict (id) do nothing;

drop policy if exists notas_fiscais_arquivos_ver on storage.objects;
create policy notas_fiscais_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'notas-fiscais' and (select private.is_ativo()));
-- sem regra de gravar/trocar/apagar: só o servidor (chave secreta) mexe nesta pasta

-- ---------------------------------------------------------------------
-- 4. Venda com nota autorizada (ou em andamento) não é cancelada
-- ---------------------------------------------------------------------
create or replace function private.conferir_nota_antes_de_cancelar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'cancelada' and old.status is distinct from 'cancelada'
     and exists (select 1 from public.notas_fiscais
                  where venda_id = new.id and situacao in ('autorizada', 'processando')) then
    raise exception 'Esta venda tem nota fiscal autorizada. Cancele a nota primeiro (no detalhe da venda) e depois a venda.';
  end if;
  return new;
end;
$$;
drop trigger if exists vendas_nota_antes_de_cancelar on public.vendas;
create trigger vendas_nota_antes_de_cancelar before update of status on public.vendas
  for each row execute function private.conferir_nota_antes_de_cancelar();
