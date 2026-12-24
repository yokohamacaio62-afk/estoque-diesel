/*
 * MarcadorPedido.jsx
 * ==================
 * MARCADOR do pedido de compra (Urgente / Aguardando complemento / Produtos em falta), com data.
 * Aparece embaixo do fornecedor na lista de pedidos.
 */
import { useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/ui/Modal.jsx'
import { LOJA } from '../../lib/config.js'

import { hojeISO } from '../../lib/datas.js'

import { STATUS, MARCADORES, textoMarcador } from './comum.js'

import PagarPedido from './PagarPedido.jsx'
import BoletosPedido from './BoletosPedido.jsx'
import { alterarPedido } from '../../lib/api/pedidos.js'

// Marcador do pedido: um por vez, com a data que a pessoa escolhe (vem com hoje)
export default function MarcadorPedido({ pedido, toasts, aoMudar }) {
  const [marcador, setMarcador] = useState(pedido.marcador || '')
  const [data, setData] = useState(pedido.marcador_data || hojeISO())
  const [salvando, setSalvando] = useState(false)
  const mudou = marcador !== (pedido.marcador || '') || (marcador && data !== (pedido.marcador_data || ''))

  async function salvar() {
    if (marcador && !data) return toasts.erro('Escolha a data do marcador.')
    setSalvando(true)
    const { error } = await alterarPedido(pedido.id, {
      marcador: marcador || null,
      marcador_data: marcador ? data : null,
    })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(
      marcador
        ? `Pedido #${pedido.id} marcado: ${MARCADORES[marcador].rotulo}.`
        : `Marcador do pedido #${pedido.id} tirado.`,
    )
    aoMudar()
  }

  return (
    <div className="marcador-pedido">
      <label>
        Marcador
        <select
          value={marcador}
          onChange={(e) => {
            setMarcador(e.target.value)
            if (e.target.value && !pedido.marcador_data) setData(hojeISO())
          }}
        >
          <option value="">Sem marcador</option>
          {Object.entries(MARCADORES).map(([k, m]) => (
            <option key={k} value={k}>
              {m.rotulo}
            </option>
          ))}
        </select>
      </label>
      {marcador && (
        <label>
          Data
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </label>
      )}
      {marcador && (
        <span className={'marcador ' + MARCADORES[marcador].classe}>
          {textoMarcador({ marcador, marcador_data: data })}
        </span>
      )}
      <button type="button" className="btn mini" disabled={!mudou || salvando} onClick={salvar}>
        {salvando ? 'Salvando…' : 'Salvar marcador'}
      </button>
    </div>
  )
}
