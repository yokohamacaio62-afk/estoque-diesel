/*
 * offline.js
 * ==========
 * MODO OFFLINE: o sistema continua funcionando quando a internet da loja cai.
 *
 * Como funciona
 * - CONEXÃO: toda chamada ao Supabase passa por fetchMonitorado(). Se a chamada falha por falta
 *   de rede, o sistema entra em "sem internet"; a cada 10 s ele testa de novo e volta sozinho.
 * - CÓPIA LOCAL (cache): peças, clientes, veículos, bancos, equipe e orçamentos ficam guardados no
 *   navegador (IndexedDB). Com internet, a cópia é atualizada; sem internet, as telas usam a cópia.
 *   → comCache('chave', () => consulta)
 * - FILA: venda, orçamento e cliente novo feitos sem internet vão para uma fila NESTE computador
 *   e são enviados, na ordem, assim que a internet volta (sincronizar()).
 *   Cada item leva um código único (id_offline): se o envio for repetido, o banco não duplica
 *   (migração supabase/migrations/20261114000000_v14_modo_offline.sql).
 * - Cliente criado sem internet ganha um número provisório "off:…". Quando ele é enviado, o
 *   sistema troca pelo número de verdade nas vendas e orçamentos que dependem dele.
 * - Se um item da fila for recusado (ex.: estoque insuficiente porque outro computador vendeu a
 *   mesma peça), ele fica com ERRO na janela "Pendências" para tentar de novo ou descartar.
 *
 * Limites: cada computador só vê o que ele mesmo fez enquanto está sem internet. O login precisa
 * ter sido feito antes, com internet. Telas de gestão (financeiro, bancos, relatórios…) precisam de internet.
 */
import { useSyncExternalStore } from 'react'
import { registrarErro } from './monitoramento.js'

// ---------------------------------------------------------------------------- IndexedDB
const NOME_BANCO = 'estoque-diesel-offline'
let bancoPromessa = null
function abrir() {
  if (!bancoPromessa) {
    bancoPromessa = new Promise((resolve, reject) => {
      const r = indexedDB.open(NOME_BANCO, 1)
      r.onupgradeneeded = () => {
        const db = r.result
        if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache')
        if (!db.objectStoreNames.contains('fila')) db.createObjectStore('fila', { keyPath: 'id' })
        if (!db.objectStoreNames.contains('ids')) db.createObjectStore('ids')
      }
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
  }
  return bancoPromessa
}
async function op(loja, modo, fn) {
  const db = await abrir()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(loja, modo)
    const req = fn(tx.objectStore(loja))
    tx.oncomplete = () => resolve(req?.result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}
const guardar = (loja, chave, valor) => op(loja, 'readwrite', (s) => (chave === undefined ? s.put(valor) : s.put(valor, chave)))
const ler = (loja, chave) => op(loja, 'readonly', (s) => s.get(chave))
const apagar = (loja, chave) => op(loja, 'readwrite', (s) => s.delete(chave))
const todos = (loja) => op(loja, 'readonly', (s) => s.getAll())
const limpar = (loja) => op(loja, 'readwrite', (s) => s.clear())

export const lerCache = (chave) => ler('cache', chave).catch(() => undefined)
export const guardarCache = (chave, valor) => guardar('cache', chave, valor).catch(() => {})
export const limparCache = () => limpar('cache').catch(() => {})

// ---------------------------------------------------------------------------- estado da conexão
let estado = { online: true, pendentes: 0, erros: 0, enviando: false, fila: [] }
const ouvintes = new Set()
function mudar(parcial) {
  estado = { ...estado, ...parcial }
  ouvintes.forEach((f) => f())
}
export const estaOnline = () => estado.online
export function useConexao() {
  return useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f) }, () => estado)
}

const URL_SB = import.meta.env.VITE_SUPABASE_URL
const CHAVE_SB = import.meta.env.VITE_SUPABASE_KEY
let teste = null
let aoVoltar = []            // funções chamadas quando a internet volta (ex.: sincronizar)
export const quandoVoltar = (f) => { aoVoltar.push(f); return () => { aoVoltar = aoVoltar.filter((x) => x !== f) } }

