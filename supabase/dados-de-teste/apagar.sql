-- =====================================================================
--  DADOS DE TESTE — APAGAR
--  Apaga SÓ o que é de teste. Não mexe em nenhum dado de verdade da loja.
--
--  Conta como "de teste":
--    • peças com código começando com TESTE-  (as do criar.sql)
--    • clientes, fornecedores e bancos com nome começando com [TESTE]  (e os veículos desses clientes,
--      os lançamentos desses bancos)
--    • despesas com descrição começando com [TESTE]
--    • vendas, orçamentos e pedidos com a observação "DADOS DE TESTE", ou feitos para um cliente /
--      fornecedor de teste, ou só com peças de teste (inclui o que a pessoa testou no sistema)
--  DICA para quem for testar: se cadastrar algo NOVO para testar, comece o nome com [TESTE]
--  (ou o código da peça com TESTE-) que este arquivo também apaga.
--
--  Segurança: se uma VENDA tiver peça de verdade junto (ou um pedido de fornecedor de teste já tiver
--  recebido peça de verdade), o arquivo PARA sem apagar nada e diz o número dela: isso mexeu no estoque
--  real, então você confere pelo sistema primeiro.
--  O histórico de Alterações das peças/clientes de teste também é limpo.
--
--  Como rodar: Supabase › SQL Editor › New query › cole este arquivo inteiro › Run.
--  Se algo der errado no meio, NADA é apagado.
-- =====================================================================

create temp table if not exists teste_resumo (item text, quantidade int) on commit preserve rows;
truncate teste_resumo;

do $$
declare
  p bigint[]; c bigint[]; f bigint[]; v bigint[]; vd bigint[]; ct bigint[]; pd bigint[]; b bigint[];
  v_mistas text;
  n int;
