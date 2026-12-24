-- =====================================================================
--  V24 — SEGURANÇA (conferência dos "20 jeitos de um app ser hackeado")
--
--  1. LIMITE DE USO das funções que custam dinheiro (consulta de placa e IA):
--     tabela uso_funcoes + função consumir_cota, que só o servidor (service_role)
--     consegue chamar. Se uma senha vazar, não dá para gastar os créditos da loja.
--  2. TAMANHO MÁXIMO dos textos: campos curtos (nome, código, telefone...) até
--     300 letras; observações, descrições e aplicação até 5000. Impede que alguém
--     grave textos gigantes direto pela API.
--     "not valid": vale para o que for gravado daqui para frente e não confere o que
--     já existe (assim a migração nunca falha por causa de um cadastro antigo).
--
--  Pode rodar de novo sem problema (apaga a regra antiga, se houver, antes de criar).
--  Os avisos "does not exist, skipping" na primeira vez são normais.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Limite de uso
-- ---------------------------------------------------------------------
create table if not exists public.uso_funcoes (
  id        bigint generated always as identity primary key,
  usuario   uuid not null,
  funcao    text not null constraint uso_funcoes_funcao_tamanho check (char_length(funcao) <= 50),
  criado_em timestamptz not null default now()
);
create index if not exists uso_funcoes_busca on public.uso_funcoes (usuario, funcao, criado_em);

-- só o servidor usa: RLS ligado e NENHUMA regra para anon/authenticated
alter table public.uso_funcoes enable row level security;
revoke all on public.uso_funcoes from public, anon, authenticated;
grant select, insert, delete on public.uso_funcoes to service_role;

-- Conta um uso e diz se ainda está dentro do limite (true) ou não (false).
create or replace function public.consumir_cota(p_usuario uuid, p_funcao text, p_max_hora int, p_max_dia int)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_hora int;
  v_dia  int;
begin
  -- duas chamadas ao mesmo tempo do mesmo usuário esperam uma pela outra
  perform pg_advisory_xact_lock(hashtext(p_usuario::text || ':' || p_funcao));

  delete from public.uso_funcoes
   where usuario = p_usuario and funcao = p_funcao and criado_em < now() - interval '1 day';

  select count(*) filter (where criado_em > now() - interval '1 hour'), count(*)
    into v_hora, v_dia
    from public.uso_funcoes
   where usuario = p_usuario and funcao = p_funcao;

  if v_hora >= p_max_hora or v_dia >= p_max_dia then
    return false;
  end if;

  insert into public.uso_funcoes (usuario, funcao) values (p_usuario, p_funcao);
  return true;
end $$;

revoke all on function public.consumir_cota(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.consumir_cota(uuid, text, int, int) to service_role;

-- ---------------------------------------------------------------------
-- 2) Tamanho máximo dos textos
-- ---------------------------------------------------------------------
alter table public.clientes
  drop constraint if exists clientes_bairro_tamanho,
  add constraint clientes_bairro_tamanho check (char_length(bairro) <= 300) not valid,
  drop constraint if exists clientes_cep_tamanho,
  add constraint clientes_cep_tamanho check (char_length(cep) <= 300) not valid,
  drop constraint if exists clientes_cidade_tamanho,
  add constraint clientes_cidade_tamanho check (char_length(cidade) <= 300) not valid,
  drop constraint if exists clientes_complemento_tamanho,
  add constraint clientes_complemento_tamanho check (char_length(complemento) <= 300) not valid,
  drop constraint if exists clientes_contato_tamanho,
  add constraint clientes_contato_tamanho check (char_length(contato) <= 300) not valid,
  drop constraint if exists clientes_documento_tamanho,
  add constraint clientes_documento_tamanho check (char_length(documento) <= 300) not valid,
  drop constraint if exists clientes_email_tamanho,
  add constraint clientes_email_tamanho check (char_length(email) <= 300) not valid,
  drop constraint if exists clientes_ie_tamanho,
  add constraint clientes_ie_tamanho check (char_length(ie) <= 300) not valid,
  drop constraint if exists clientes_logradouro_tamanho,
  add constraint clientes_logradouro_tamanho check (char_length(logradouro) <= 300) not valid,
  drop constraint if exists clientes_nome_tamanho,
  add constraint clientes_nome_tamanho check (char_length(nome) <= 300) not valid,
  drop constraint if exists clientes_numero_tamanho,
  add constraint clientes_numero_tamanho check (char_length(numero) <= 300) not valid,
  drop constraint if exists clientes_observacoes_tamanho,
  add constraint clientes_observacoes_tamanho check (char_length(observacoes) <= 5000) not valid,
  drop constraint if exists clientes_pais_tamanho,
  add constraint clientes_pais_tamanho check (char_length(pais) <= 300) not valid,
  drop constraint if exists clientes_telefone_tamanho,
  add constraint clientes_telefone_tamanho check (char_length(telefone) <= 300) not valid,
  drop constraint if exists clientes_uf_tamanho,
  add constraint clientes_uf_tamanho check (char_length(uf) <= 300) not valid;

