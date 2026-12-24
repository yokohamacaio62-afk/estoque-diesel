/*
 * api/sistema.js — histórico de ALTERAÇÕES (auditoria) e BACKUP.
 * Cada função faz uma consulta e devolve o que o Supabase devolve ({ data, error }), salvo onde indicado.
 */
import { supabase, buscarTudo } from '../supabase.js'

/** Alterações de um período (ISO, fim exclusivo), opcionalmente de uma tabela. Devolve a lista (lança o erro). */
export const listarAlteracoes = ({ inicioISO, fimISO, tabela }) =>
  buscarTudo(() => {
    let consulta = supabase
      .from('auditoria')
      .select('*, usuario:perfis(nome)')
      .gte('em', inicioISO)
      .lt('em', fimISO)
      .order('em', { ascending: false })
    if (tabela) consulta = consulta.eq('tabela', tabela)
    return consulta
  })

export const listarBackups = () => supabase.rpc('listar_backups')

/** Conteúdo de um backup (id null = gera um agora). */
export const baixarBackup = (id) => supabase.rpc('baixar_backup', { p_id: id ?? null })