function ficarOffline() {
  if (!estado.online) return
  mudar({ online: false })
  clearInterval(teste)
  teste = setInterval(testarConexao, 10000)
}
function ficarOnline() {
  clearInterval(teste); teste = null
  if (estado.online) return
  mudar({ online: true })
  aoVoltar.forEach((f) => { try { f() } catch (_) { /* ignora */ } })
}
export async function testarConexao() {
  try {
    const r = await fetch(`${URL_SB}/auth/v1/health`, { headers: { apikey: CHAVE_SB }, cache: 'no-store', signal: tempoLimite(5000) })
    if (r.status < 500) ficarOnline()
    return estado.online
  } catch (_) {
    ficarOffline()
    return false
  }
}
function tempoLimite(ms) {
  const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal
}

// fetch usado pelo cliente do Supabase: descobre sozinho quando a internet cai/volta
export async function fetchMonitorado(input, init = {}) {
  // sem internet: falha na hora (não fica esperando o navegador desistir)
  if (!estado.online && !String(input).includes('/auth/v1/health')) throw new TypeError('Failed to fetch (sem internet)')
  // limite de 30 s (rede da loja ligada mas sem internet às vezes fica "pendurada");
  // envio de foto/arquivo não tem limite
  const arquivo = typeof Blob !== 'undefined' && (init.body instanceof Blob || init.body instanceof FormData)
  const sinal = init.signal || (arquivo ? undefined : tempoLimite(30000))
  try {
    const r = await fetch(input, { ...init, signal: sinal })
    ficarOnline()
    return r
  } catch (e) {
    if (e?.name === 'AbortError' && init.signal?.aborted) throw e     // cancelado pelo próprio sistema
    ficarOffline()
    throw e
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('offline', ficarOffline)
  window.addEventListener('online', () => { testarConexao() })
  if (navigator.onLine === false) estado = { ...estado, online: false }
}

// erro de rede (e não erro do banco, como "estoque insuficiente")?
export const ehErroDeRede = (e) => {
  const m = String(e?.message || e || '')
  return /Failed to fetch|NetworkError|Load failed|network|sem internet|AbortError|aborted|fetch/i.test(m) && !e?.code
}

// Lê do servidor e guarda a cópia; sem internet, devolve a cópia guardada.
// Se a internet estiver muito lenta (8 s) e já houver cópia, mostra a cópia e atualiza depois.
export async function comCache(chave, buscar) {
  if (estado.online) {
    const busca = buscar().then((v) => { guardarCache(chave, v); return v })
    busca.catch(() => {})        // o erro é tratado abaixo; isto só evita o aviso de "erro sem tratamento"
    try {
      const copia = await lerCache(chave)
      if (copia === undefined) return await busca
      const lenta = new Promise((ok) => setTimeout(() => ok(copia), 8000))
      return await Promise.race([busca, lenta])
    } catch (e) {
      if (!ehErroDeRede(e)) throw e
    }
  }
  const c = await lerCache(chave)
  if (c !== undefined) return c
  throw new Error('Sem internet e sem cópia guardada neste computador. Abra esta tela uma vez com internet.')
}

// ---------------------------------------------------------------------------- fila
export const novoId = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16) }))
export const ehProvisorio = (id) => typeof id === 'string' && id.startsWith('off:')
export const numeroProvisorio = (id) => 'OFF-' + String(id).replace('off:', '').slice(0, 4).toUpperCase()

async function atualizarContagem() {
  const fila = (await todos('fila').catch(() => [])).sort((a, b) => a.criado_em.localeCompare(b.criado_em))
  mudar({ fila, pendentes: fila.filter((x) => x.status !== 'erro').length, erros: fila.filter((x) => x.status === 'erro').length })
  return fila
}
export const listarFila = atualizarContagem

// tipo: 'venda' | 'cliente' | 'orcamento'
export async function enfileirar(tipo, dados, resumo) {
  const item = { id: dados.id_offline || novoId(), tipo, dados, resumo, criado_em: new Date().toISOString(), status: 'pendente', erro: null }
  await guardar('fila', undefined, item)
  await atualizarContagem()
  if (estado.online) setTimeout(() => sincronizar(), 300)
  return item
}
export async function descartar(id) { await apagar('fila', id); await atualizarContagem() }
export async function tentarDeNovo(id) {
  const item = await ler('fila', id)
  if (item) { item.status = 'pendente'; item.erro = null; await guardar('fila', undefined, item) }
  await atualizarContagem()
  return sincronizar()
}

