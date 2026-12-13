-- =====================================================================
--  DADOS DE TESTE — BANCOS  (só para quem rodou o criar.sql ANTES dele criar bancos)
--  O criar.sql novo já cria os bancos; este arquivo acrescenta os bancos a um teste já criado:
--    • [TESTE] Bradesco (padrão no Pix, se a loja ainda não tiver um padrão) com saldo inicial
--    • [TESTE] Mercado Pago (carteira) com saldo inicial
--    • a venda Pix de teste passa a entrar no [TESTE] Bradesco
--    • 1 tarifa bancária (saída) para aparecer no extrato
--  O apagar.sql apaga os bancos [TESTE] junto com o resto.
--  Como rodar: Supabase › SQL Editor › New query › cole tudo › Run (pode usar "Run without RLS").
-- =====================================================================
create temp table if not exists teste_resumo (item text, quantidade int) on commit preserve rows;
truncate teste_resumo;

do $$
declare
  v_admin uuid;
  b1 bigint; b2 bigint;
  v_mes date := date_trunc('month', current_date)::date;
begin
  if exists (select 1 from public.contas_bancarias where nome like '[TESTE]%') then
    raise exception 'Os bancos de teste já existem.';
  end if;
  select id into v_admin from public.perfis where papel = 'admin' and ativo order by criado_em limit 1;

  insert into public.contas_bancarias (nome, tipo, detalhes, padrao, saldo_inicial, saldo_inicial_em)
  values ('[TESTE] Bradesco', 'banco', 'Ag. 0000 · C/C 00000-0 · DADOS DE TESTE',
          not exists (select 1 from public.contas_bancarias where padrao), 5000.00, v_mes)
  returning id into b1;
  insert into public.contas_bancarias (nome, tipo, detalhes, padrao, saldo_inicial, saldo_inicial_em)
  values ('[TESTE] Mercado Pago', 'carteira', 'DADOS DE TESTE', false, 800.00, v_mes)
  returning id into b2;

  -- a venda Pix de teste entra no Bradesco de teste
  update public.vendas set conta_bancaria_id = b1
   where observacao like 'DADOS DE TESTE%' and forma_pagamento = 'pix' and conta_bancaria_id is null;

  insert into public.lancamentos_bancarios (conta_bancaria_id, tipo, valor, descricao, data, usuario_id)
  values (b1, 'saida', 29.90, '[TESTE] Tarifa do pacote de serviços', current_date - 1, v_admin);

  insert into teste_resumo values
    ('Bancos [TESTE]', (select count(*) from public.contas_bancarias where nome like '[TESTE]%')),
    ('Venda Pix ligada ao banco', (select count(*) from public.vendas where conta_bancaria_id = b1)),
    ('Lançamento no extrato', 1);
end $$;

select item as "Criado", quantidade as "Qtd" from teste_resumo;
