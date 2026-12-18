/*
 * rota.js
 * =======
 * ENDEREÇO POR TELA: cada tela tem o seu endereço (ex.: yokohama-pecas.netlify.app/#/balcao).
 * - O F5 continua na mesma tela, dá para mandar o link de uma tela e o "voltar" do navegador funciona.
 * - Usa a parte depois do "#", então não precisa de nenhuma configuração no Netlify nem no modo offline.
 * - usePaginaNaUrl(ids): devolve [pagina, irPara]; endereço desconhecido cai no Painel.
 */
import { useCallback, useEffect, useState } from 'react'

export const PAGINA_INICIAL = 'painel'

// "#/balcao" → "balcao"; vazio ou desconhecido → Painel
export function paginaDoEndereco(hash, ids) {
  const id = String(hash || '')
    .replace(/^#\/?/, '')
    .split(/[/?]/)[0]
    .toLowerCase()
  return ids.includes(id) ? id : PAGINA_INICIAL
}

// "balcao" → "#/balcao"
export const enderecoDaPagina = (id) => '#/' + id

/** Gancho do React: a página aberta acompanha o endereço (#/...), inclusive o botão "voltar". Devolve [pagina, irPara]. */
export function usePaginaNaUrl(ids) {
  const [pagina, setPagina] = useState(() => paginaDoEndereco(window.location.hash, ids))
  useEffect(() => {
    const aoMudar = () => setPagina(paginaDoEndereco(window.location.hash, ids))
    window.addEventListener('hashchange', aoMudar)
    return () => window.removeEventListener('hashchange', aoMudar)
  }, [ids])
  const irPara = useCallback((id) => {
    setPagina(id)
    if (window.location.hash !== enderecoDaPagina(id)) window.location.hash = enderecoDaPagina(id) // entra no histórico do "voltar"
  }, [])
  return [pagina, irPara]
}
