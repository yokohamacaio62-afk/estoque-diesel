-- =====================================================================
--  V30 — BASE FISCAL: para o Estoque Diesel emitir as notas (NFC-e e NF-e)
--
--  Decidido: as notas passam a sair pelo Estoque Diesel (no lugar da Trillenium).
--  Esta versão prepara tudo o que NÃO depende do serviço de emissão:
--
--  1. DADOS FISCAIS DA LOJA (tabela empresa_fiscal, uma linha só): CNPJ, inscrição
--     estadual, regime (CRT: 1 = Simples Nacional), endereço com código do município
--     (IBGE), séries e próximo número das notas, ambiente (homologação = teste,
--     produção = vale), CSOSN padrão, CST de PIS/COFINS e o texto obrigatório do Simples.
--     Todos logados leem (a pré-nota usa); só o administrador muda (fica no histórico).
--
--  2. NA PEÇA: CEST (7 números; obrigatório nas peças com substituição tributária),
--     origem (0 = nacional, 1/2 = estrangeira…), CSOSN (como o Simples tributa a venda:
--     102 normal, 500 = ICMS já cobrado por ST) e CFOP de venda (vazio = o sistema escolhe:
--     5102, ou 5405 com ST; 6102/6404 para fora do estado).
--     Obs.: o campo "CST" que já existia é o da NOTA DO FORNECEDOR (pedido de compra).
--
--  3. NO CLIENTE: indicador da inscrição estadual (1 contribuinte, 2 isento,
--     9 não contribuinte) e código do município (vem pelo CEP). No fornecedor também.
--
--  4. ATUALIZAR O FISCAL DAS PEÇAS POR PLANILHA: função atualizar_fiscal_pecas()
--     recebe [{codigo, ncm, cest, csosn, cfop_venda, origem}] e atualiza pelo código
--     (só o que veio preenchido). Devolve quantas mudou e os códigos não encontrados.
--
--  5. TABELA notas_fiscais: onde cada nota emitida vai ficar (número, chave, protocolo,
--     situação, motivo da rejeição, XML/DANFE). Todos logados leem; NINGUÉM grava pelo
--     site — só a função do servidor que vai falar com o serviço de emissão (V31).
--
--  Pode rodar de novo sem problema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Dados fiscais da loja (uma linha só: id = 1)
-- ---------------------------------------------------------------------
create table if not exists public.empresa_fiscal (
  id                    smallint primary key default 1 check (id = 1),
  razao_social          text,
  nome_fantasia         text,
  cnpj                  text check (cnpj ~ '^[0-9]{14}$'),
  ie                    text check (ie ~ '^([0-9]{2,14}|ISENTO)$'),
  crt                   smallint not null default 1 check (crt in (1, 2, 3, 4)),
  cep                   text check (cep ~ '^[0-9]{8}$'),
  logradouro            text,
  numero                text,
  complemento           text,
  bairro                text,
  municipio             text,
  codigo_municipio      text check (codigo_municipio ~ '^[0-9]{7}$'),
  uf                    text check (uf ~ '^[A-Z]{2}$'),
  telefone              text,
  email                 text,
  serie_nfce            smallint not null default 1 check (serie_nfce between 0 and 999),
  serie_nfe             smallint not null default 1 check (serie_nfe between 0 and 999),
  proximo_numero_nfce   integer check (proximo_numero_nfce > 0),
  proximo_numero_nfe    integer check (proximo_numero_nfe > 0),
  ambiente              text not null default 'homologacao' check (ambiente in ('homologacao', 'producao')),
  csosn_padrao          text not null default '102' check (csosn_padrao ~ '^(101|102|103|201|202|203|300|400|500|900)$'),
  pis_cofins_cst        text not null default '49' check (pis_cofins_cst ~ '^[0-9]{2}$'),
  informacoes_complementares text not null default
    'DOCUMENTO EMITIDO POR ME OU EPP OPTANTE PELO SIMPLES NACIONAL. NÃO GERA DIREITO A CRÉDITO FISCAL DE IPI.',
  atualizado_em         timestamptz not null default now()
);
insert into public.empresa_fiscal (id) values (1) on conflict (id) do nothing;

do $$
declare v_col text;
begin
  foreach v_col in array array['razao_social', 'nome_fantasia', 'cnpj', 'ie', 'cep', 'logradouro', 'numero', 'complemento',
                               'bairro', 'municipio', 'codigo_municipio', 'uf', 'telefone', 'email', 'ambiente',
                               'csosn_padrao', 'pis_cofins_cst', 'informacoes_complementares']
  loop
    if not exists (select 1 from pg_constraint where conname = 'empresa_fiscal_' || v_col || '_tamanho') then
      execute format('alter table public.empresa_fiscal add constraint %I check (char_length(%I) <= %s)',
                     'empresa_fiscal_' || v_col || '_tamanho', v_col,
                     case when v_col = 'informacoes_complementares' then 2000 else 300 end);
    end if;
  end loop;
