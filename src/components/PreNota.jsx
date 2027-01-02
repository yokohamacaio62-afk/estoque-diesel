/*
 * PreNota.jsx
 * ===========
 * NOTA FISCAL de uma venda: mostra a nota (NFC-e ou NF-e) exatamente como ela vai sair, a lista do que
 * falta para poder emitir (NCM da peça, CEST, endereço do cliente, dados da loja…) e, na V31, o botão
 * EMITIR da NF-e (nota A4, com CPF ou CNPJ) pela Focus NFe. Só quem é Caixa ou administrador emite.
 * As notas já emitidas da venda (DANFE, XML, cancelar) ficam em NotasDaVenda.jsx.
 * A regra toda fica em lib/notaFiscal.js (montarNota) — a função do servidor usa a mesma.
 */
import { useEffect, useMemo, useState } from 'react'
import Modal from './ui/Modal.jsx'
import { mensagemErro } from '../lib/supabase.js'
import { moeda, qtd } from '../lib/formatos.js'
import { formatarCFOP, formatarCNPJ, formatarNCM } from '../lib/documentos.js'
import { montarNota, podeEmitirNota } from '../lib/notaFiscal.js'
import { buscarVendaParaNota, emitirNota, lerEmpresaFiscal, listarNotasDaVenda } from '../lib/api/fiscal.js'
import NotasDaVenda, { nomeDaNota } from './NotasDaVenda.jsx'

// enquanto a NFC-e (cupom) não está ligada, a janela já abre na NF-e (dá para voltar ao Automático)
export default function PreNota({ vendaId, perfil, toasts, aoFechar, modeloInicial = '55' }) {
  const [dados, setDados] = useState(null) // { venda, empresa, notas }
  const [modelo, setModelo] = useState(modeloInicial)
  const [emitindo, setEmitindo] = useState(false)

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
      <Modal titulo={`Nota fiscal da venda #${vendaId}`} aoFechar={aoFechar} largo>
        <p className="vazio">Montando a nota…</p>
      </Modal>
    )

  const { nota, pendencias, avisos, podeEmitir } = resultado
  const dest = nota.destinatario
  const notaViva = dados.notas.find((n) => n.situacao === 'autorizada' || n.situacao === 'processando')
  const recusada = dados.notas.some((n) => n.situacao === 'rejeitada' || n.situacao === 'erro')
  const mostrarNota = (nova) => setDados((d) => ({ ...d, notas: [nova, ...d.notas.filter((n) => n.id !== nova.id)] }))

  // por que o botão Emitir está apagado (ou null se pode emitir)
  const bloqueio = !podeEmitirNota(perfil)
    ? 'Só quem é Caixa ou administrador emite a nota (o administrador marca na tela Equipe).'
    : nota.modelo === 65
      ? 'A NFC-e (cupom do balcão) ainda não está ligada: escolha NF-e no modelo.'
      : notaViva
        ? `Esta venda já tem a ${nomeDaNota(notaViva)} ${notaViva.situacao === 'autorizada' ? 'autorizada' : 'em processamento'}.`
        : !podeEmitir
          ? 'Corrija os itens em vermelho (cadastro da peça, do cliente ou Dados fiscais da loja).'
          : null

  async function emitir() {
    setEmitindo(true)
    try {
      const { nota: nova, aviso } = await emitirNota(vendaId, modelo === 'auto' ? 'auto' : modelo)
      mostrarNota(nova)
      if (aviso) toasts.ok(aviso)
      else if (nova.situacao === 'autorizada') toasts.ok(`${nomeDaNota(nova)} autorizada. Já dá para abrir o DANFE.`)
      else if (nova.situacao === 'processando')
        toasts.ok('A nota está em processamento. Clique em "Atualizar" daqui a pouco.')
      else toasts.erro(nova.motivo || 'A nota não foi autorizada.')
    } catch (erro) {
      toasts.erro(erro.message)
    }
    setEmitindo(false)
  }

  return (
    <Modal titulo={`Nota fiscal da venda #${vendaId}`} aoFechar={aoFechar} largo>
      <NotasDaVenda notas={dados.notas} perfil={perfil} toasts={toasts} aoMudar={mostrarNota} />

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
          <b>Série {nota.serie}</b>
          <small>o número é a Focus que dá</small>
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
        <span className="dica">{bloqueio || 'Confira os dados acima e clique em Emitir.'}</span>
        <span className="espaco" />
        <button
          className="btn primario"
          disabled={!!bloqueio || emitindo}
          title={bloqueio || undefined}
          onClick={emitir}
        >
          {emitindo ? 'Emitindo…' : `${recusada ? 'Emitir de novo a' : 'Emitir'} ${nota.nome_modelo}`}
        </button>
        <button className="btn" onClick={aoFechar}>
          Fechar
        </button>
      </div>
    </Modal>
  )
}