alter table public.contas_bancarias
  drop constraint if exists contas_bancarias_detalhes_tamanho,
  add constraint contas_bancarias_detalhes_tamanho check (char_length(detalhes) <= 5000) not valid,
  drop constraint if exists contas_bancarias_nome_tamanho,
  add constraint contas_bancarias_nome_tamanho check (char_length(nome) <= 300) not valid,
  drop constraint if exists contas_bancarias_tipo_tamanho,
  add constraint contas_bancarias_tipo_tamanho check (char_length(tipo) <= 300) not valid;

alter table public.contas_receber
  drop constraint if exists contas_receber_status_tamanho,
  add constraint contas_receber_status_tamanho check (char_length(status) <= 300) not valid;

alter table public.cotacao_itens
  drop constraint if exists cotacao_itens_codigo_tamanho,
  add constraint cotacao_itens_codigo_tamanho check (char_length(codigo) <= 300) not valid,
  drop constraint if exists cotacao_itens_descricao_tamanho,
  add constraint cotacao_itens_descricao_tamanho check (char_length(descricao) <= 5000) not valid;

alter table public.cotacoes
  drop constraint if exists cotacoes_contato_nome_tamanho,
  add constraint cotacoes_contato_nome_tamanho check (char_length(contato_nome) <= 300) not valid,
  drop constraint if exists cotacoes_contato_telefone_tamanho,
  add constraint cotacoes_contato_telefone_tamanho check (char_length(contato_telefone) <= 300) not valid,
  drop constraint if exists cotacoes_motivo_perda_tamanho,
  add constraint cotacoes_motivo_perda_tamanho check (char_length(motivo_perda) <= 5000) not valid,
  drop constraint if exists cotacoes_observacao_tamanho,
  add constraint cotacoes_observacao_tamanho check (char_length(observacao) <= 5000) not valid,
  drop constraint if exists cotacoes_status_tamanho,
  add constraint cotacoes_status_tamanho check (char_length(status) <= 300) not valid;

alter table public.despesa_categorias
  drop constraint if exists despesa_categorias_nome_tamanho,
  add constraint despesa_categorias_nome_tamanho check (char_length(nome) <= 300) not valid;

alter table public.despesas
  drop constraint if exists despesas_categoria_tamanho,
  add constraint despesas_categoria_tamanho check (char_length(categoria) <= 300) not valid,
  drop constraint if exists despesas_descricao_tamanho,
  add constraint despesas_descricao_tamanho check (char_length(descricao) <= 5000) not valid,
  drop constraint if exists despesas_observacao_tamanho,
  add constraint despesas_observacao_tamanho check (char_length(observacao) <= 5000) not valid;

alter table public.despesas_fixas
  drop constraint if exists despesas_fixas_categoria_tamanho,
  add constraint despesas_fixas_categoria_tamanho check (char_length(categoria) <= 300) not valid,
  drop constraint if exists despesas_fixas_descricao_tamanho,
  add constraint despesas_fixas_descricao_tamanho check (char_length(descricao) <= 5000) not valid;

