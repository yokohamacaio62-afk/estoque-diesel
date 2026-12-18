/*
 * bancos.js
 * =========
 * Ajudantes dos BANCOS usados em mais de uma tela (a tela de bancos fica em pages/Bancos.jsx).
 * - useBancos(): bancos ativos para escolher no Pix (Balcão, Contas a receber, Pedidos)
 * - carregarSaldos(): saldo atual de cada banco (saldo inicial + extrato depois da data do saldo inicial)
 */
import { useEffect, useState } from 'react'
import { supabase, buscarTudo } from './supabase.js'
import { comCache } from './offline.js'

// Lista de bancos ativos para escolher no Pix (padrão primeiro). Usado no Balcão e em Contas a receber.
export function useBancos() {
  const [bancos, setBancos] = useState([])
  useEffect(() => {
    // com cópia guardada: no Pix sem internet ainda dá para escolher o banco
    comCache('bancos', async () => {
      const resposta = await supabase
        .from('contas_bancarias')
        .select('id, nome, tipo, padrao')
        .eq('ativo', true)
        .order('padrao', { ascending: false })
        .order('nome')
      if (resposta.error) throw resposta.error
      return resposta.data || []
    })
      .then(setBancos)
      .catch(() => setBancos([]))
  }, [])
  return bancos
}

// Saldo atual de cada banco: { banco_id: valor }
export async function carregarSaldos() {
  const [bancosResp, extratoLista] = await Promise.all([
    supabase.from('contas_bancarias').select('id, saldo_inicial, saldo_inicial_em'),
    buscarTudo(() => supabase.from('extrato_bancario').select('conta_bancaria_id, data, valor')),
  ])
  if (bancosResp.error) throw bancosResp.error
  const saldos = {}
  for (const banco of bancosResp.data || []) saldos[banco.id] = Number(banco.saldo_inicial || 0)
  const inicio = Object.fromEntries((bancosResp.data || []).map((x) => [x.id, x.saldo_inicial_em]))
  for (const lancamento of extratoLista)
    if (lancamento.data >= (inicio[lancamento.conta_bancaria_id] || ''))
      saldos[lancamento.conta_bancaria_id] = (saldos[lancamento.conta_bancaria_id] || 0) + Number(lancamento.valor)
  return saldos
}
