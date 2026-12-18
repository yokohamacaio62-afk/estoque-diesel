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
import { hojeISO, somarDias } from '../lib/datas.js'
import { semanaDe } from '../lib/contas.js'

export async function baixarRelatorio(periodo, toasts) {
  try {
    const { gerarRelatorioPDF } = await import('../lib/gerarRelatorioPDF.js')
    await gerarRelatorioPDF(periodo)
    toasts.ok('Relatório baixado (veja na pasta Downloads).')
    return true
  } catch (erro) {
    toasts.erro('Não foi possível gerar o relatório: ' + mensagemErro(erro))
    return false
  }
}

const fimDoMes = (chave) => {
  const [ano, mes] = chave.split('-').map(Number)
  return somarDias(`${ano}-${String(mes).padStart(2, '0')}-01`, new Date(ano, mes, 0).getDate() - 1)
}
const mesAnterior = (chave) => {
  const [ano, mes] = chave.split('-').map(Number)
  const data = new Date(ano, mes - 2, 1)
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`
}

export default function RelatorioPDF({ toasts, aoFechar, mes }) {
  const hoje = hojeISO()
  const esteMes = mes || hoje.slice(0, 7)
  const ATALHOS = [
    ['semana', 'Esta semana', semanaDe(hoje)],
    ['passada', 'Semana passada', semanaDe(somarDias(hoje, -7))],
    [
      'mes',
      esteMes === hoje.slice(0, 7) ? 'Este mês' : 'Mês escolhido',
      { de: esteMes + '-01', ate: fimDoMes(esteMes) },
    ],
    ['mes-ant', 'Mês anterior', { de: mesAnterior(esteMes) + '-01', ate: fimDoMes(mesAnterior(esteMes)) }],
  ]
  const [atalho, setAtalho] = useState('semana')
  const [periodoEscolhido, setPeriodoEscolhido] = useState(ATALHOS[0][2])
  const [gerando, setGerando] = useState(false)

  function escolher([k, , p]) {
    setAtalho(k)
    setPeriodoEscolhido(p)
  }
  async function gerar(evento) {
    evento.preventDefault()
    if (!periodoEscolhido.de || !periodoEscolhido.ate || periodoEscolhido.de > periodoEscolhido.ate)
      return toasts.erro('Confira as datas: o início tem que ser antes do fim.')
    setGerando(true)
    const ok = await baixarRelatorio(periodoEscolhido, toasts)
    setGerando(false)
    if (ok) aoFechar()
  }

  return (
    <Modal titulo="Relatório em PDF" aoFechar={aoFechar}>
      <form className="form" onSubmit={gerar}>
        <div className="abas">
          {ATALHOS.map((opcao) => (
            <button
              type="button"
              key={opcao[0]}
              className={'aba' + (atalho === opcao[0] ? ' ativa' : '')}
              onClick={() => escolher(opcao)}
            >
              {opcao[1]}
            </button>
          ))}
        </div>
        <div className="linha-form">
          <label>
            De
            <input
              type="date"
              value={periodoEscolhido.de}
              onChange={(e) => {
                setAtalho('')
                setPeriodoEscolhido({ ...periodoEscolhido, de: e.target.value })
              }}
            />
          </label>
          <label>
            Até
            <input
              type="date"
              value={periodoEscolhido.ate}
              onChange={(e) => {
                setAtalho('')
                setPeriodoEscolhido({ ...periodoEscolhido, ate: e.target.value })
              }}
            />
          </label>
        </div>
        <p className="dica">
          O PDF traz: resumo (vendas, custo das peças, despesas e lucro), cada venda com as peças e preços, cada
          despesa, pagamentos a fornecedores, recebimentos e a situação das contas a pagar e a receber hoje.
        </p>
        <div className="acoes-form">
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={gerando}>
            {gerando ? 'Gerando…' : 'Baixar PDF'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