alter table public.fornecedores
  drop constraint if exists fornecedores_bairro_tamanho,
  add constraint fornecedores_bairro_tamanho check (char_length(bairro) <= 300) not valid,
  drop constraint if exists fornecedores_cep_tamanho,
  add constraint fornecedores_cep_tamanho check (char_length(cep) <= 300) not valid,
  drop constraint if exists fornecedores_cidade_tamanho,
  add constraint fornecedores_cidade_tamanho check (char_length(cidade) <= 300) not valid,
  drop constraint if exists fornecedores_cnpj_tamanho,
  add constraint fornecedores_cnpj_tamanho check (char_length(cnpj) <= 300) not valid,
  drop constraint if exists fornecedores_complemento_tamanho,
  add constraint fornecedores_complemento_tamanho check (char_length(complemento) <= 300) not valid,
  drop constraint if exists fornecedores_contato_tamanho,
  add constraint fornecedores_contato_tamanho check (char_length(contato) <= 300) not valid,
  drop constraint if exists fornecedores_email_tamanho,
  add constraint fornecedores_email_tamanho check (char_length(email) <= 300) not valid,
  drop constraint if exists fornecedores_logradouro_tamanho,
  add constraint fornecedores_logradouro_tamanho check (char_length(logradouro) <= 300) not valid,
  drop constraint if exists fornecedores_nome_tamanho,
  add constraint fornecedores_nome_tamanho check (char_length(nome) <= 300) not valid,
  drop constraint if exists fornecedores_numero_tamanho,
  add constraint fornecedores_numero_tamanho check (char_length(numero) <= 300) not valid,
  drop constraint if exists fornecedores_observacoes_tamanho,
  add constraint fornecedores_observacoes_tamanho check (char_length(observacoes) <= 5000) not valid,
  drop constraint if exists fornecedores_razao_social_tamanho,
  add constraint fornecedores_razao_social_tamanho check (char_length(razao_social) <= 300) not valid,
  drop constraint if exists fornecedores_telefone_tamanho,
  add constraint fornecedores_telefone_tamanho check (char_length(telefone) <= 300) not valid,
  drop constraint if exists fornecedores_uf_tamanho,
  add constraint fornecedores_uf_tamanho check (char_length(uf) <= 300) not valid,
  drop constraint if exists fornecedores_whatsapp_tamanho,
  add constraint fornecedores_whatsapp_tamanho check (char_length(whatsapp) <= 300) not valid;

alter table public.lancamentos_bancarios
  drop constraint if exists lancamentos_bancarios_descricao_tamanho,
  add constraint lancamentos_bancarios_descricao_tamanho check (char_length(descricao) <= 5000) not valid,
  drop constraint if exists lancamentos_bancarios_tipo_tamanho,
  add constraint lancamentos_bancarios_tipo_tamanho check (char_length(tipo) <= 300) not valid;

alter table public.movimentacoes
  drop constraint if exists movimentacoes_cliente_fornecedor_tamanho,
  add constraint movimentacoes_cliente_fornecedor_tamanho check (char_length(cliente_fornecedor) <= 300) not valid,
  drop constraint if exists movimentacoes_documento_tamanho,
  add constraint movimentacoes_documento_tamanho check (char_length(documento) <= 300) not valid,
  drop constraint if exists movimentacoes_observacao_tamanho,
  add constraint movimentacoes_observacao_tamanho check (char_length(observacao) <= 5000) not valid,
  drop constraint if exists movimentacoes_tipo_tamanho,
  add constraint movimentacoes_tipo_tamanho check (char_length(tipo) <= 300) not valid;

alter table public.pedidos_compra
  drop constraint if exists pedidos_compra_marcador_tamanho,
  add constraint pedidos_compra_marcador_tamanho check (char_length(marcador) <= 300) not valid,
  drop constraint if exists pedidos_compra_numero_nota_tamanho,
  add constraint pedidos_compra_numero_nota_tamanho check (char_length(numero_nota) <= 300) not valid,
  drop constraint if exists pedidos_compra_observacao_tamanho,
  add constraint pedidos_compra_observacao_tamanho check (char_length(observacao) <= 5000) not valid,
  drop constraint if exists pedidos_compra_status_tamanho,
  add constraint pedidos_compra_status_tamanho check (char_length(status) <= 300) not valid;

alter table public.perfis
  drop constraint if exists perfis_email_tamanho,
  add constraint perfis_email_tamanho check (char_length(email) <= 300) not valid,
  drop constraint if exists perfis_nome_tamanho,
  add constraint perfis_nome_tamanho check (char_length(nome) <= 300) not valid,
  drop constraint if exists perfis_papel_tamanho,
  add constraint perfis_papel_tamanho check (char_length(papel) <= 300) not valid;

alter table public.produto_fornecedores
  drop constraint if exists produto_fornecedores_codigo_fornecedor_tamanho,
  add constraint produto_fornecedores_codigo_fornecedor_tamanho check (char_length(codigo_fornecedor) <= 300) not valid;

