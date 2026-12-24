/*
 * api/sessao.js — LOGIN (Supabase Auth): entrar, sair e acompanhar a sessão.
 * Como em toda a pasta api/: cada função faz UMA consulta ao banco e devolve o que o Supabase devolve.
 */
import { supabase } from '../supabase.js'

/** Entra com e-mail e senha. Devolve { data, error }. */
export const entrar = (email, senha) => supabase.auth.signInWithPassword({ email, password: senha })

/** Sessão atual (pode tentar renovar o login pela internet). Devolve { data: { session } }. */
export const obterSessao = () => supabase.auth.getSession()

/** Avisa quando a pessoa entra ou sai. Devolve { data: { subscription } } (para cancelar). */
export const aoMudarSessao = (aviso) => supabase.auth.onAuthStateChange(aviso)

/** Sai da conta. `soNesteComputador` (sem internet): sai só aqui, sem falar com o servidor. */
export const sairDaConta = (soNesteComputador = false) =>
  soNesteComputador ? supabase.auth.signOut({ scope: 'local' }) : supabase.auth.signOut()

/** Último login que o Supabase guardou neste navegador (usado sem internet), ou null. */
export function sessaoSalvaNoNavegador() {
  return JSON.parse(localStorage.getItem(supabase.auth.storageKey) || 'null')
}
