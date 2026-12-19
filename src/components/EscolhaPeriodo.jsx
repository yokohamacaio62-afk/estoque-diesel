/*
 * EscolhaPeriodo.jsx
 * ==================
 * Escolha de período usada no Relatório em PDF e no Calendário de contas: botões de atalho
 * ("Esta semana", "Mês anterior"…) e os campos De / Até. Digitar uma data desmarca o atalho.
 *
 * atalhos: lista de [chave, rótulo, { de, ate }]   ·   atalho: chave marcada ('' = datas livres)
 * aoMudar(chave, periodo): chamado no clique de um atalho ou ao mudar uma data
 */
export default function EscolhaPeriodo({ atalhos, atalho, periodo, aoMudar, dentroDeForm = true }) {
  const mudarData = (campo, valor) => aoMudar('', { ...periodo, [campo]: valor })
  return (
    <>
      <div className="abas">
        {atalhos.map(([chave, rotulo, periodoDoAtalho]) => (
          <button
            type="button"
            key={chave}
            className={'aba' + (atalho === chave ? ' ativa' : '')}
            onClick={() => aoMudar(chave, periodoDoAtalho)}
          >
            {rotulo}
          </button>
        ))}
      </div>
      {/* fora de um <form>, a classe "form" dá aos campos o mesmo visual */}
      <div className={dentroDeForm ? 'linha-form' : 'linha-form form'}>
        <label>
          De
          <input type="date" value={periodo.de} onChange={(e) => mudarData('de', e.target.value)} />
        </label>
        <label>
          Até
          <input type="date" value={periodo.ate} onChange={(e) => mudarData('ate', e.target.value)} />
        </label>
      </div>
    </>
  )
}