alter table public.produtos
  drop constraint if exists produtos_aplicacao_tamanho,
  add constraint produtos_aplicacao_tamanho check (char_length(aplicacao) <= 5000) not valid,
  drop constraint if exists produtos_categoria_tamanho,
  add constraint produtos_categoria_tamanho check (char_length(categoria) <= 300) not valid,
  drop constraint if exists produtos_codigo_tamanho,
  add constraint produtos_codigo_tamanho check (char_length(codigo) <= 300) not valid,
  drop constraint if exists produtos_codigo_fabricante_tamanho,
  add constraint produtos_codigo_fabricante_tamanho check (char_length(codigo_fabricante) <= 300) not valid,
  drop constraint if exists produtos_codigo_original_tamanho,
  add constraint produtos_codigo_original_tamanho check (char_length(codigo_original) <= 300) not valid,
  drop constraint if exists produtos_descricao_tamanho,
  add constraint produtos_descricao_tamanho check (char_length(descricao) <= 5000) not valid,
  drop constraint if exists produtos_foto_path_tamanho,
  add constraint produtos_foto_path_tamanho check (char_length(foto_path) <= 300) not valid,
  drop constraint if exists produtos_localizacao_tamanho,
  add constraint produtos_localizacao_tamanho check (char_length(localizacao) <= 300) not valid,
  drop constraint if exists produtos_marca_tamanho,
  add constraint produtos_marca_tamanho check (char_length(marca) <= 300) not valid,
  drop constraint if exists produtos_ncm_tamanho,
  add constraint produtos_ncm_tamanho check (char_length(ncm) <= 300) not valid,
  drop constraint if exists produtos_observacoes_tamanho,
  add constraint produtos_observacoes_tamanho check (char_length(observacoes) <= 5000) not valid,
  drop constraint if exists produtos_unidade_tamanho,
  add constraint produtos_unidade_tamanho check (char_length(unidade) <= 300) not valid;

alter table public.recebimentos
  drop constraint if exists recebimentos_forma_tamanho,
  add constraint recebimentos_forma_tamanho check (char_length(forma) <= 300) not valid,
  drop constraint if exists recebimentos_observacao_tamanho,
  add constraint recebimentos_observacao_tamanho check (char_length(observacao) <= 5000) not valid;

alter table public.veiculos
  drop constraint if exists veiculos_ano_tamanho,
  add constraint veiculos_ano_tamanho check (char_length(ano) <= 300) not valid,
  drop constraint if exists veiculos_chassi_tamanho,
  add constraint veiculos_chassi_tamanho check (char_length(chassi) <= 300) not valid,
  drop constraint if exists veiculos_combustivel_tamanho,
  add constraint veiculos_combustivel_tamanho check (char_length(combustivel) <= 300) not valid,
  drop constraint if exists veiculos_cor_tamanho,
  add constraint veiculos_cor_tamanho check (char_length(cor) <= 300) not valid,
  drop constraint if exists veiculos_marca_tamanho,
  add constraint veiculos_marca_tamanho check (char_length(marca) <= 300) not valid,
  drop constraint if exists veiculos_modelo_tamanho,
  add constraint veiculos_modelo_tamanho check (char_length(modelo) <= 300) not valid,
  drop constraint if exists veiculos_observacoes_tamanho,
  add constraint veiculos_observacoes_tamanho check (char_length(observacoes) <= 5000) not valid,
  drop constraint if exists veiculos_placa_tamanho,
  add constraint veiculos_placa_tamanho check (char_length(placa) <= 300) not valid,
  drop constraint if exists veiculos_prefixo_tamanho,
  add constraint veiculos_prefixo_tamanho check (char_length(prefixo) <= 300) not valid,
  drop constraint if exists veiculos_serie_motor_tamanho,
  add constraint veiculos_serie_motor_tamanho check (char_length(serie_motor) <= 300) not valid,
  drop constraint if exists veiculos_versao_tamanho,
  add constraint veiculos_versao_tamanho check (char_length(versao) <= 300) not valid;

alter table public.vendas
  drop constraint if exists vendas_forma_pagamento_tamanho,
  add constraint vendas_forma_pagamento_tamanho check (char_length(forma_pagamento) <= 300) not valid,
  drop constraint if exists vendas_motivo_cancelamento_tamanho,
  add constraint vendas_motivo_cancelamento_tamanho check (char_length(motivo_cancelamento) <= 5000) not valid,
  drop constraint if exists vendas_observacao_tamanho,
  add constraint vendas_observacao_tamanho check (char_length(observacao) <= 5000) not valid,
  drop constraint if exists vendas_status_tamanho,
  add constraint vendas_status_tamanho check (char_length(status) <= 300) not valid;
