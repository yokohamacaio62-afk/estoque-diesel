/*
 * RelatorioPDF.jsx
 * ================
 * Janela "Relatório em PDF": escolhe o período (esta semana, semana passada, mês, ou datas livres)
 * e baixa o PDF. A montagem do PDF fica em lib/gerarRelatorioPDF.js (só é carregada quando clica).
 * baixarRelatorio() também é usado direto pelo atalho "relatório da semana" do Painel.
 */
import { useState } from 'react'
import Modal from './Modal.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { hojeISO, somarDias } from '../lib/util.js'
import { semanaDe } from '../lib/contas.js'

export async function baixarRelatorio(periodo, toasts) {
  try {
    const { gerarRelatorioPDF } = await import('../lib/gerarRelatorioPDF.js')
    await gerarRelatorioPDF(periodo)
    toasts.ok('Relatório baixado (veja na pasta Downloads).')
    return true
  } catch (e) {
    toasts.erro('Não foi possível gerar o relatório: ' + mensagemErro(e))
    return false
  }
}

const fimDoMes = (chave) => { const [a, m] = chave.split('-').map(Number); return somarDias(`${a}-${String(m).padStart(2, '0')}-01`, new Date(a, m, 0).getDate() - 1) }
const mesAnterior = (chave) => { const [a, m] = chave.split('-').map(Number); const d = new Date(a, m - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

export default function RelatorioPDF({ toasts, aoFechar, mes }) {
  const hoje = hojeISO()
  const esteMes = mes || hoje.slice(0, 7)
  const ATALHOS = [
    ['semana', 'Esta semana', semanaDe(hoje)],
    ['passada', 'Semana passada', semanaDe(somarDias(hoje, -7))],
    ['mes', esteMes === hoje.slice(0, 7) ? 'Este mês' : 'Mês escolhido', { de: esteMes + '-01', ate: fimDoMes(esteMes) }],
    ['mes-ant', 'Mês anterior', { de: mesAnterior(esteMes) + '-01', ate: fimDoMes(mesAnterior(esteMes)) }],
  ]
  const [atalho, setAtalho] = useState('semana')
  const [per, setPer] = useState(ATALHOS[0][2])
  const [gerando, setGerando] = useState(false)

  function escolher([k, , p]) { setAtalho(k); setPer(p) }
  async function gerar(e) {
    e.preventDefault()
    if (!per.de || !per.ate || per.de > per.ate) return toasts.erro('Confira as datas: o início tem que ser antes do fim.')
    setGerando(true)
    const ok = await baixarRelatorio(per, toasts)
    setGerando(false)
    if (ok) aoFechar()
  }

  return (
    <Modal titulo="Relatório em PDF" aoFechar={aoFechar}>
      <form className="form" onSubmit={gerar}>
        <div className="abas">
          {ATALHOS.map((a) => (
            <button type="button" key={a[0]} className={'aba' + (atalho === a[0] ? ' ativa' : '')} onClick={() => escolher(a)}>{a[1]}</button>
          ))}
        </div>
        <div className="linha-form">
          <label>De<input type="date" value={per.de} onChange={(e) => { setAtalho(''); setPer({ ...per, de: e.target.value }) }} /></label>
          <label>Até<input type="date" value={per.ate} onChange={(e) => { setAtalho(''); setPer({ ...per, ate: e.target.value }) }} /></label>
        </div>
        <p className="dica">O PDF traz: resumo (vendas, custo das peças, despesas e lucro), cada venda com as peças e preços,
          cada despesa, pagamentos a fornecedores, recebimentos e a situação das contas a pagar e a receber hoje.</p>
        <div className="acoes-form">
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={gerando}>{gerando ? 'Gerando…' : 'Baixar PDF'}</button>
        </div>
      </form>
    </Modal>
  )
}
