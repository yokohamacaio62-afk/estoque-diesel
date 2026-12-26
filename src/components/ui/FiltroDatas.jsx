/*
 * FiltroDatas.jsx
 * ===============
 * "De [data]  Até [data]" na barra de filtros das listas: vendas, orçamentos, movimentações,
 * alterações e relatórios. (No Relatório em PDF e no Calendário de contas, com os atalhos
 * "Esta semana", "Mês anterior"…, use EscolhaPeriodo.jsx.)
 */
export default function FiltroDatas({ de, ate, aoMudarDe, aoMudarAte }) {
  return (
    <>
      <label className="campo-data">
        De <input type="date" value={de} onChange={(e) => aoMudarDe(e.target.value)} />
      </label>
      <label className="campo-data">
        Até <input type="date" value={ate} onChange={(e) => aoMudarAte(e.target.value)} />
      </label>
    </>
  )
}
