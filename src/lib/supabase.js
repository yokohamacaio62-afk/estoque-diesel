/*
 * supabase.js
 * ===========
 * Conexão com o banco de dados (Supabase) e funções de apoio.
 *
 * - supabase: o "cliente" usado em todo o sistema para ler/gravar no banco.
 *   A URL e a chave vêm do arquivo .env (VITE_SUPABASE_URL e VITE_SUPABASE_KEY).
 * - buscarTudo(): a API devolve no máximo 1000 linhas por vez; esta função busca de
 *   1000 em 1000 até acabar. Use sempre que a lista puder passar de 1000 itens.
 * - mensagemErro(): traduz os erros mais comuns do banco para português.
 * - chamarFuncao(): chama as funções do servidor (Edge Functions: gerenciar-equipe,
 *   consulta-placa) e traduz os erros delas.
 * - fetchMonitorado (lib/offline.js): percebe quando a internet cai e volta (modo offline).
 */
import { createClient } from '@supabase/supabase-js'
import { fetchMonitorado } from './offline.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_KEY

export const configurado = Boolean(url && key && !url.includes('SEU-PROJETO'))

export const supabase = configurado ? createClient(url, key, { global: { fetch: fetchMonitorado } }) : null

// Busca todas as linhas, de 1000 em 1000 (limite padrão da API).
export async function buscarTudo(montarConsulta) {
  const passo = 1000
  let de = 0
  const todas = []
  for (;;) {
    const { data, error } = await montarConsulta().range(de, de + passo - 1)
    if (error) throw error
    todas.push(...data)
    if (data.length < passo) break
    de += passo
  }
  return todas
}

// Traduz os erros mais comuns para português.
export function mensagemErro(erro) {
  if (!erro) return 'Erro desconhecido.'
  const mensagem = erro.message || String(erro)
  if (erro.code === '23505') return 'Já existe uma peça com esse código.'
  if (erro.code === '23503') return 'Esta peça tem movimentações registradas. Em vez de excluir, marque como inativa.'
  if (erro.code === '42501' || /row-level security|permission denied/i.test(mensagem))
    return 'Você não tem permissão para fazer isso.'
  if (/Invalid login credentials/i.test(mensagem)) return 'E-mail ou senha incorretos.'
  if (/Failed to fetch|NetworkError|Load failed|sem internet|AbortError|aborted/i.test(mensagem))
    return 'Sem internet: isso só funciona com internet. Vendas, orçamentos e clientes novos funcionam offline.'
  return mensagem
}

// Chama uma função do servidor (Edge Function) e traduz os erros.
export async function chamarFuncao(nome, corpo) {
  const { data, error } = await supabase.functions.invoke(nome, { body: corpo })
  if (!error) return data
  let mensagem = error.message
  try {
    const detalhes = await error.context?.json?.()
    if (detalhes?.erro) mensagem = detalhes.erro
    else if (detalhes?.msg || detalhes?.message) mensagem = detalhes.msg || detalhes.message
  } catch (_) {
    /* mantém a mensagem original */
  }
  if (/Failed to send a request|Failed to fetch|Requested function was not found|404/i.test(mensagem))
    mensagem = `A função "${nome}" não foi encontrada no Supabase. Confira se ela foi publicada (veja o LEIA-ME).`
  if (/Invalid JWT/i.test(mensagem))
    mensagem = `O Supabase recusou o login na função. Desligue "Verify JWT" nas configurações da função ${nome}.`
  throw new Error(mensagem)
}