// troca "off:…" pelo número de verdade (se já foi enviado)
async function resolver(id) {
  if (!ehProvisorio(id)) return id ?? null
  const real = await ler('ids', id)
  if (real == null) throw Object.assign(new Error('Depende de um cliente/orçamento feito offline que ainda não subiu (veja o item com erro acima).'), { code: 'DEPENDE' })
  return real
}

let executores = {}
export const registrarExecutores = (e) => { executores = { ...executores, ...e } }

let rodando = null
let aoSincronizar = []
export const depoisDeSincronizar = (f) => { aoSincronizar.push(f); return () => { aoSincronizar = aoSincronizar.filter((x) => x !== f) } }

// Envia a fila, um por um, na ordem em que foram feitos.
export function sincronizar() {
  if (rodando) return rodando
  rodando = (async () => {
    let enviados = 0
    try {
      const fila = await atualizarContagem()
      if (!fila.some((x) => x.status === 'pendente')) return 0
      if (!estado.online && !(await testarConexao())) return 0
      mudar({ enviando: true })
      for (const item of fila) {
        if (item.status !== 'pendente') continue
        const exec = executores[item.tipo]
        if (!exec) continue
        try {
          const idReal = await exec(item.dados, resolver)
          if (item.dados.id_local && idReal != null) await guardar('ids', item.dados.id_local, idReal)
          await apagar('fila', item.id)
          enviados++
        } catch (e) {
          if (ehErroDeRede(e)) break               // a internet caiu de novo: para e tenta depois
          item.status = 'erro'
          item.erro = e?.message || String(e)
          // sem código = não é recusa do banco (estoque, permissão…), é defeito: registra
          if (!e?.code) registrarErro(e, { onde: 'envio do modo offline', tipo: item.tipo })
          await guardar('fila', undefined, item)
        }
        await atualizarContagem()
      }
    } finally {
      mudar({ enviando: false })
      await atualizarContagem()
      rodando = null
    }
    if (enviados) aoSincronizar.forEach((f) => { try { f(enviados) } catch (_) { /* ignora */ } })
    return enviados
  })()
  return rodando
}

// guarda o número real de um veículo criado junto com o cliente (usado pelo executor de cliente)
export const guardarIdReal = (idLocal, idReal) => guardar('ids', idLocal, idReal)

// itens da fila de um tipo (para mostrar nas telas, ex.: orçamentos e clientes ainda não enviados)
export const pendentesDo = (tipo) => estado.fila.filter((x) => x.tipo === tipo)

// ao iniciar: conta a fila e tenta enviar o que ficou
export function iniciarOffline() {
  atualizarContagem().then(() => { if (estado.online) sincronizar() })
  quandoVoltar(() => sincronizar())
  // de tempos em tempos tenta de novo (ex.: computador ficou ligado a noite toda)
  setInterval(() => { if (estado.online && estado.pendentes) sincronizar() }, 60000)
}

// Clientes e veículos cadastrados sem internet que ainda não subiram (aparecem nas buscas)
export function clientesPendentes(fila) {
  const clientes = [], veiculos = []
  for (const x of fila) {
    if (x.tipo !== 'cliente') continue
    const d = x.dados
    clientes.push({ ...d.dados, id: d.id_local, ativo: true, offline: true })
    if (d.veiculo) veiculos.push({ ...d.veiculo.dados, id: d.veiculo.id_local, cliente_id: d.id_local, ativo: true, offline: true })
  }
  return { clientes, veiculos }
}

// Orçamentos feitos sem internet que ainda não subiram (aparecem na lista de Orçamentos)
export function orcamentosPendentes(fila) {
  return fila.filter((x) => x.tipo === 'orcamento').map((x) => ({
    ...x.dados.dados, ...x.dados.exibir, id: x.dados.id_local, offline: true, status: 'aberta', criado_em: x.dados.feito_em,
    cotacao_itens: x.dados.itens.map((i, n) => ({ ...i, id: 'i' + n })),
  }))
}
