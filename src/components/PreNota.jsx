/*
 * PreNota.jsx
 * ===========
 * PRÉ-NOTA de uma venda: mostra a nota fiscal (NFC-e ou NF-e) exatamente como ela vai sair e a lista do
 * que falta para poder emitir (NCM da peça, CEST, endereço do cliente, dados da loja…).
 * Não envia nada: a emissão de verdade entra quando o serviço de emissão for ligado (V31).
 * A regra toda fica em lib/notaFiscal.js (montarNota).
 */
import { useEffect, useMemo, useState } from 'react'
import Modal from './ui/Modal.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { moeda, qtd } from '../lib/formatos.js'
import { quando } from '../lib/datas.js'
import { formatarCFOP, formatarCNPJ, formatarNCM } from '../lib/documentos.js'
import { montarNota } from '../lib/notaFiscal.js'
import { buscarVendaParaNota, lerEmpresaFiscal, listarNotasDaVenda } from '../lib/api/fiscal.js'

const SITUACAO = {
  processando: 'Processando',
  autorizada: 'Autorizada',
  rejeitada: 'Rejeitada',
  cancelada: 'Cancelada',
  denegada: 'Denegada',
  erro: 'Erro',
}

export default function PreNota({ vendaId, toasts, aoFechar }) {
  const [dados, setDados] = useState(null) // { venda, empresa, notas }
  const [modelo, setModelo] = useState('auto')

  useEffect(() => {
    Promise.all([buscarVendaParaNota(vendaId), lerEmpresaFiscal(), listarNotasDaVenda(vendaId)]).then(
      ([venda, empresa, notas]) => {
        const erro = venda.error || empresa.error || notas.error
        if (erro) {
          toasts.erro(mensagemErro(erro))
          return aoFechar()
        }
        setDados({ venda: venda.data, empresa: empresa.data, notas: notas.data || [] })
      },
    )
  }, [vendaId, toasts, aoFechar])

  const resultado = useMemo(() => (dados ? montarNota(dados.venda, dados.empresa, { modelo }) : null), [dados, modelo])

  if (!resultado)
    return (
      <Modal titulo={`Pré-nota da venda #${vendaId}`} aoFechar={aoFechar} largo>
        <p className="vazio">Montando a nota…</p>
      </Modal>
    )

  const { nota, pendencias, avisos, podeEmitir } = resultado
  const dest = nota.destinatario
  return (
    <Modal titulo={`Pré-nota da venda #${vendaId}`} aoFechar={aoFechar} largo>
      {dados.notas.length > 0 && (
        <div className="caixa-info">
          Notas desta venda:{' '}
          {dados.notas
            .map(
              (n) =>
                `${n.modelo === 65 ? 'NFC-e' : 'NF-e'} ${n.numero ?? '—'} (${SITUACAO[n.situacao] || n.situacao}, ${quando(n.criado_em)})`,
            )
            .join(' · ')}
        </div>
      )}

      <div className="detalhe-cab">
        <div>
          <small>Modelo</small>
          <select value={modelo} onChange={(e) => setModelo(e.target.value)}>
            <option value="auto">Automático ({nota.nome_modelo})</option>
            <option value="65">NFC-e (consumidor no balcão)</option>
            <option value="55">NF-e (empresa / outro estado)</option>
          </select>
        </div>
        <div>
          <small>Série / número</small>
          <b>
            {nota.serie} / {nota.numero ?? '—'}
          </b>
        </div>
        <div>
          <small>Ambiente</small>
          <b>{nota.ambiente === 'producao' ? 'Produção' : 'Homologação (teste)'}</b>
        </div>
        <div>
          <small>Emitente</small>
          <b>{nota.emitente.razao_social || '—'}</b>
          <small>{nota.emitente.cnpj ? formatarCNPJ(nota.emitente.cnpj) : 'sem CNPJ'}</small>
        </div>
        <div>
          <small>Destinatário</small>
          <b>{dest ? dest.nome || '—' : 'Consumidor não identificado'}</b>
          {dest && <small>{dest.cnpj ? formatarCNPJ(dest.cnpj) : dest.cpf || ''}</small>}
        </div>
      </div>

      {pendencias.length > 0 ? (
        <div className="caixa-erro">
          <b>Falta resolver para emitir ({pendencias.length}):</b>
          <ul className="lista-pendencias">
            {pendencias.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="caixa-ok">Tudo certo: esta nota tem todos os dados para ser emitida.</p>
      )}
      {avisos.length > 0 && (
        <div className="caixa-info">
          <ul className="lista-pendencias">
            {avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="tabela-rolagem">
        <table className="tabela compacta">
          <thead>
            <tr>
              <th>Peça</th>
              <th>NCM</th>
              <th>CEST</th>
              <th>CFOP</th>
              <th>CSOSN</th>
              <th className="num">Qtd</th>
              <th className="num">Valor</th>
              <th className="num">Desconto</th>
            </tr>
          </thead>
          <tbody>
            {nota.itens.map((i) => (
              <tr key={i.numero_item}>
                <td className="col-desc">
                  <span className="codigo">{i.codigo}</span> {i.descricao}
                </td>
                <td data-r="NCM" className={'mono' + (i.ncm.length !== 8 ? ' txt-erro' : '')}>
                  {i.ncm ? formatarNCM(i.ncm) : 'falta'}
                </td>
                <td data-r="CEST" className="mono">
                  {i.cest || '—'}
                </td>
                <td data-r="CFOP" className="mono">
                  {formatarCFOP(i.cfop)}
                </td>
                <td data-r="CSOSN" className="mono">
                  {i.csosn}
                </td>
                <td data-r="Qtd" className="num">
                  {qtd(i.quantidade)} {i.unidade}
                </td>
                <td data-r="Valor" className="num">
                  {moeda(i.valor_bruto)}
                </td>
                <td data-r="Desconto" className="num">
                  {i.desconto ? moeda(i.desconto) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="totais-venda">
        <span>Produtos {moeda(nota.totais.produtos)}</span>
        {nota.totais.desconto > 0 && <span>Desconto − {moeda(nota.totais.desconto)}</span>}
        <b>Total da nota {moeda(nota.totais.total)}</b>
        <span className="txt-sub">
          Pagamento: {nota.pagamentos[0].texto} ({nota.pagamentos[0].codigo})
        </span>
      </div>
      {nota.informacoes_complementares && <p className="dica">{nota.informacoes_complementares}</p>}

      <div className="acoes-form">
        <span className="dica">
          {podeEmitir
            ? 'A emissão entra quando o serviço de emissão for ligado.'
            : 'Corrija os itens em vermelho (cadastro da peça, do cliente ou Dados fiscais da loja).'}
        </span>
        <span className="espaco" />
        <button className="btn primario" disabled title="Falta ligar o serviço de emissão (próxima versão)">
          Emitir {nota.nome_modelo}
        </button>
        <button className="btn" onClick={aoFechar}>
          Fechar
        </button>
      </div>
    </Modal>
  )
}
