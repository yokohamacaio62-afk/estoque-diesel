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
      const r = await supabase.from('contas_bancarias').select('id, nome, tipo, padrao').eq('ativo', true)
        .order('padrao', { ascending: false }).order('nome')
      if (r.error) throw r.error
      return r.data || []
    }).then(setBancos).catch(() => setBancos([]))
  }, [])
  return bancos
}

// Saldo atual de cada banco: { banco_id: valor }
export async function carregarSaldos() {
  const [b, e] = await Promise.all([
    supabase.from('contas_bancarias').select('id, saldo_inicial, saldo_inicial_em'),
    buscarTudo(() => supabase.from('extrato_bancario').select('conta_bancaria_id, data, valor')),
  ])
  if (b.error) throw b.error
  const m = {}
  for (const x of b.data || []) m[x.id] = Number(x.saldo_inicial || 0)
  const inicio = Object.fromEntries((b.data || []).map((x) => [x.id, x.saldo_inicial_em]))
  for (const l of e) if (l.data >= (inicio[l.conta_bancaria_id] || '')) m[l.conta_bancaria_id] = (m[l.conta_bancaria_id] || 0) + Number(l.valor)
  return m
}
