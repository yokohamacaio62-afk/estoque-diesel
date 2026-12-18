/*
 * PagarPedido.jsx
 * ===============
 * Janela de pagamento ao fornecedor: escolhe o banco, o valor e a data; o valor sai do saldo do banco.
 * - Sem "boleto": paga o pedido inteiro (função do banco pagar_pedido).
 * - Com "boleto" (v21): paga só aquele boleto (função pagar_parcela). Quando é o último, o pedido fica pago.
 *   Boleto vencido: campo JUROS / MULTA (v22) — valor pago = boleto + juros; o juros aparece no boleto e no extrato.
 */
import { useEffect, useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'
import { moeda, lerNumero } from '../../lib/formatos.js'
import { hojeISO, dataCurta, diasEntre } from '../../lib/datas.js'
import { useBancos, carregarSaldos } from '../../lib/bancos.js'
import { nomeBoleto } from './comum.js'

export default function PagarPedido({ pedido, boleto, valorSugerido, toasts, aoFechar, aoSalvar }) {
  const bancos = useBancos()
  const [bancoId, setBancoId] = useState('')
  const [valor, setValor] = useState(valorSugerido > 0 ? valorSugerido.toFixed(2).replace('.', ',') : '')
  const [data, setData] = useState(hojeISO())
  const [juros, setJuros] = useState('')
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
  const valorPago = boleto
    ? Math.round((Number(boleto.valor) + Math.max(0, valorJuros)) * 100) / 100
    : Math.round(lerNumero(valor) * 100) / 100
  const atraso = boleto && data > boleto.vencimento ? diasEntre(boleto.vencimento, data) : 0
  const saldo = saldos[bancoId] ?? null
  const fica = saldo !== null && valorPago > 0 ? saldo - valorPago : null

  async function salvar(evento) {
    evento.preventDefault()
    if (!bancoId) return toasts.erro(bancos.length ? 'Escolha o banco.' : 'Cadastre um banco primeiro (menu Bancos).')
    if (!(valorPago > 0)) return toasts.erro('Informe o valor pago.')
    if (boleto && !(valorJuros >= 0)) return toasts.erro('Juros inválido.')
    if (fica !== null && fica < 0 && !confirm(`O saldo do banco vai ficar negativo (${moeda(fica)}). Continuar?`))
      return
    setSalvando(true)
    const { error } = boleto
      ? await supabase.rpc('pagar_parcela', {
          p_parcela_id: boleto.id,
          p_conta_bancaria_id: Number(bancoId),
          p_valor: valorPago,
          p_data: data,
        })
      : await supabase.rpc('pagar_pedido', {
          p_pedido_id: pedido.id,
          p_conta_bancaria_id: Number(bancoId),
          p_valor: valorPago,
          p_data: data,
        })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(
      `${boleto ? `Boleto ${nomeBoleto(pedido.numero_nota, boleto.numero)}` : `Pedido #${pedido.id}`} pago: ${moeda(valorPago)} saiu do banco${boleto && valorJuros > 0 ? ` (com ${moeda(valorJuros)} de juros)` : ''}.`,
    )
    aoSalvar()
  }

  return (
    <Modal
      titulo={`${boleto ? `Pagar boleto ${nomeBoleto(pedido.numero_nota, boleto.numero)} · pedido #${pedido.id}` : `Pagar pedido #${pedido.id}`} · ${pedido.fornecedores?.nome || ''}`}
      aoFechar={aoFechar}
    >
      <form className="form" onSubmit={salvar}>
        {!bancos.length && <p className="txt-erro pequeno">Nenhum banco cadastrado. Cadastre no menu Bancos.</p>}
        <div className="linha-form tres">
          <label>
            Banco (de onde sai o dinheiro)
            <select value={bancoId} onChange={(e) => setBancoId(e.target.value)}>
              {bancos.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nome}
                  {b.padrao ? ' (padrão)' : ''}
                </option>
              ))}
            </select>
          </label>
          {boleto ? (
            <label>
              Juros / multa (R$)
              <input
                inputMode="decimal"
                value={juros}
                onChange={(e) => setJuros(e.target.value)}
                placeholder="0,00"
                autoFocus
              />
            </label>
          ) : (
            <label>
              Valor pago (R$)
              <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} autoFocus />
            </label>
          )}
          <label>
            Data
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </label>
        </div>
        {boleto && (
          <p className="dica">
            Boleto: <b>{moeda(boleto.valor)}</b>
            {valorJuros > 0 && (
              <>
                {' '}
                + <b className="txt-erro">{moeda(valorJuros)} de juros</b>
              </>
            )}{' '}
            = total pago <b>{moeda(valorPago)}</b>
          </p>
        )}
        {atraso > 0 && (
          <p className="txt-erro pequeno">
            Boleto vencido em {dataCurta(boleto.vencimento)} ({atraso} {atraso === 1 ? 'dia' : 'dias'} de atraso).
            Coloque os juros/multa cobrados.
          </p>
        )}
        {saldo !== null && (
          <p className="dica">
            Saldo do banco: <b>{moeda(saldo)}</b>
            {fica !== null && (
              <>
                {' '}
                · depois do pagamento: <b className={fica < 0 ? 'txt-erro' : ''}>{moeda(fica)}</b>
              </>
            )}
          </p>
        )}
        <p className="dica">
          {boleto
            ? `Vencimento ${dataCurta(boleto.vencimento)}.`
            : pedido.status === 'recebido'
              ? 'Valor sugerido = o que chegou × custo. Ajuste se a nota vier diferente.'
              : 'Valor sugerido = valor estimado do pedido. Ajuste se a nota vier diferente.'}
        </p>
        <div className="acoes-form">
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primario" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Confirmar pagamento'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
