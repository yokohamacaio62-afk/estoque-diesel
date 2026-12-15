-- =====================================================================
--  V23 — CADASTRO COMPLETO DO FORNECEDOR (busca pelo CNPJ)
--  O CNPJ busca o cadastro na Receita (BrasilAPI, pelo navegador) e preenche: razão social, telefone,
--  e-mail e endereço. Aqui só entram as colunas novas do fornecedor (a cidade já existia).
--  As regras de acesso continuam as mesmas da tabela de fornecedores.
-- =====================================================================
alter table public.fornecedores add column if not exists razao_social text;
alter table public.fornecedores add column if not exists cep          text;
alter table public.fornecedores add column if not exists logradouro   text;   -- rua
alter table public.fornecedores add column if not exists numero       text;
alter table public.fornecedores add column if not exists complemento  text;
alter table public.fornecedores add column if not exists bairro       text;
alter table public.fornecedores add column if not exists uf           text;   -- estado (SP, MG...)
