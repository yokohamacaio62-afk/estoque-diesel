-- =====================================================================
--  V28 — CORREÇÕES da revisão de bugs (dezembro/2026)
--
--  1. BACKUP COMPLETO. A cópia de segurança parou de crescer na V5: tudo o
--     que veio depois (contas a receber e recebimentos, bancos e lançamentos,
--     boletos dos pedidos, garantias, consultas de placa) NÃO estava no
--     arquivo. Agora entra tudo (versão 6 do backup). O histórico de
--     alterações (auditoria) continua de fora: é só registro, não é preciso
--     para recuperar os dados, e deixaria cada cópia muito maior.
--
--  2. RECEBIMENTO POR TRANSFERÊNCIA OU BOLETO entra no banco. Antes só o Pix
--     guardava o banco que recebeu; transferência e boleto também caem no
--     banco, mas não apareciam no extrato nem no saldo.
--
--  3. CANCELAR VENDA QUE JÁ TEM DINHEIRO RECEBIDO. Uma venda a prazo com
--     parte paga podia ser cancelada: a conta sumia, mas o dinheiro recebido
--     continuava contado, sem venda. Agora o sistema pede para desfazer os
--     recebimentos primeiro (Contas a receber › detalhes), deixando claro
--     que o cliente precisa ser devolvido ou acertado.
--
--  4. SITUAÇÃO DA GARANTIA só anda para a frente: aberta → enviada →
--     resolvida (ou cancelada antes de resolver). Antes, com duas telas
--     abertas, dava para marcar como "resolvida" uma garantia que já tinha
--     sido cancelada (e as peças já tinham voltado ao estoque). A marca
--     "deu baixa no estoque" também não muda depois de registrada.
--
--  5. AJUSTE DE ESTOQUE E CUSTO só pelo administrador, também no banco. A
--     tela já escondia essas opções do funcionário, mas o banco aceitava
--     se alguém mandasse direto (ex.: ajustar o estoque de uma peça para
--     999, ou mudar o custo dela numa entrada).
--
--  Pode rodar de novo sem problema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Backup com todas as tabelas de dados
-- ---------------------------------------------------------------------
create or replace function private.montar_backup()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'versao', 6,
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
    'consultas_placa',       (select coalesce(jsonb_agg(t), '[]') from public.consultas_placa t)
  );
