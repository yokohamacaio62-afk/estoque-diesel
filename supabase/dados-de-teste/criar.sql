-- =====================================================================
--  DADOS DE TESTE — CRIAR
--  Cria um pouco de tudo para testar o sistema: 5 peças, 5 fornecedores, 5 clientes (com veículos),
--  2 bancos, 4 vendas (uma a prazo, uma Pix no banco de teste), 2 orçamentos em aberto,
--  1 pedido de compra enviado e 4 despesas do mês.
--
--  TUDO fica marcado para ser apagado depois pelo apagar.sql (nesta mesma pasta):
--    peças com código TESTE-01 … TESTE-05 · nomes começando com [TESTE] (inclusive bancos) · observação "DADOS DE TESTE"
--
--  Como rodar: Supabase › SQL Editor › New query › cole este arquivo inteiro › Run.
--  As vendas passam pela mesma função do Balcão (registrar_venda), em nome do primeiro administrador,
--  então baixam o estoque e criam a conta a receber como uma venda de verdade.
--  Se algo der errado no meio, NADA é gravado. Rodar duas vezes é bloqueado (apague antes).
-- =====================================================================

create temp table if not exists teste_resumo (item text, quantidade int) on commit preserve rows;
truncate teste_resumo;

do $$
declare
  v_admin uuid;
  p bigint[] := '{}';   -- peças
  f bigint[] := '{}';   -- fornecedores
  c bigint[] := '{}';   -- clientes
  v bigint[] := '{}';   -- veículos
  v_id bigint;
  v_venda bigint;
  v_cot bigint;
  v_ped bigint;
  b1 bigint; b2 bigint;
  v_mes date := date_trunc('month', current_date)::date;
