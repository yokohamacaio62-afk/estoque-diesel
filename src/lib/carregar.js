/*
 * carregar.js
 * ===========
 * useCarregar(): busca uma lista do banco e busca de novo quando os filtros mudam.
 *
 *   const carregar = useCallback(() => listarAlteracoes({ ...filtros }), [filtros])
 *   const linhas = useCarregar(carregar, toasts)   // null = carregando · [] = nada (ou erro, com aviso)
 *
 * Se o filtro mudar antes da resposta chegar, a resposta antiga é ignorada (não aparece dado de
 * outro período na tela).
 */
import { useEffect, useState } from 'react'
import { mensagemErro } from './supabase.js'

export function useCarregar(carregar, toasts) {
  const [dados, setDados] = useState(null)
  useEffect(() => {
    let ativo = true
    setDados(null)
    carregar()
      .then((resposta) => ativo && setDados(resposta))
      .catch((erro) => {
        toasts.erro(mensagemErro(erro))
        ativo && setDados([])
      })
    return () => {
      ativo = false
    }
  }, [carregar, toasts])
  return dados
}
