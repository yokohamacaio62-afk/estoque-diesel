/*
 * ReceberPedido.jsx
 * =================
 * RECEBER A MERCADORIA de um pedido de compra: quanto chegou de cada peça, IMPOSTO (%) e NCM.
 * A função do banco receber_pedido() dá entrada no estoque; o custo que entra já soma o imposto,
 * e o NCM informado vai para o cadastro da peça.
 */
import { useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/ui/Modal.jsx'
import { LOJA } from '../../lib/config.js'
import { moeda, qtd, lerNumero } from '../../lib/formatos.js'

import { formatarNCM, limparNCM } from '../../lib/documentos.js'
import { STATUS, MARCADORES, custoComImposto } from './comum.js'

import PagarPedido from './PagarPedido.jsx'
import BoletosPedido from './BoletosPedido.jsx'
import { receberPedido } from '../../lib/api/pedidos.js'

export default function ReceberPedido({ pedido, toasts, aoFechar, aoSalvar }) {
  const [nota, setNota] = useState('')
  const [linhas, setLinhas] = useState(() =>
    pedido.pedido_itens.map((i) => ({
      item: i,
      recebido: String(i.quantidade).replace('.', ','),
      custo: i.custo_unitario != null ? String(i.custo_unitario).replace('.', ',') : '',
      // imposto da nota: o já informado; se nada, o IPI do pedido (v26), que dá para mudar aqui
      imposto: Number(i.imposto_pct || i.ipi_pct) ? String(Number(i.imposto_pct || i.ipi_pct)).replace('.', ',') : '',
      ncm: formatarNCM(i.ncm || i.produtos?.ncm),
    })),
  )
  const [salvando, setSalvando] = useState(false)
  const alterar = (id, k, v) => setLinhas((l) => l.map((x) => (x.item.id === id ? { ...x, [k]: v } : x)))

  async function confirmar() {
    const itens = linhas.map((linha) => ({
      item_id: linha.item.id,
      quantidade_recebida: lerNumero(linha.recebido) || 0,
      custo_unitario: linha.custo.trim() ? lerNumero(linha.custo) : null,
      imposto_pct: linha.imposto.trim() ? lerNumero(linha.imposto) : 0,
      ncm: limparNCM(linha.ncm) || null,
    }))
    if (itens.some((i) => !(i.quantidade_recebida >= 0) || (i.custo_unitario !== null && !(i.custo_unitario >= 0))))
      return toasts.erro('Confira os valores.')
    if (itens.some((i) => !(i.imposto_pct >= 0 && i.imposto_pct <= 100)))
      return toasts.erro('O imposto vai de 0 a 100%.')
    const ncmRuim = linhas.find((l) => limparNCM(l.ncm) && limparNCM(l.ncm).length !== 8)
    if (ncmRuim)
      return toasts.erro(
        `O NCM de ${ncmRuim.item.produtos?.codigo || 'uma peça'} precisa ter 8 números (ex.: 8421.23.00).`,
      )
    setSalvando(true)
    const { error } = await receberPedido({
      p_pedido_id: pedido.id,
      p_itens: itens,
      p_nota: nota.trim() || null,
    })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Mercadoria do pedido #${pedido.id} lançada no estoque.`)
    aoSalvar()
  }

  return (
    <Modal titulo={`Receber pedido #${pedido.id}`} aoFechar={aoFechar} largo>
      <div className="form">
        <p className="dica">
          Confira o que chegou. A quantidade recebida entra no estoque. O <b>custo final</b> (custo da NF + imposto)
          vira o custo atual da peça, e o NCM informado vai para o cadastro dela.
        </p>
        <label className="estreito">
          Nº da nota fiscal
          <input value={nota} onChange={(e) => setNota(e.target.value)} autoFocus />
        </label>
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead>
              <tr>
                <th>Peça</th>
                <th className="num">Pedido</th>
                <th className="num">Chegou</th>
                <th className="num">Custo un. (NF)</th>
                <th className="num">Imposto %</th>
                <th className="num">Custo final</th>
                <th>NCM</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((linha) => {
                const custo = lerNumero(linha.custo),
                  impostoPct = lerNumero(linha.imposto) || 0
                return (
                  <tr key={linha.item.id}>
                    <td>
                      <span className="codigo">{linha.item.produtos?.codigo}</span> {linha.item.produtos?.descricao}
                    </td>
                    <td className="num">{qtd(linha.item.quantidade)}</td>
                    <td className="num">
                      <input
                        className="inline num-input"
                        inputMode="decimal"
                        aria-label="Quantidade que chegou"
                        value={linha.recebido}
                        onChange={(e) => alterar(linha.item.id, 'recebido', e.target.value)}
                      />
                    </td>
                    <td className="num">
                      <input
                        className="inline num-input"
                        inputMode="decimal"
                        aria-label="Custo da nota"
                        value={linha.custo}
                        onChange={(e) => alterar(linha.item.id, 'custo', e.target.value)}
                      />
                    </td>
                    <td className="num">
                      <input
                        className="inline num-input curto"
                        inputMode="decimal"
                        placeholder="0"
                        aria-label="Imposto em %"
                        value={linha.imposto}
                        onChange={(e) => alterar(linha.item.id, 'imposto', e.target.value)}
                      />
                    </td>
                    <td className="num">
                      <b>
                        {linha.custo.trim() && Number.isFinite(custo) ? moeda(custoComImposto(custo, impostoPct)) : '—'}
                      </b>
                    </td>
                    <td>
                      <input
                        className="inline ncm-input"
                        inputMode="numeric"
                        placeholder="0000.00.00"
                        aria-label="NCM"
                        value={linha.ncm}
                        onChange={(e) => alterar(linha.item.id, 'ncm', formatarNCM(e.target.value))}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="acoes-form">
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="button" className="btn primario entrada" disabled={salvando} onClick={confirmar}>
            {salvando ? 'Lançando…' : 'Dar entrada no estoque'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