$$;
revoke all on function private.montar_backup() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Recebimento: Pix, transferência e boleto guardam o banco que recebeu
-- ---------------------------------------------------------------------
create or replace function public.registrar_recebimento(
  p_conta_id bigint,
  p_valor numeric,
  p_forma text default 'dinheiro',
  p_data date default current_date,
  p_observacao text default null,
  p_conta_bancaria_id bigint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta public.contas_receber%rowtype;
  v_forma text := coalesce(p_forma, 'dinheiro');
begin
  if not (select private.is_ativo()) then
    raise exception 'Você precisa estar logado.';
  end if;
  select * into v_conta from public.contas_receber where id = p_conta_id for update;
  if not found then raise exception 'Conta não encontrada.'; end if;
  if v_conta.status <> 'aberta' then raise exception 'Esta conta não está em aberto.'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'Informe o valor recebido.'; end if;
  if round(p_valor, 2) > v_conta.valor - v_conta.valor_pago then
    raise exception 'O valor é maior que o saldo em aberto (R$ %).',
      private.brl(v_conta.valor - v_conta.valor_pago);
  end if;

  insert into public.recebimentos (conta_id, valor, forma, recebido_em, observacao, usuario_id, conta_bancaria_id)
  values (p_conta_id, round(p_valor, 2), v_forma, coalesce(p_data, current_date),
          nullif(trim(p_observacao), ''), (select auth.uid()),
          -- o dinheiro cai no banco: Pix, transferência e boleto
          case when v_forma in ('pix', 'transferencia', 'boleto') then private.banco_valido(p_conta_bancaria_id) end);
  perform private.recalcular_conta(p_conta_id);
end;
$$;
revoke all on function public.registrar_recebimento(bigint, numeric, text, date, text, bigint) from public, anon;
grant execute on function public.registrar_recebimento(bigint, numeric, text, date, text, bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Não cancela venda com dinheiro já recebido
-- ---------------------------------------------------------------------
create or replace function public.cancelar_venda(p_venda_id bigint, p_motivo text default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_status   text;
  v_recebido numeric(12,2);
begin
  if not (select private.is_admin()) then
    raise exception 'Só administradores podem cancelar vendas.';
  end if;

  select status into v_status from public.vendas where id = p_venda_id for update;
  if not found then raise exception 'Venda não encontrada.'; end if;
  if v_status = 'cancelada' then raise exception 'Esta venda já foi cancelada.'; end if;

  select coalesce(sum(r.valor), 0) into v_recebido
    from public.recebimentos r
    join public.contas_receber c on c.id = r.conta_id
   where c.venda_id = p_venda_id;
  if v_recebido > 0 then
    raise exception 'Esta venda já tem R$ % recebido do cliente. Desfaça os recebimentos em Contas a receber (e acerte com o cliente) antes de cancelar.',
      private.brl(v_recebido);
  end if;

  update public.vendas
     set status = 'cancelada', cancelada_em = now(), cancelada_por = (select auth.uid()),
         motivo_cancelamento = nullif(trim(p_motivo), '')
   where id = p_venda_id;

  insert into public.movimentacoes (produto_id, tipo, quantidade, documento, observacao, venda_id)
  select produto_id, 'entrada', quantidade, 'Venda #' || p_venda_id,
         'Cancelamento' || coalesce(': ' || nullif(trim(p_motivo), ''), ''), p_venda_id
    from public.venda_itens where venda_id = p_venda_id;
end;
$$;
revoke all on function public.cancelar_venda(bigint, text) from public, anon;
grant execute on function public.cancelar_venda(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Garantia: a situação só anda para a frente
-- ---------------------------------------------------------------------
create or replace function private.conferir_situacao_garantia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.baixou_estoque is distinct from old.baixou_estoque then
    raise exception 'A baixa no estoque da garantia não pode ser mudada depois de registrada. Cancele e faça outra.';
  end if;
  if old.status in ('resolvida', 'cancelada') then
    raise exception 'Esta garantia já está % e não pode mais mudar.', old.status;
  end if;
  if new.status is distinct from old.status
     and (old.status, new.status) not in (('aberta', 'enviada'), ('enviada', 'resolvida'),
                                         ('aberta', 'cancelada'), ('enviada', 'cancelada')) then
    raise exception 'A garantia não pode passar de % para %. Atualize a tela e tente de novo.', old.status, new.status;
  end if;
  return new;
end;
$$;
revoke all on function private.conferir_situacao_garantia() from public, anon, authenticated;

drop trigger if exists garantias_situacao on public.garantias;
create trigger garantias_situacao
  before update on public.garantias
  for each row execute function private.conferir_situacao_garantia();

-- ---------------------------------------------------------------------
-- 5. Movimentação: ajuste e custo só com administrador
--    (só vale para quem está logado; scripts rodados no painel do Supabase
--     não têm usuário e continuam funcionando)
-- ---------------------------------------------------------------------
create or replace function private.conferir_permissao_movimentacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or (select private.is_admin()) then
    return new;
  end if;
  if new.tipo = 'ajuste' then
    raise exception 'Só administradores fazem ajuste de estoque.';
  end if;
  if new.custo_unitario is not null then
    raise exception 'Só administradores informam o custo da peça.';
  end if;
  return new;
end;
$$;
revoke all on function private.conferir_permissao_movimentacao() from public, anon, authenticated;

drop trigger if exists movimentacoes_permissao on public.movimentacoes;
create trigger movimentacoes_permissao
  before insert on public.movimentacoes
  for each row execute function private.conferir_permissao_movimentacao();
