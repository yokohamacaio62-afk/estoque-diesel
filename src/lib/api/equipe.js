/*
 * api/equipe.js — PERFIS da equipe (nome, papel, ativo) e a função do servidor gerenciar-equipe.
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, chamarFuncao } from '../supabase.js'

/** Perfil de quem entrou (ou null). */
export const buscarPerfil = (id) => supabase.from('perfis').select('*').eq('id', id).maybeSingle()

/** Equipe para listas de escolha (vendedor do cliente, filtros): id, nome e ativo. */
export const listarEquipe = () => supabase.from('perfis').select('id, nome, ativo').order('nome')

/** Só id e nome (para mostrar quem fez cada alteração). */
export const listarNomesDaEquipe = () => supabase.from('perfis').select('id, nome')

/** Equipe completa (tela Equipe). */
export const listarPerfis = () => supabase.from('perfis').select('*').order('nome')

/** Muda papel, ativo ou nome de alguém. */
export const alterarPerfil = (id, mudanca) => supabase.from('perfis').update(mudanca).eq('id', id)

/** Cria funcionário ou troca senha pela função do servidor. Devolve a resposta dela ou lança o erro já traduzido. */
export const gerenciarEquipe = (corpo) => chamarFuncao('gerenciar-equipe', corpo)