begin
  if exists (select 1 from public.produtos where codigo like 'TESTE-%')
     or exists (select 1 from public.contas_bancarias where nome like '[TESTE]%') then
    raise exception 'Os dados de teste já existem. Rode o apagar.sql antes de criar de novo.';
  end if;

  select id into v_admin from public.perfis where papel = 'admin' and ativo order by criado_em limit 1;
  if v_admin is null then
    raise exception 'Nenhum administrador ativo encontrado. Entre no sistema uma vez antes de rodar este arquivo.';
  end if;
  -- "logado" como o administrador só durante este bloco (as funções do sistema conferem quem está logado)
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- ------------------------------------------------------------- PEÇAS
  -- (estoque começa em 0 e entra por uma movimentação de ENTRADA, como na loja)
  insert into public.produtos (codigo, codigo_original, codigo_fabricante, descricao, marca, categoria, aplicacao,
                               localizacao, custo, preco_venda, estoque_minimo, observacoes)
  values
    ('TESTE-01', 'A6511800109', 'W 712/80', 'Filtro de óleo lubrificante', 'MANN', 'Filtros',
     E'Sprinter 311/313/415 CDI\nSprinter 515 CDI', 'A1', 38.50, 69.90, 4, 'DADOS DE TESTE'),
    ('TESTE-02', null, 'PD/2210', 'Pastilha de freio dianteira', 'Fras-le', 'Freios',
     E'Sprinter 415/515 CDI 2012+\nVolare W9', 'B1', 118.00, 219.00, 3, 'DADOS DE TESTE'),
    ('TESTE-03', null, '6PK1220', 'Correia poly-V 6PK1220', 'Gates', 'Motor',
     'Master 2.3 dCi', 'C1', 44.00, 85.00, 3, 'DADOS DE TESTE'),
    ('TESTE-04', null, 'UB-150', 'Bomba d''água', 'Urba', 'Arrefecimento',
     E'Ducato 2.3 Multijet\nDaily 35S14', 'C3', 236.00, 419.00, 2, 'DADOS DE TESTE'),
    ('TESTE-05', null, 'Y-1002AS', 'Vela aquecedora', 'NGK', 'Motor',
     'Sprinter 311/313/415 CDI', 'A4', 64.00, 119.00, 4, 'DADOS DE TESTE');
  select array_agg(id order by codigo) into p from public.produtos where codigo like 'TESTE-%';

  insert into public.movimentacoes (produto_id, tipo, quantidade, custo_unitario, documento, observacao, usuario_id, criado_em)
  select p[i], 'entrada', q, c_, 'NF TESTE-001', 'DADOS DE TESTE: estoque inicial', v_admin, now() - interval '5 days'
    from unnest(array[1,2,3,4,5], array[12,6,2,3,10], array[38.50,118.00,44.00,236.00,64.00]::numeric[]) as t(i, q, c_);

  -- ------------------------------------------------------------- FORNECEDORES
  insert into public.fornecedores (nome, contato, telefone, whatsapp, email, cidade, prazo_entrega_dias, observacoes)
  values
    ('[TESTE] Distribuidora Diesel Forte', 'Rita',   '(11) 4000-1000', '(11) 94000-1000', 'vendas@dieselforte.exemplo.com', 'São Paulo', 2, 'DADOS DE TESTE'),
    ('[TESTE] Freios & Cia Atacado',       'Jorge',  '(19) 4000-2000', '(19) 94000-2000', 'pedidos@freioscia.exemplo.com', 'Campinas',  4, 'DADOS DE TESTE'),
    ('[TESTE] Auto Peças Rota Sul',        'Márcia', '(11) 4000-3000', '(11) 94000-3000', 'contato@rotasul.exemplo.com',   'Guarulhos', 1, 'DADOS DE TESTE'),
    ('[TESTE] Importadora Motor Prime',    'Paulo',  '(13) 4000-4000', '(13) 94000-4000', 'compras@motorprime.exemplo.com','Santos',    7, 'DADOS DE TESTE'),
    ('[TESTE] Lubrificantes Paulista',     'Sônia',  '(11) 4000-5000', '(11) 94000-5000', 'sac@lubpaulista.exemplo.com',   'Osasco',    3, 'DADOS DE TESTE');
  select array_agg(id order by id) into f from public.fornecedores where nome like '[TESTE]%';

  -- quem vende cada peça (o preferencial é usado no "Gerar do estoque baixo")
  insert into public.produto_fornecedores (produto_id, fornecedor_id, codigo_fornecedor, custo, preferencial)
  values (p[1], f[1], 'DF-712',  38.50, true), (p[1], f[3], 'RS-0712', 40.00, false),
         (p[2], f[2], 'FC-2210', 118.00, true),
         (p[3], f[1], 'DF-6PK',  44.00, true),
         (p[4], f[4], 'MP-150',  236.00, true),
         (p[5], f[1], 'DF-1002', 64.00, true), (p[5], f[5], 'LP-1002', 66.00, false);

  -- ------------------------------------------------------------- CLIENTES e VEÍCULOS
  insert into public.clientes (nome, telefone, email, cidade, uf, contato, prazo_liberado, prazo_dias, limite_credito, observacoes)
  values
    ('[TESTE] Transportes Rota Sul Ltda', '(11) 98888-1234', 'frota@rotasul-transportes.exemplo.com', 'Guarulhos', 'SP', 'Sr. Paulo', true,  30, 8000, 'DADOS DE TESTE'),
    ('[TESTE] Viação Bom Caminho',        '(11) 97777-4321', 'manutencao@bomcaminho.exemplo.com',   'São Paulo', 'SP', 'Carla',     true,  28, 5000, 'DADOS DE TESTE'),
    ('[TESTE] Oficina do Zé Diesel',      '(11) 96666-1111', null,                                   'Osasco',    'SP', 'Zé',        false, 30, null, 'DADOS DE TESTE'),
    ('[TESTE] Escolar Pequeno Mundo',     '(11) 95555-2222', null,                                   'Barueri',   'SP', 'Dona Ana',  true,  15, 3000, 'DADOS DE TESTE'),
    ('[TESTE] Maria Souza (particular)',  '(11) 94444-3333', null,                                   'São Paulo', 'SP', null,        false, 30, null, 'DADOS DE TESTE');
  select array_agg(id order by id) into c from public.clientes where nome like '[TESTE]%';

  insert into public.veiculos (cliente_id, placa, marca, modelo, ano, prefixo, observacoes)
  values (c[1], 'TST1A23', 'Mercedes-Benz', 'Sprinter 415 CDI', '2019', '101', 'DADOS DE TESTE'),
         (c[1], 'TST2B34', 'Renault',       'Master 2.3 dCi',   '2020', '102', 'DADOS DE TESTE'),
         (c[2], 'TST3C45', 'Marcopolo',     'Volare W9',        '2018', null,  'DADOS DE TESTE'),
         (c[4], 'TST4D56', 'Fiat',          'Ducato 2.3 Multijet', '2017', null, 'DADOS DE TESTE');
  select array_agg(id order by id) into v from public.veiculos where placa like 'TST%' and cliente_id = any (c);

  -- ------------------------------------------------------------- BANCOS
  insert into public.contas_bancarias (nome, tipo, detalhes, padrao, saldo_inicial, saldo_inicial_em)
  values ('[TESTE] Bradesco', 'banco', 'Ag. 0000 · C/C 00000-0 · DADOS DE TESTE',
          not exists (select 1 from public.contas_bancarias where padrao), 5000.00, v_mes)
  returning id into b1;
  insert into public.contas_bancarias (nome, tipo, detalhes, padrao, saldo_inicial, saldo_inicial_em)
  values ('[TESTE] Mercado Pago', 'carteira', 'DADOS DE TESTE', false, 800.00, v_mes)
  returning id into b2;
  insert into public.lancamentos_bancarios (conta_bancaria_id, tipo, valor, descricao, data, usuario_id)
  values (b1, 'saida', 29.90, '[TESTE] Tarifa do pacote de serviços', current_date - 1, v_admin);

  -- ------------------------------------------------------------- VENDAS (pela função do Balcão)
  -- 1) Pix, Oficina do Zé, 3 dias atrás
  v_venda := public.registrar_venda(
    jsonb_build_array(jsonb_build_object('produto_id', p[1], 'quantidade', 2, 'preco_unitario', 69.90),
                      jsonb_build_object('produto_id', p[5], 'quantidade', 2, 'preco_unitario', 119.00)),
    'pix', 0, c[3], null, 'DADOS DE TESTE', null, b1);
  update public.vendas set criado_em = now() - interval '3 days' where id = v_venda;
  update public.movimentacoes set criado_em = now() - interval '3 days' where venda_id = v_venda;
  -- 2) Dinheiro, balcão sem cliente, 2 dias atrás, com desconto
  v_venda := public.registrar_venda(
    jsonb_build_array(jsonb_build_object('produto_id', p[2], 'quantidade', 1, 'preco_unitario', 219.00)),
    'dinheiro', 9.00, null, null, 'DADOS DE TESTE');
  update public.vendas set criado_em = now() - interval '2 days' where id = v_venda;
  update public.movimentacoes set criado_em = now() - interval '2 days' where venda_id = v_venda;
  -- 3) Cartão de crédito, Maria Souza, ontem
  v_venda := public.registrar_venda(
    jsonb_build_array(jsonb_build_object('produto_id', p[4], 'quantidade', 1, 'preco_unitario', 419.00)),
    'credito', 0, c[5], null, 'DADOS DE TESTE');
  update public.vendas set criado_em = now() - interval '1 day' where id = v_venda;
  update public.movimentacoes set criado_em = now() - interval '1 day' where venda_id = v_venda;
  -- 4) A PRAZO, Transportes Rota Sul (Sprinter TST1A23), hoje, vence em 15 dias → cria conta a receber
  v_venda := public.registrar_venda(
    jsonb_build_array(jsonb_build_object('produto_id', p[1], 'quantidade', 2, 'preco_unitario', 69.90),
                      jsonb_build_object('produto_id', p[2], 'quantidade', 1, 'preco_unitario', 219.00)),
    'prazo', 0, c[1], v[1], 'DADOS DE TESTE', current_date + 15);

  -- ------------------------------------------------------------- ORÇAMENTOS EM ABERTO
  insert into public.cotacoes (cliente_id, veiculo_id, subtotal, total, valido_ate, observacao, usuario_id)
  values (c[2], v[3], 638.00, 638.00, current_date + 7, 'DADOS DE TESTE', v_admin)
  returning id into v_cot;
  insert into public.cotacao_itens (cotacao_id, produto_id, codigo, descricao, quantidade, preco_unitario)
  values (v_cot, p[2], 'TESTE-02', 'Pastilha de freio dianteira', 1, 219.00),
         (v_cot, p[4], 'TESTE-04', 'Bomba d''água', 1, 419.00);

  insert into public.cotacoes (contato_nome, contato_telefone, subtotal, total, valido_ate, observacao, usuario_id)
  values ('[TESTE] Sr. Antônio', '(11) 93333-0000', 450.00, 450.00, current_date + 7, 'DADOS DE TESTE', v_admin)
  returning id into v_cot;
  insert into public.cotacao_itens (cotacao_id, produto_id, codigo, descricao, quantidade, preco_unitario)
  values (v_cot, p[3], 'TESTE-03', 'Correia poly-V 6PK1220', 2, 85.00),
         (v_cot, null, null, 'Junta do cabeçote (encomendar)', 1, 280.00);

  -- ------------------------------------------------------------- PEDIDO DE COMPRA (enviado, falta receber)
  insert into public.pedidos_compra (fornecedor_id, status, observacao, usuario_id, criado_em, enviado_em)
  values (f[1], 'enviado', 'DADOS DE TESTE', v_admin, now() - interval '1 day', now() - interval '1 day')
  returning id into v_ped;
  insert into public.pedido_itens (pedido_id, produto_id, quantidade, custo_unitario)
  values (v_ped, p[3], 6, 44.00), (v_ped, p[1], 10, 38.50);

  -- ------------------------------------------------------------- DESPESAS DO MÊS
  insert into public.despesas (descricao, categoria, valor, data, pago, pago_em, observacao, usuario_id)
  values ('[TESTE] Aluguel do galpão',      'Aluguel',             1800.00, v_mes + 4,  v_mes + 4 <= current_date,  case when v_mes + 4 <= current_date then v_mes + 4 end, 'DADOS DE TESTE', v_admin),
         ('[TESTE] Internet e telefone',    'Internet e telefone',  189.00, v_mes + 9,  v_mes + 9 <= current_date,  case when v_mes + 9 <= current_date then v_mes + 9 end, 'DADOS DE TESTE', v_admin),
         ('[TESTE] Energia elétrica',       'Energia elétrica',     410.00, current_date + 5, false, null, 'DADOS DE TESTE', v_admin),
         ('[TESTE] Escritório de contabilidade', 'Contador',        650.00, current_date + 3, false, null, 'DADOS DE TESTE', v_admin);

  insert into teste_resumo values
    ('Bancos [TESTE] (com saldo e 1 tarifa no extrato)', (select count(*) from public.contas_bancarias where nome like '[TESTE]%')),
    ('Peças (TESTE-01 a TESTE-05)', (select count(*) from public.produtos where codigo like 'TESTE-%')),
    ('Fornecedores [TESTE]', (select count(*) from public.fornecedores where nome like '[TESTE]%')),
    ('Clientes [TESTE]', (select count(*) from public.clientes where nome like '[TESTE]%')),
    ('Veículos (placas TST…)', (select count(*) from public.veiculos where cliente_id = any (c))),
    ('Vendas', (select count(*) from public.vendas where observacao = 'DADOS DE TESTE')),
    ('Contas a receber (venda a prazo)', (select count(*) from public.contas_receber cr join public.vendas vd on vd.id = cr.venda_id where vd.observacao = 'DADOS DE TESTE')),
    ('Orçamentos em aberto', (select count(*) from public.cotacoes where observacao = 'DADOS DE TESTE')),
    ('Pedido de compra enviado', (select count(*) from public.pedidos_compra where observacao = 'DADOS DE TESTE')),
    ('Despesas do mês [TESTE]', (select count(*) from public.despesas where descricao like '[TESTE]%'));
end $$;

select item as "Criado", quantidade as "Qtd" from teste_resumo;
