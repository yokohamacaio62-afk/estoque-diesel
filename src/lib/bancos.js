/*
 * bancos.js
 * =========
 * Ajudantes dos BANCOS usados em mais de uma tela (a tela de bancos fica em pages/Bancos.jsx).
 * - useBancos(): bancos ativos para escolher no Pix (Balcão, Contas a receber, Pedidos)
 * - carregarSaldos(): saldo atual de cada banco (saldo inicial + extrato depois da data do saldo inicial)
 * - useEscolhaDeBanco(): para as janelas de pagamento (despesa, pedido, boleto): bancos, banco escolhido e saldos
 * - aceitaSaldoNegativo(): pergunta antes de deixar o saldo de um banco negativo
 */
import { useEffect, useState } from 'react'
import { supabase, buscarTudo } from './supabase.js'
import { comCache } from './offline.js'
import { moeda } from './formatos.js'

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

/**
 * Banco de onde sai um pagamento (janelas Pagar despesa e Pagar pedido/boleto).
 * Começa com `bancoInicial` ou, se vazio, com o primeiro da lista (o padrão). Carrega os saldos
 * para a janela mostrar como o banco fica depois. Devolve { bancos, bancoId, setBancoId, saldos }.
 */
export function useEscolhaDeBanco(bancoInicial = '') {
  const bancos = useBancos()
  const [bancoId, setBancoId] = useState(bancoInicial)
  const [saldos, setSaldos] = useState({})
  useEffect(() => {
    if (!bancoId && bancos.length) setBancoId(String(bancos[0].id))
  }, [bancos, bancoId])
  useEffect(() => {
    carregarSaldos()
      .then(setSaldos)
      .catch(() => {}) // sem saldo, a janela só não mostra a previsão
  }, [])
  return { bancos, bancoId, setBancoId, saldos }
}

/** Saldo que fica no banco depois do pagamento: se for negativo, pergunta antes. true = pode seguir. */
export function aceitaSaldoNegativo(saldoDepois) {
  if (saldoDepois === null || saldoDepois >= 0) return true
  return confirm(`O saldo do banco vai ficar negativo (${moeda(saldoDepois)}). Continuar?`)
}
