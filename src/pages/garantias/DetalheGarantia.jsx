/*
 * DetalheGarantia.jsx
 * ===================
 * A GARANTIA ABERTA NA TELA: cabeçalho da nota, peças (com NCM, CST, ICMS, IPI e defeito), a conta da
 * nota e o que dá para fazer em cada situação:
 * - aberta:   Editar · Baixar PDF · Marcar como enviada (com o nº da nota emitida) · Cancelar
 * - enviada:  Baixar PDF · Resolver (troca, crédito, reembolso ou recusada) · Cancelar
 * - resolvida / cancelada: Baixar PDF
 * Cancelar uma garantia que deu baixa devolve as peças ao estoque.
 */
import { useState } from 'react'
import Modal from '../../components/ui/Modal.jsx'
import { mensagemErro } from '../../lib/supabase.js'
import { moeda, qtd, aliquota } from '../../lib/formatos.js'
import { quando } from '../../lib/datas.js'
import { formatarCFOP, formatarNCM } from '../../lib/documentos.js'
import { baixarArquivoPronto } from '../../lib/arquivos.js'
import { cancelarGarantia, marcarGarantiaEnviada, resolverGarantia } from '../../lib/api/garantias.js'
import { FRETE_POR_CONTA, simNao } from '../../lib/notaGarantia.js'
import { RESULTADOS, SITUACOES, notaDaGarantia } from './comum.js'
import QuadroNota from './QuadroNota.jsx'

const carregarPDF = () => import('../../lib/gerarGarantiaPDF.js')

export function DetalheGarantia({ garantia, toasts, aoFechar, aoEditar, aoMudar }) {
  const [numeroNota, setNumeroNota] = useState('')
  const [resultado, setResultado] = useState('troca')
  const [ocupado, setOcupado] = useState(false)
  const nota = notaDaGarantia(garantia)
  const ativa = garantia.status === 'aberta' || garantia.status === 'enviada'

  // roda uma ação no banco, avisa e recarrega a lista (mexeuEstoque: recarrega as peças também)
  async function fazer(acao, mensagem, mexeuEstoque = false) {
    setOcupado(true)
    const resposta = await acao()
    setOcupado(false)
    if (resposta.error) return toasts.erro(mensagemErro(resposta.error))
    toasts.ok(mensagem)
    aoMudar(mexeuEstoque)
  }

  async function baixarPDF() {
    try {
      baixarArquivoPronto((await carregarPDF()).gerarGarantiaPDF(garantia))
    } catch (erro) {
      toasts.erro('Não consegui gerar o PDF: ' + (erro?.message || erro))
    }
  }

  function cancelar() {
    const volta = garantia.baixou_estoque ? '\n\nAs peças voltam para o estoque.' : ''
    if (!confirm(`Cancelar a garantia #${garantia.id}?${volta}`)) return
    fazer(() => cancelarGarantia(garantia.id), `Garantia #${garantia.id} cancelada.`, garantia.baixou_estoque)
  }

  const info = [
    ['Situação', SITUACOES[garantia.status] + (garantia.resultado ? ` · ${RESULTADOS[garantia.resultado]}` : '')],
    ['Registrada', quando(garantia.criado_em)],
    ['CFOP', formatarCFOP(garantia.cfop)],
    ['Destacar ICMS', simNao(garantia.destacar_icms)],
    ['Incluir despesas no ICMS/IPI', simNao(garantia.incluir_despesas)],
    ['Transporte', garantia.transporte || '—'],
    ['Frete por conta', FRETE_POR_CONTA[garantia.frete_por_conta]],
    ['Estoque', garantia.baixou_estoque ? 'Deu baixa (as peças saíram)' : 'Não mexeu no estoque'],
    ['Nota de garantia', garantia.numero_nota || '—'],
  ]

  return (
    <Modal titulo={`Garantia #${garantia.id} · ${garantia.fornecedores?.nome || ''}`} aoFechar={aoFechar} largo>
      <div className="info-garantia">
        {info.map(([rotulo, valor]) => (
          <div key={rotulo}>
            <small>{rotulo}</small>
            <span>{valor}</span>
          </div>
        ))}
      </div>
      {garantia.nfe_referenciada && (
        <p className="dica">
          NF-e referenciada: <span className="mono">{garantia.nfe_referenciada}</span>
        </p>
      )}

      <div className="tabela-rolagem">
        <table className="tabela compacta">
          <thead>
            <tr>
              <th>Peça</th>
              <th className="num">Qtd</th>
              <th className="num">Valor un.</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {garantia.garantia_itens.map((i) => (
              <tr key={i.id}>
                <td>
                  <span className="codigo">{i.produtos?.codigo}</span> {i.produtos?.descricao}
                  <small className="sub mono">
                    {[
                      i.ncm && `NCM ${formatarNCM(i.ncm)}`,
                      i.cst && `CST ${i.cst}`,
                      i.icms_pct != null && `ICMS ${aliquota(i.icms_pct)}`,
                      i.ipi_pct != null && `IPI ${aliquota(i.ipi_pct)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  {i.defeito && <small className="sub">Defeito: {i.defeito}</small>}
                </td>
                <td className="num">{qtd(i.quantidade)}</td>
                <td className="num">{moeda(i.valor_unitario)}</td>
                <td className="num">{moeda(Number(i.quantidade) * Number(i.valor_unitario))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <QuadroNota nota={nota} />
      {garantia.observacao && <p className="dica">Obs.: {garantia.observacao}</p>}

      <div className="acoes-form">
        {ativa && (
          <button type="button" className="btn perigo" disabled={ocupado} onClick={cancelar}>
            Cancelar garantia
          </button>
        )}
        <span className="espaco" />
        <button type="button" className="btn" onClick={baixarPDF}>
          Baixar PDF
        </button>
        {garantia.status === 'aberta' && (
          <button type="button" className="btn" onClick={aoEditar}>
            Editar
          </button>
        )}
      </div>

      {garantia.status === 'aberta' && (
        <div className="marcador-pedido">
          <label>
            Nº da nota de garantia emitida
            <input value={numeroNota} onChange={(e) => setNumeroNota(e.target.value)} placeholder="ex.: 2382" />
          </label>
          <button
            type="button"
            className="btn primario"
            disabled={ocupado}
            onClick={() =>
              fazer(() => marcarGarantiaEnviada(garantia.id, numeroNota.trim()), `Garantia #${garantia.id} enviada.`)
            }
          >
            Marcar como enviada
          </button>
        </div>
      )}
      {garantia.status === 'enviada' && (
        <div className="marcador-pedido">
          <label>
            Como o fornecedor resolveu
            <select value={resultado} onChange={(e) => setResultado(e.target.value)}>
              {Object.entries(RESULTADOS).map(([chave, nome]) => (
                <option key={chave} value={chave}>
                  {nome}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn primario"
            disabled={ocupado}
            onClick={() => fazer(() => resolverGarantia(garantia.id, resultado), `Garantia #${garantia.id} resolvida.`)}
          >
            Marcar como resolvida
          </button>
          {resultado === 'troca' && (
            <small className="dica">Quando a peça nova chegar, dê a entrada em Peças (botão “+ Entrada”).</small>
          )}
        </div>
      )}
    </Modal>
  )
}