end
$$;

alter table public.empresa_fiscal enable row level security;
drop policy if exists empresa_fiscal_ver on public.empresa_fiscal;
create policy empresa_fiscal_ver on public.empresa_fiscal for select to authenticated using ((select private.is_ativo()));
drop policy if exists empresa_fiscal_admin on public.empresa_fiscal;
create policy empresa_fiscal_admin on public.empresa_fiscal for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
revoke all on public.empresa_fiscal from anon, authenticated;
grant select, update on public.empresa_fiscal to authenticated;

create or replace function private.empresa_fiscal_atualizada()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;
drop trigger if exists empresa_fiscal_atualizado_em on public.empresa_fiscal;
create trigger empresa_fiscal_atualizado_em before update on public.empresa_fiscal
  for each row execute function private.empresa_fiscal_atualizada();

-- o histórico mostra "Dados fiscais da loja" (em vez de ficar sem descrição)
create or replace function private.auditar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_antes  jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_depois jsonb := case when tg_op = 'UPDATE' then to_jsonb(new) end;
  v_linha  jsonb := coalesce(v_depois, v_antes);
  v_desc   text;
  v_col    text;
begin
  v_desc := case tg_table_name
    when 'produtos' then concat_ws(' · ', v_linha ->> 'codigo', v_linha ->> 'descricao')
    when 'pedido_parcelas' then 'Pedido #' || (v_linha ->> 'pedido_id') || ' · boleto ' || (v_linha ->> 'numero')
    when 'despesas' then concat_ws(' · ', v_linha ->> 'descricao', to_char((v_linha ->> 'data')::date, 'DD/MM/YYYY'))
    when 'empresa_fiscal' then 'Dados fiscais da loja'
    else coalesce(v_linha ->> 'nome', v_linha ->> 'email')
  end;

  if tg_op = 'DELETE' then
    insert into public.auditoria (tabela, registro_id, descricao, campo, valor_antigo, usuario_id)
    values (tg_table_name, v_antes ->> 'id', v_desc, '(excluído)', v_desc, (select auth.uid()));
    return old;
  end if;

  foreach v_col in array tg_argv loop
    if (v_antes -> v_col) is distinct from (v_depois -> v_col) then
      insert into public.auditoria (tabela, registro_id, descricao, campo, valor_antigo, valor_novo, usuario_id)
      values (tg_table_name, v_depois ->> 'id', v_desc, v_col, v_antes ->> v_col, v_depois ->> v_col, (select auth.uid()));
    end if;
  end loop;
  return new;
end;
$function$;

drop trigger if exists empresa_fiscal_auditoria on public.empresa_fiscal;
create trigger empresa_fiscal_auditoria after update on public.empresa_fiscal
  for each row execute function private.auditar('cnpj', 'ie', 'crt', 'codigo_municipio', 'serie_nfce', 'serie_nfe',
    'proximo_numero_nfce', 'proximo_numero_nfe', 'ambiente', 'csosn_padrao', 'pis_cofins_cst');

-- ---------------------------------------------------------------------
-- 2. Peça: CEST, origem, CSOSN e CFOP de venda
-- ---------------------------------------------------------------------
alter table public.produtos add column if not exists cest text;
alter table public.produtos add column if not exists origem smallint not null default 0;
alter table public.produtos add column if not exists csosn text;
alter table public.produtos add column if not exists cfop_venda text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'produtos_cest_valido') then
    alter table public.produtos add constraint produtos_cest_valido check (cest ~ '^[0-9]{7}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produtos_origem_valida') then
    alter table public.produtos add constraint produtos_origem_valida check (origem between 0 and 8);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produtos_csosn_valido') then
    alter table public.produtos add constraint produtos_csosn_valido check (csosn ~ '^(101|102|103|201|202|203|300|400|500|900)$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produtos_cfop_venda_valido') then
    alter table public.produtos add constraint produtos_cfop_venda_valido check (cfop_venda ~ '^[5-7][0-9]{3}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produtos_cest_tamanho') then
    alter table public.produtos add constraint produtos_cest_tamanho check (char_length(cest) <= 300);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produtos_csosn_tamanho') then
    alter table public.produtos add constraint produtos_csosn_tamanho check (char_length(csosn) <= 300);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produtos_cfop_venda_tamanho') then
    alter table public.produtos add constraint produtos_cfop_venda_tamanho check (char_length(cfop_venda) <= 300);
  end if;
end
$$;
-- (V29: em "produtos" a permissão é coluna por coluna)
grant select (cest, origem, csosn, cfop_venda), insert (cest, origem, csosn, cfop_venda),
      update (cest, origem, csosn, cfop_venda) on public.produtos to authenticated;

