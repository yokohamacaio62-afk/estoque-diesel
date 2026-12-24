/*
 * ReceberConta.jsx
 * ================
 * RECEBER uma conta (total ou parcial): valor, forma, data e, no Pix, o banco que recebeu.
 * Função do banco registrar_recebimento().
 */
import { useEffect, useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/ui/Modal.jsx'
import OpcoesBancos from '../../components/OpcoesBancos.jsx'
import { LOJA } from '../../lib/config.js'
import { useBancos } from '../../lib/bancos.js'
import { moeda, lerDinheiro } from '../../lib/formatos.js'

import { hojeISO, dataCurta } from '../../lib/datas.js'

import { registrarRecebimento } from '../../lib/api/financeiro.js'
import { FORMAS_RECEBIMENTO, saldo } from './comum.js'

// Lança um pagamento (total ou parcial)
export default function ReceberConta({ conta, toasts, aoFechar, aoSalvar }) {
  const aberto = saldo(conta)
  const [valor, setValor] = useState(aberto.toFixed(2).replace('.', ','))
  const [forma, setForma] = useState('pix')
  const [data, setData] = useState(hojeISO())
  const [observacao, setObservacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const bancos = useBancos()
  const [bancoId, setBancoId] = useState('')
  useEffect(() => {
    if (!bancoId && bancos.length) setBancoId(String(bancos[0].id))
  }, [bancos, bancoId])

  async function salvar(evento) {
    evento.preventDefault()
    const valorNum = lerDinheiro(valor)
    if (!(valorNum > 0)) return toasts.erro('Informe o valor recebido.')
    if (valorNum > aberto + 0.001) return toasts.erro(`O valor é maior que o saldo (${moeda(aberto)}).`)
    if (forma === 'pix' && bancos.length && !bancoId) return toasts.erro('Escolha o banco que recebeu o Pix.')
    setSalvando(true)
    const { error } = await registrarRecebimento({
      p_conta_id: conta.id,
      p_valor: valorNum,
      p_forma: forma,
      p_data: data,
      p_observacao: observacao.trim() || null,
      p_conta_bancaria_id: forma === 'pix' && bancoId ? Number(bancoId) : null,
    })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(
      valorNum >= aberto
        ? `Conta da venda #${conta.venda_id} quitada.`
        : `Recebido ${moeda(valorNum)} · falta ${moeda(aberto - valorNum)}.`,
    )
    aoSalvar()
  }

  return (
    <Modal titulo={`Receber — venda #${conta.venda_id}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <p className="dica">
          <b>{conta.clientes?.nome}</b> · saldo em aberto <b>{moeda(aberto)}</b> · vencimento{' '}
          {dataCurta(conta.vencimento)}
        </p>
        <div className="linha-form tres">
          <label>
            Valor recebido (R$)
            <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} autoFocus />
          </label>
          <label>
            Forma
            <select value={forma} onChange={(e) => setForma(e.target.value)}>
              {Object.entries(FORMAS_RECEBIMENTO).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Data
            <input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} />
          </label>
        </div>
        {forma === 'pix' && bancos.length > 0 && (
          <label className="estreito">
            Banco que recebeu o Pix
            <select value={bancoId} onChange={(e) => setBancoId(e.target.value)}>
              <OpcoesBancos bancos={bancos} />
            </select>
          </label>
        )}
        <label>
          Observação
          <input
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            placeholder="opcional (ex.: comprovante Pix)"
          />
        </label>
        <p className="dica">Pode receber só uma parte: o restante continua em aberto.</p>
        <div className="acoes-form">
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Confirmar recebimento'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
