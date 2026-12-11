-- =====================================================================
--  ESTOQUE DIESEL — V16: HISTÓRICO DE ALTERAÇÕES (auditoria)
--  Guarda QUEM mudou, QUANDO, e o valor ANTES e DEPOIS de:
--   - peças:   código, descrição, custo, preço de venda, estoque mínimo, ativa
--   - clientes: liberação a prazo, prazo, limite de crédito, vendedor, ativo
--   - bancos:  nome, saldo inicial (valor e data), padrão, ativo
--   - equipe:  papel (admin/funcionário) e ativo
--   e quando uma peça, cliente ou banco é EXCLUÍDO.
--  (O estoque já tem histórico próprio em "Movimentações".)
--  Só administradores veem. Ninguém consegue apagar ou editar o histórico pelo sistema.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

create table if not exists public.auditoria (
  id           bigint generated always as identity primary key,
  tabela       text not null,          -- produtos | clientes | contas_bancarias | perfis
  registro_id  text not null,
  descricao    text,                   -- ex.: "FO-4567 · Filtro de óleo" (como estava na hora)
  campo        text not null,          -- coluna alterada, ou "(excluído)"
  valor_antigo text,
  valor_novo   text,
  usuario_id   uuid references public.perfis (id) on delete set null,
  em           timestamptz not null default now()
);
create index if not exists auditoria_em_idx       on public.auditoria (em desc);
create index if not exists auditoria_registro_idx on public.auditoria (tabela, registro_id);
create index if not exists auditoria_usuario_idx  on public.auditoria (usuario_id);

alter table public.auditoria enable row level security;
drop policy if exists auditoria_admin_ve on public.auditoria;
create policy auditoria_admin_ve on public.auditoria for select to authenticated
  using ((select private.is_admin()));
-- só leitura pelo sistema: quem grava é o gatilho abaixo
revoke all on public.auditoria from anon, authenticated;
grant select on public.auditoria to authenticated;

-- Gatilho genérico: os argumentos são as colunas que interessam.
create or replace function private.auditar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_antes  jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_depois jsonb := case when tg_op = 'UPDATE' then to_jsonb(new) end;
  v_linha  jsonb := coalesce(v_depois, v_antes);
  v_desc   text;
  v_col    text;
begin
  v_desc := case tg_table_name
    when 'produtos' then concat_ws(' · ', v_linha ->> 'codigo', v_linha ->> 'descricao')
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
$$;
revoke all on function private.auditar() from public, anon, authenticated;

drop trigger if exists produtos_auditoria on public.produtos;
create trigger produtos_auditoria after update or delete on public.produtos
  for each row execute function private.auditar('codigo', 'descricao', 'custo', 'preco_venda', 'estoque_minimo', 'ativo');

drop trigger if exists clientes_auditoria on public.clientes;
create trigger clientes_auditoria after update or delete on public.clientes
  for each row execute function private.auditar('prazo_liberado', 'prazo_dias', 'limite_credito', 'vendedor_id', 'ativo');

drop trigger if exists contas_bancarias_auditoria on public.contas_bancarias;
create trigger contas_bancarias_auditoria after update or delete on public.contas_bancarias
  for each row execute function private.auditar('nome', 'saldo_inicial', 'saldo_inicial_em', 'padrao', 'ativo');

drop trigger if exists perfis_auditoria on public.perfis;
create trigger perfis_auditoria after update on public.perfis
  for each row execute function private.auditar('papel', 'ativo');