-- ---------------------------------------------------------------------
-- 3. Cliente e fornecedor: indicador da IE e código do município
-- ---------------------------------------------------------------------
alter table public.clientes add column if not exists indicador_ie smallint not null default 9;
alter table public.clientes add column if not exists codigo_municipio text;
alter table public.fornecedores add column if not exists codigo_municipio text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clientes_indicador_ie_valido') then
    alter table public.clientes add constraint clientes_indicador_ie_valido check (indicador_ie in (1, 2, 9));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'clientes_codigo_municipio_valido') then
    alter table public.clientes add constraint clientes_codigo_municipio_valido check (codigo_municipio ~ '^[0-9]{7}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'clientes_codigo_municipio_tamanho') then
    alter table public.clientes add constraint clientes_codigo_municipio_tamanho check (char_length(codigo_municipio) <= 300);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fornecedores_codigo_municipio_valido') then
    alter table public.fornecedores add constraint fornecedores_codigo_municipio_valido check (codigo_municipio ~ '^[0-9]{7}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fornecedores_codigo_municipio_tamanho') then
    alter table public.fornecedores add constraint fornecedores_codigo_municipio_tamanho check (char_length(codigo_municipio) <= 300);
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- 4. Atualizar o fiscal das peças por planilha (só administrador)
--    p_itens = [{"codigo": "...", "ncm": "...", "cest": "...", "csosn": "...", "cfop_venda": "...", "origem": 0}]
--    Campo vazio ou ausente não muda nada. Devolve {"atualizadas": n, "nao_encontradas": [...]}.
-- ---------------------------------------------------------------------
create or replace function public.atualizar_fiscal_pecas(p_itens jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_item    jsonb;
  v_codigo  text;
  v_n       integer := 0;
  v_faltam  text[] := '{}';
  v_achou   boolean;
  v_txt     text;
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores atualizam os dados fiscais das peças.';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then
    raise exception 'Nada para atualizar.';
  end if;
  if jsonb_array_length(p_itens) > 20000 then
    raise exception 'Planilha grande demais (máximo 20 mil linhas).';
  end if;
  for v_item in select * from jsonb_array_elements(p_itens) loop
    v_codigo := nullif(trim(v_item ->> 'codigo'), '');
    continue when v_codigo is null;
    update public.produtos p
       set ncm        = coalesce(nullif(regexp_replace(coalesce(v_item ->> 'ncm', ''), '\D', '', 'g'), ''), p.ncm),
           cest       = coalesce(nullif(regexp_replace(coalesce(v_item ->> 'cest', ''), '\D', '', 'g'), ''), p.cest),
           csosn      = coalesce(nullif(trim(coalesce(v_item ->> 'csosn', '')), ''), p.csosn),
           cfop_venda = coalesce(nullif(regexp_replace(coalesce(v_item ->> 'cfop_venda', ''), '\D', '', 'g'), ''), p.cfop_venda),
           origem     = coalesce(nullif(trim(coalesce(v_item ->> 'origem', '')), '')::smallint, p.origem)
     where lower(p.codigo) = lower(v_codigo);
    get diagnostics v_n = row_count;
    if v_n = 0 then
      v_faltam := array_append(v_faltam, v_codigo);
    end if;
  end loop;
  select count(*) into v_n
    from jsonb_array_elements(p_itens) i
    join public.produtos p on lower(p.codigo) = lower(trim(i ->> 'codigo'));
  return jsonb_build_object('atualizadas', v_n, 'nao_encontradas', to_jsonb(v_faltam));
exception
  when check_violation then
    raise exception 'A peça % tem um dado fiscal inválido (NCM 8 números, CEST 7, CSOSN 101/102/103/201/202/203/300/400/500/900, CFOP de venda começando com 5, 6 ou 7, origem 0 a 8).', v_codigo;
end;
$$;
revoke all on function public.atualizar_fiscal_pecas(jsonb) from public, anon;
grant execute on function public.atualizar_fiscal_pecas(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Notas fiscais emitidas (gravadas só pelo servidor, com a chave service_role)
-- ---------------------------------------------------------------------
create table if not exists public.notas_fiscais (
  id            bigint generated always as identity primary key,
  venda_id      bigint references public.vendas (id) on delete restrict,
  modelo        smallint not null check (modelo in (55, 65)),
  serie         smallint not null check (serie between 0 and 999),
  numero        integer check (numero > 0),
  ambiente      text not null check (ambiente in ('homologacao', 'producao')),
  situacao      text not null default 'processando'
                check (situacao in ('processando', 'autorizada', 'rejeitada', 'cancelada', 'denegada', 'erro')),
  referencia    text not null unique,
  chave         text check (chave ~ '^[0-9]{44}$'),
  protocolo     text,
  motivo        text,
  valor_total   numeric(12, 2) check (valor_total >= 0),
  xml_path      text,
  danfe_path    text,
  usuario_id    uuid references auth.users (id) on delete set null,
  criado_em     timestamptz not null default now(),
  autorizada_em timestamptz,
  cancelada_em  timestamptz,
  motivo_cancelamento text,
  unique (ambiente, modelo, serie, numero)
);
do $$
declare v_col text;
begin
  foreach v_col in array array['ambiente', 'situacao', 'referencia', 'chave', 'protocolo', 'motivo', 'xml_path',
                               'danfe_path', 'motivo_cancelamento']
  loop
    if not exists (select 1 from pg_constraint where conname = 'notas_fiscais_' || v_col || '_tamanho') then
      execute format('alter table public.notas_fiscais add constraint %I check (char_length(%I) <= %s)',
                     'notas_fiscais_' || v_col || '_tamanho', v_col,
                     case when v_col = 'motivo' then 2000 else 500 end);
    end if;
  end loop;
end
$$;
create index if not exists notas_fiscais_venda on public.notas_fiscais (venda_id);
create index if not exists notas_fiscais_usuario on public.notas_fiscais (usuario_id);
alter table public.notas_fiscais enable row level security;
drop policy if exists notas_fiscais_ver on public.notas_fiscais;
create policy notas_fiscais_ver on public.notas_fiscais for select to authenticated using ((select private.is_ativo()));
revoke all on public.notas_fiscais from anon, authenticated;
grant select on public.notas_fiscais to authenticated;

-- ---------------------------------------------------------------------
-- 6. Backup leva os dados fiscais da loja (versão 7)
-- ---------------------------------------------------------------------
create or replace function private.montar_backup()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'versao', 7,
    'gerado_em', now(),
    'perfis',                (select coalesce(jsonb_agg(t), '[]') from public.perfis t),
    'produtos',              (select coalesce(jsonb_agg(t), '[]') from public.produtos t),
    'movimentacoes',         (select coalesce(jsonb_agg(t), '[]') from public.movimentacoes t),
    'clientes',              (select coalesce(jsonb_agg(t), '[]') from public.clientes t),
    'veiculos',              (select coalesce(jsonb_agg(t), '[]') from public.veiculos t),
    'fornecedores',          (select coalesce(jsonb_agg(t), '[]') from public.fornecedores t),
    'produto_fornecedores',  (select coalesce(jsonb_agg(t), '[]') from public.produto_fornecedores t),
    'vendas',                (select coalesce(jsonb_agg(t), '[]') from public.vendas t),
    'venda_itens',           (select coalesce(jsonb_agg(t), '[]') from public.venda_itens t),
    'pedidos_compra',        (select coalesce(jsonb_agg(t), '[]') from public.pedidos_compra t),
    'pedido_itens',          (select coalesce(jsonb_agg(t), '[]') from public.pedido_itens t),
    'pedido_parcelas',       (select coalesce(jsonb_agg(t), '[]') from public.pedido_parcelas t),
    'cotacoes',              (select coalesce(jsonb_agg(t), '[]') from public.cotacoes t),
    'cotacao_itens',         (select coalesce(jsonb_agg(t), '[]') from public.cotacao_itens t),
    'despesa_categorias',    (select coalesce(jsonb_agg(t), '[]') from public.despesa_categorias t),
    'despesas_fixas',        (select coalesce(jsonb_agg(t), '[]') from public.despesas_fixas t),
    'despesas',              (select coalesce(jsonb_agg(t), '[]') from public.despesas t),
    'contas_receber',        (select coalesce(jsonb_agg(t), '[]') from public.contas_receber t),
    'recebimentos',          (select coalesce(jsonb_agg(t), '[]') from public.recebimentos t),
    'contas_bancarias',      (select coalesce(jsonb_agg(t), '[]') from public.contas_bancarias t),
    'lancamentos_bancarios', (select coalesce(jsonb_agg(t), '[]') from public.lancamentos_bancarios t),
    'garantias',             (select coalesce(jsonb_agg(t), '[]') from public.garantias t),
    'garantia_itens',        (select coalesce(jsonb_agg(t), '[]') from public.garantia_itens t),
    'consultas_placa',       (select coalesce(jsonb_agg(t), '[]') from public.consultas_placa t),
    'empresa_fiscal',        (select coalesce(jsonb_agg(t), '[]') from public.empresa_fiscal t),
    'notas_fiscais',         (select coalesce(jsonb_agg(t), '[]') from public.notas_fiscais t)
  );
$function$;
revoke all on function private.montar_backup() from public, anon, authenticated;
