/*
 * PagarDespesa.jsx
 * ================
 * Janela "Pagar despesa" (ou "Alterar pagamento", se já está paga): escolhe o BANCO de onde sai o dinheiro
 * (ou dinheiro do caixa, sem banco), a DATA do pagamento e os JUROS/MULTA (conta vencida).
 * O total (valor + juros) sai do saldo do banco e aparece no extrato. Função do banco: pagar_despesa() (v22).
 */
import { useEffect, useState } from 'react'
import Modal from './Modal.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { moeda, lerNumero } from '../lib/formatos.js'
import { hojeISO, dataCurta, diasEntre } from '../lib/datas.js'
import { useBancos, carregarSaldos } from '../lib/bancos.js'
import { pagarDespesa } from '../lib/despesas.js'

const DINHEIRO = 'dinheiro'

export default function PagarDespesa({ despesa, toasts, aoFechar, aoSalvar }) {
  const bancos = useBancos()
  const jaPaga = !!despesa.pago
  const [bancoId, setBancoId] = useState(
    jaPaga ? (despesa.pago_conta_bancaria_id ? String(despesa.pago_conta_bancaria_id) : DINHEIRO) : '',
  )
  const [data, setData] = useState(despesa.pago_em || hojeISO())
  const [juros, setJuros] = useState(
    Number(despesa.juros) > 0 ? Number(despesa.juros).toFixed(2).replace('.', ',') : '',
  )
  const [saldos, setSaldos] = useState({})
  const [salvando, setSalvando] = useState(false)
  useEffect(() => {
    if (!bancoId && bancos.length) setBancoId(String(bancos[0].id))
  }, [bancos, bancoId])
  useEffect(() => {
    carregarSaldos()
      .then(setSaldos)
      .catch(() => {})
  }, [])

  const valorJuros = Math.round(lerNumero(juros || '0') * 100) / 100
  const total = Number(despesa.valor) + (valorJuros > 0 ? valorJuros : 0)
  const atraso = data && despesa.data && data > despesa.data ? diasEntre(despesa.data, data) : 0
  const saldo = bancoId && bancoId !== DINHEIRO ? (saldos[bancoId] ?? null) : null
  // ao alterar um pagamento do mesmo banco, o valor antigo já saiu do saldo
  const jaSaiu =
    jaPaga && String(despesa.pago_conta_bancaria_id) === bancoId
      ? Number(despesa.valor) + Number(despesa.juros || 0)
      : 0
  const fica = saldo !== null ? saldo + jaSaiu - total : null

  async function salvar(evento) {
    evento.preventDefault()
    if (!bancoId) return toasts.erro('Escolha o banco (ou "Dinheiro").')
    if (!(valorJuros >= 0)) return toasts.erro('Juros inválido.')
    if (fica !== null && fica < 0 && !confirm(`O saldo do banco vai ficar negativo (${moeda(fica)}). Continuar?`))
      return
    setSalvando(true)
    try {
      await pagarDespesa(despesa, { bancoId: bancoId === DINHEIRO ? null : Number(bancoId), data, juros: valorJuros })
      toasts.ok(
        `${despesa.descricao}: paga em ${dataCurta(data)} · ${moeda(total)}${valorJuros > 0 ? ` (com ${moeda(valorJuros)} de juros)` : ''}.`,
      )
      aoSalvar()
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal titulo={`${jaPaga ? 'Alterar pagamento' : 'Pagar despesa'} · ${despesa.descricao}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        <p className="dica">
          Valor da despesa: <b>{moeda(despesa.valor)}</b> · vencimento {dataCurta(despesa.data)}
          {despesa.categoria ? ` · ${despesa.categoria}` : ''}
        </p>
        <div className="linha-form tres">
          <label>
            Pago com
            <select value={bancoId} onChange={(e) => setBancoId(e.target.value)} aria-label="Banco">
              {bancos.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nome}
                  {b.padrao ? ' (padrão)' : ''}
                </option>
              ))}
              <option value={DINHEIRO}>Dinheiro do caixa (não sai de banco)</option>
            </select>
          </label>
          <label>
            Data do pagamento
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} required />
          </label>
          <label>
            Juros / multa (R$)
            <input inputMode="decimal" value={juros} onChange={(e) => setJuros(e.target.value)} placeholder="0,00" />
          </label>
        </div>
        {atraso > 0 && (
          <p className="txt-erro pequeno">
            Paga com {atraso} {atraso === 1 ? 'dia' : 'dias'} de atraso (venceu {dataCurta(despesa.data)}). Se teve
            juros ou multa, coloque acima.
          </p>
        )}
        <p className="dica">
          Total pago: <b>{moeda(total)}</b>
          {valorJuros > 0 && (
            <>
              {' '}
              ({moeda(despesa.valor)} + <b className="txt-erro">{moeda(valorJuros)} de juros</b>)
            </>
          )}
          {saldo !== null && (
            <>
              {' '}
              · saldo do banco depois: <b className={fica < 0 ? 'txt-erro' : ''}>{moeda(fica)}</b>
            </>
          )}
        </p>
        <div className="acoes-form">
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={salvando}>
            {salvando ? 'Salvando…' : jaPaga ? 'Salvar pagamento' : 'Confirmar pagamento'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