begin
  select coalesce(array_agg(id), '{}') into p from public.produtos where codigo like 'TESTE-%';
  select coalesce(array_agg(id), '{}') into c from public.clientes where nome like '[TESTE]%';
  select coalesce(array_agg(id), '{}') into f from public.fornecedores where nome like '[TESTE]%';
  select coalesce(array_agg(id), '{}') into v from public.veiculos where cliente_id = any (c);
  select coalesce(array_agg(id), '{}') into b from public.contas_bancarias where nome like '[TESTE]%';

  -- vendas de teste: marcadas, ou de cliente de teste, ou com peça de teste
  select coalesce(array_agg(distinct x.id), '{}') into vd from public.vendas x
   where x.observacao like 'DADOS DE TESTE%' or x.cliente_id = any (c) or x.veiculo_id = any (v)
      or x.conta_bancaria_id = any (b)
      or exists (select 1 from public.venda_itens i where i.venda_id = x.id and i.produto_id = any (p));

  -- venda que também tem peça DE VERDADE: não apaga nada e avisa
  select string_agg('#' || x.id, ', ' order by x.id) into v_mistas from public.vendas x
   where x.id = any (vd) and x.status <> 'cancelada'   -- cancelada já devolveu o estoque: pode apagar
     and exists (select 1 from public.venda_itens i where i.venda_id = x.id and not (i.produto_id = any (p)));
  if v_mistas is not null then
    raise exception 'As vendas % misturam teste com coisa de verdade (peça ou banco de verdade). Cancele-as pelo Balcão (Vendas realizadas) e rode de novo. Nada foi apagado.', v_mistas;
  end if;

  select coalesce(array_agg(distinct x.id), '{}') into ct from public.cotacoes x
   where x.observacao like 'DADOS DE TESTE%' or x.cliente_id = any (c) or x.veiculo_id = any (v)
      or x.contato_nome like '[TESTE]%' or x.venda_id = any (vd)
      or (exists (select 1 from public.cotacao_itens i where i.cotacao_id = x.id and i.produto_id = any (p))
          and not exists (select 1 from public.cotacao_itens i where i.cotacao_id = x.id and i.produto_id is not null and not (i.produto_id = any (p))));

  select coalesce(array_agg(distinct x.id), '{}') into pd from public.pedidos_compra x
   where x.observacao like 'DADOS DE TESTE%' or x.fornecedor_id = any (f) or x.pago_conta_bancaria_id = any (b)
      or (exists (select 1 from public.pedido_itens i where i.pedido_id = x.id and i.produto_id = any (p))
          and not exists (select 1 from public.pedido_itens i where i.pedido_id = x.id and not (i.produto_id = any (p))));
  -- boleto (v21) pago com banco de teste: o pedido vai junto
  if to_regclass('public.pedido_parcelas') is not null then
    select coalesce(array_agg(distinct x), '{}') into pd
      from (select unnest(pd) union select pp.pedido_id from public.pedido_parcelas pp where pp.conta_bancaria_id = any (b)) t(x);
  end if;

  -- pedido de fornecedor de teste que JÁ RECEBEU peça de verdade (mexeu no estoque real): avisa e para
  select string_agg('#' || x.id, ', ' order by x.id) into v_mistas from public.pedidos_compra x
   where x.id = any (pd)
     and exists (select 1 from public.pedido_itens i where i.pedido_id = x.id and not (i.produto_id = any (p))
                   and (x.status = 'recebido' or coalesce(i.quantidade_recebida, 0) > 0));
  if v_mistas is not null then
    raise exception 'Os pedidos de compra % receberam peças de verdade de um fornecedor de teste. Confira esses pedidos antes de apagar. Nada foi apagado.', v_mistas;
  end if;

  -- pagamento de conta DE VERDADE recebido num banco de teste: avisa e para
  select string_agg('#' || r.id, ', ' order by r.id) into v_mistas from public.recebimentos r
    join public.contas_receber cr on cr.id = r.conta_id
   where r.conta_bancaria_id = any (b) and not (cr.venda_id = any (vd));
  if v_mistas is not null then
    raise exception 'Os recebimentos % (de contas de verdade) entraram num banco de teste. Estorne-os em Contas a receber e rode de novo. Nada foi apagado.', v_mistas;
  end if;

  -- despesa DE VERDADE paga com banco de teste (v22): avisa e para
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'despesas' and column_name = 'pago_conta_bancaria_id') then
    select string_agg(d.descricao || ' (' || to_char(d.data, 'DD/MM') || ')', ', ') into v_mistas from public.despesas d
     where d.pago_conta_bancaria_id = any (b) and d.descricao not like '[TESTE]%';
    if v_mistas is not null then
      raise exception 'As despesas % (de verdade) foram pagas com um banco de teste. Desfaça o pagamento delas no Financeiro e rode de novo. Nada foi apagado.', v_mistas;
    end if;
  end if;

  -- ordem: o que depende primeiro
  delete from public.cotacoes where id = any (ct);                         -- itens vão junto
  get diagnostics n = row_count; insert into teste_resumo values ('Orçamentos', n);
  delete from public.movimentacoes where venda_id = any (vd) or pedido_id = any (pd) or produto_id = any (p);
  get diagnostics n = row_count; insert into teste_resumo values ('Movimentações de estoque', n);
  delete from public.vendas where id = any (vd);                           -- itens, contas a receber e recebimentos vão junto
  get diagnostics n = row_count; insert into teste_resumo values ('Vendas (e contas a receber)', n);
  delete from public.pedido_itens where produto_id = any (p);              -- peça de teste em pedido de verdade
  delete from public.pedidos_compra where id = any (pd);
  get diagnostics n = row_count; insert into teste_resumo values ('Pedidos de compra', n);
  delete from public.despesas where descricao like '[TESTE]%';
  get diagnostics n = row_count; insert into teste_resumo values ('Despesas', n);
  delete from public.lancamentos_bancarios where conta_bancaria_id = any (b) or descricao like '[TESTE]%';
  get diagnostics n = row_count; insert into teste_resumo values ('Lançamentos de banco', n);
  delete from public.contas_bancarias where id = any (b);
  get diagnostics n = row_count; insert into teste_resumo values ('Bancos', n);
  delete from public.veiculos where id = any (v);
  get diagnostics n = row_count; insert into teste_resumo values ('Veículos', n);
  delete from public.produtos where id = any (p);                          -- fornecedores das peças vão junto
  get diagnostics n = row_count; insert into teste_resumo values ('Peças', n);
  delete from public.clientes where id = any (c);
  get diagnostics n = row_count; insert into teste_resumo values ('Clientes', n);
  delete from public.fornecedores where id = any (f);
  get diagnostics n = row_count; insert into teste_resumo values ('Fornecedores', n);

  -- histórico de Alterações das peças, clientes e bancos de teste (inclusive o "(excluído)" de agora há pouco)
  delete from public.auditoria
   where (tabela = 'produtos' and registro_id = any (select x::text from unnest(p) x))
      or (tabela = 'clientes' and registro_id = any (select x::text from unnest(c) x))
      or (tabela = 'contas_bancarias' and registro_id = any (select x::text from unnest(b) x));
  get diagnostics n = row_count; insert into teste_resumo values ('Linhas do histórico de Alterações', n);
end $$;

select item as "Apagado", quantidade as "Qtd" from teste_resumo;
