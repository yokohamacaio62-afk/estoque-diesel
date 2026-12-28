-- =====================================================================
--  TESTES (v30): base fiscal — dados da loja, fiscal da peça e do cliente,
--  atualização do fiscal das peças por planilha.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;
\echo '== Base fiscal (V30)'

insert into public.produtos (codigo, descricao, preco_venda) values ('F30-A', 'Filtro V30', 50), ('F30-B', 'Bico V30', 300);

-- DADOS FISCAIS DA LOJA
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select count(*) = 1 from public.empresa_fiscal), 'funcionário lê os dados fiscais da loja (a pré-nota usa)');
update public.empresa_fiscal set cnpj = '11111111000111';
select teste.ok((select cnpj is null from public.empresa_fiscal), 'mas não muda nada');
select teste.erro($q$insert into public.empresa_fiscal (id) values (2)$q$, '', 'ninguém cria uma segunda linha');

select teste.como('11111111-1111-1111-1111-111111111111');
update public.empresa_fiscal
   set razao_social = 'YOKOHAMA PECAS LTDA', cnpj = '12345678000195', ie = '123456789012', crt = 1,
       cep = '01001000', logradouro = 'Rua A', numero = '10', bairro = 'Centro', municipio = 'São Paulo',
       codigo_municipio = '3550308', uf = 'SP', serie_nfce = 2, proximo_numero_nfce = 15001;
select teste.ok((select cnpj = '12345678000195' and serie_nfce = 2 and ambiente = 'homologacao' and csosn_padrao = '102'
                   from public.empresa_fiscal), 'administrador grava (começa em homologação, CSOSN padrão 102)');
select teste.ok((select informacoes_complementares like '%SIMPLES NACIONAL%' from public.empresa_fiscal), 'já vem com o texto obrigatório do Simples');
select teste.ok((select count(*) >= 3 from public.auditoria where tabela = 'empresa_fiscal'), 'mudanças nos dados fiscais ficam no histórico');
select teste.erro($q$update public.empresa_fiscal set cnpj = '123'$q$, 'check', 'CNPJ precisa ter 14 números');
select teste.erro($q$update public.empresa_fiscal set codigo_municipio = '355'$q$, 'check', 'código do município tem 7 números');
select teste.erro($q$update public.empresa_fiscal set ambiente = 'teste'$q$, 'check', 'ambiente só homologação ou produção');
select teste.erro($q$update public.empresa_fiscal set csosn_padrao = '999'$q$, 'check', 'CSOSN só os do Simples');

-- PEÇA
update public.produtos set cest = '0100100', origem = 0, csosn = '500', cfop_venda = '5405' where codigo = 'F30-A';
select teste.ok((select cest = '0100100' and csosn = '500' from public.produtos where codigo = 'F30-A'), 'peça guarda CEST, origem, CSOSN e CFOP de venda');
select teste.erro($q$update public.produtos set cest = '12' where codigo = 'F30-A'$q$, 'check', 'CEST tem 7 números');
select teste.erro($q$update public.produtos set cfop_venda = '1102' where codigo = 'F30-A'$q$, 'check', 'CFOP de venda começa com 5, 6 ou 7');
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select cest = '0100100' from public.produtos where codigo = 'F30-A'), 'funcionário lê o fiscal da peça (só o custo é escondido)');

-- CLIENTE
select teste.como('11111111-1111-1111-1111-111111111111');
insert into public.clientes (nome, documento, indicador_ie, codigo_municipio) values ('Cliente V30', '12345678000195', 1, '3550308');
select teste.ok((select indicador_ie = 1 from public.clientes where nome = 'Cliente V30'), 'cliente guarda o indicador da IE');
insert into public.clientes (nome) values ('Consumidor V30');
select teste.ok((select indicador_ie = 9 from public.clientes where nome = 'Consumidor V30'), 'sem informar, o cliente é "não contribuinte" (9)');
select teste.erro($q$update public.clientes set indicador_ie = 5 where nome = 'Cliente V30'$q$, 'check', 'indicador da IE só 1, 2 ou 9');

-- ATUALIZAR POR PLANILHA
select teste.ok((
  select (r ->> 'atualizadas')::int = 2 and r -> 'nao_encontradas' = '["NAO-EXISTE"]'::jsonb
    from public.atualizar_fiscal_pecas('[{"codigo": "f30-a", "ncm": "8421.23.00", "cest": ""},
                                          {"codigo": "F30-B", "ncm": "84099190", "csosn": "102", "origem": "2"},
                                          {"codigo": "NAO-EXISTE", "ncm": "84099190"}]'::jsonb) r
), 'planilha: atualiza pelo código (sem ligar para maiúsculas) e lista o que não achou');
select teste.ok((select ncm = '84212300' and cest = '0100100' from public.produtos where codigo = 'F30-A'),
  'tira os pontos do NCM e campo vazio não apaga o que já tinha');
select teste.ok((select csosn = '102' and origem = 2 from public.produtos where codigo = 'F30-B'), 'grava CSOSN e origem');
select teste.erro($q$select public.atualizar_fiscal_pecas('[{"codigo": "F30-B", "csosn": "999"}]'::jsonb)$q$, 'F30-B',
  'dado inválido na planilha avisa qual peça');
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.erro($q$select public.atualizar_fiscal_pecas('[{"codigo": "F30-B", "ncm": "84099190"}]'::jsonb)$q$, 'Só administradores',
  'funcionário não atualiza o fiscal por planilha');

-- NOTAS FISCAIS: só o servidor grava
select teste.como('11111111-1111-1111-1111-111111111111');
select teste.erro($q$insert into public.notas_fiscais (modelo, serie, ambiente, referencia) values (65, 1, 'homologacao', 'x')$q$,
  'permission denied', 'nem o administrador grava nota pelo site (só o servidor)');
select teste.ok((select count(*) = 0 from public.notas_fiscais), 'administrador lê a lista de notas');
reset role;
insert into public.notas_fiscais (modelo, serie, numero, ambiente, referencia, situacao) values (65, 1, 1, 'homologacao', 'ref-1', 'autorizada');
select teste.erro($q$insert into public.notas_fiscais (modelo, serie, numero, ambiente, referencia) values (65, 1, 1, 'homologacao', 'ref-2')$q$,
  'duplicate', 'o mesmo número não sai duas vezes na mesma série');
select teste.como('22222222-2222-2222-2222-222222222222');
select teste.ok((select count(*) = 1 from public.notas_fiscais), 'funcionário vê as notas emitidas');
select teste.erro($q$update public.notas_fiscais set situacao = 'cancelada'$q$, 'permission denied', 'e não muda nenhuma');

-- BACKUP
reset role;
select teste.ok((select jsonb_array_length(private.montar_backup() -> 'empresa_fiscal') = 1
                   and jsonb_array_length(private.montar_backup() -> 'notas_fiscais') = 1), 'o backup leva os dados fiscais da loja e as notas');

\echo 'BASE FISCAL OK'
