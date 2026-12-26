/*
 * DetalhePedido.jsx
 * =================
 * DETALHE DO PEDIDO: WhatsApp (texto, PDF ou Excel), baixar PDF/Excel, imprimir, copiar, cancelar e:
 * - MarcadorPedido.jsx: Urgente / Aguardando complemento / Produtos em falta, com data (aparece na lista).
 * - ReceberPedido.jsx: entrada no estoque, com IMPOSTO (%) e NCM de cada peça.
 * - PagarPedido.jsx: função pagar_pedido() debita do banco escolhido (aparece no extrato).
 * - BoletosPedido.jsx (v21): nº da nota e boletos com vencimento; paga boleto por boleto.
 * - Pedido "Enviado" pode voltar para Rascunho (desfaz o "Marcar enviado"), se não tiver boleto nem pagamento.
 * WhatsApp (PDF / Excel): guarda o arquivo na pasta privada "pedidos-pdf" (Supabase Storage) e abre a
 * conversa do FORNECEDOR com a mensagem e o LINK do arquivo, que vence em DIAS_LINK_PDF dias. É só enviar.
 * (O WhatsApp não deixa um site anexar arquivo e escolher o contato ao mesmo tempo; por isso, link.)
 */
import { useEffect, useState } from 'react'
import MarcadorPedido from './MarcadorPedido.jsx'
import ReceberPedido from './ReceberPedido.jsx'
import { mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/ui/Modal.jsx'
import { LOJA } from '../../lib/config.js'
import { aliquota, moeda, qtd } from '../../lib/formatos.js'
import { quando, dataCurta, diaMes } from '../../lib/datas.js'
import { escHTML, imprimirHTML } from '../../lib/arquivos.js'
import { linkWhatsApp, formatarCFOP, formatarNCM } from '../../lib/documentos.js'
import { fiscalDoItem, totaisPedido, valoresDoItem } from '../../lib/fiscalPedido.js'
import { STATUS, MARCADORES, textoMarcador, custoComImposto, textoPedido } from './comum.js'
import { valorPedido } from '../../lib/contas.js'
import PagarPedido from './PagarPedido.jsx'
import BoletosPedido from './BoletosPedido.jsx'
import { alterarPedido, desfazerPagamentoPedido, enviarArquivoDoPedido } from '../../lib/api/pedidos.js'

const carregarPDF = () => import('../../lib/gerarPedidoPDF.js')
const carregarExcel = () => import('../../lib/gerarPedidoExcel.js')
// gera o arquivo do pedido: 'pdf' ou 'excel'
const gerarArquivo = async (tipo, pedido) =>
  tipo === 'excel' ? (await carregarExcel()).gerarPedidoExcel(pedido) : (await carregarPDF()).gerarPedidoPDF(pedido)
const NOME_TIPO = { pdf: 'PDF', excel: 'Excel' }
const DIAS_LINK_PDF = 30 // por quantos dias o link do PDF mandado ao fornecedor funciona

function baixarFile(arquivo) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(arquivo)
  link.download = arquivo.name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}

export function DetalhePedido({ pedido, toasts, aoFechar, aoEditar, aoMudar }) {
  const [recebendo, setRecebendo] = useState(false)
  const [pagando, setPagando] = useState(false)
  const [gerandoPDF, setGerandoPDF] = useState(false)
  const valor = valorPedido({ ...pedido, status: 'enviado' })
  // depois de recebido, o valor a pagar é o que chegou de verdade, já com o imposto
  const valorRecebido = valorPedido({ ...pedido, status: 'recebido' })
  const temBoletos = (pedido.pedido_parcelas || []).length > 0
  useEffect(() => {
    carregarPDF().catch(() => {})
    carregarExcel().catch(() => {})
  }, []) // geradores prontos: o clique responde rápido

  // Baixa o arquivo do pedido ('pdf' ou 'excel')
  async function baixar(tipo) {
    setGerandoPDF(true)
    try {
      const arquivo = await gerarArquivo(tipo, pedido)
      baixarFile(arquivo)
      toasts.ok(`${NOME_TIPO[tipo]} baixado: ${arquivo.name}`)
    } catch (erro) {
      toasts.erro(`Não consegui gerar o ${NOME_TIPO[tipo]}: ` + (erro?.message || erro))
    } finally {
      setGerandoPDF(false)
    }
  }

  // WhatsApp (PDF / Excel): guarda o arquivo, cria o link e abre a conversa do fornecedor com a mensagem pronta
  async function whatsappArquivo(tipo) {
    const numero = pedido.fornecedores?.whatsapp
    if (!linkWhatsApp(numero))
      return toasts.erro('Este fornecedor não tem WhatsApp cadastrado (Fornecedores › Editar).')
    const janela = window.open('', '_blank') // abre já no clique (senão o navegador bloqueia a janela)
    setGerandoPDF(true)
    try {
      const arquivo = await gerarArquivo(tipo, pedido)
      // pedido-12-fornecedor.pdf / .xlsx (enviar de novo troca pela versão nova)
      const linkDoArquivo = await enviarArquivoDoPedido(arquivo, DIAS_LINK_PDF * 86400)
      const texto =
        `Olá${pedido.fornecedores?.contato ? ' ' + pedido.fornecedores.contato : ''}! Segue o pedido de compra #${pedido.id}${tipo === 'excel' ? ' (planilha Excel)' : ''} — ${LOJA.nome}` +
        (pedido.marcador === 'urgente'
          ? ` (URGENTE${pedido.marcador_data ? `, precisamos até ${diaMes(pedido.marcador_data)}` : ''})`
          : '') +
        `:\n${linkDoArquivo}\n\nPor favor, confirme preço e prazo. Obrigado!`
      const link = linkWhatsApp(numero, texto)
      if (janela) janela.location.href = link
      else window.location.href = link
      toasts.ok(
        `Conversa do fornecedor aberta com o link do ${NOME_TIPO[tipo]} (vale ${DIAS_LINK_PDF} dias). É só enviar.`,
      )
    } catch (erro) {
      if (janela) janela.close()
      const mensagem = String(erro?.message || erro)
      toasts.erro(
        /bucket|not found/i.test(mensagem)
          ? 'A pasta dos arquivos de pedido ainda não existe no banco: falta aplicar a atualização (npx supabase db push).'
          : /mime|type/i.test(mensagem)
            ? 'O banco ainda não aceita Excel na pasta dos pedidos: falta aplicar a atualização v20 (npx supabase db push).'
            : `Não consegui enviar o ${NOME_TIPO[tipo]}: ` + mensagemErro(erro),
      )
    } finally {
      setGerandoPDF(false)
    }
  }

  async function desfazerPagamento() {
    if (
      !confirm(
        `Desfazer o pagamento de ${moeda(pedido.valor_pago)}? O valor volta para o saldo do ${pedido.banco_pago?.nome || 'banco'}.`,
      )
    )
      return
    const { error } = await desfazerPagamentoPedido(pedido.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Pagamento desfeito.')
    aoMudar(true)
  }

  async function mudarStatus(status) {
    const extra =
      status === 'enviado' ? { enviado_em: new Date().toISOString() } : status === 'aberto' ? { enviado_em: null } : {}
    const { error } = await alterarPedido(pedido.id, { status, ...extra })
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Pedido #${pedido.id}: ${STATUS[status].toLowerCase()}.`)
    aoMudar()
  }

  function imprimir() {
    const totais = totaisPedido(pedido.pedido_itens)
    const linha = (i) => {
      const fiscal = fiscalDoItem(i)
      const valores = valoresDoItem(i)
      return `<tr><td>${escHTML(i.produtos?.codigo || '')}</td><td>${escHTML(i.produtos?.descricao)}</td>
        <td>${escHTML(formatarNCM(fiscal.ncm))}</td><td>${escHTML(fiscal.cst)}</td><td>${escHTML(formatarCFOP(fiscal.cfop))}</td>
        <td class="num">${qtd(i.quantidade)}</td><td>${escHTML(i.produtos?.unidade)}</td>
        <td class="num">${valores ? moeda(i.custo_unitario) : ''}</td><td class="num">${escHTML(aliquota(fiscal.icms_pct, ''))}</td>
        <td class="num">${escHTML(aliquota(fiscal.ipi_pct, ''))}</td><td class="num">${valores ? moeda(valores.produtos) : ''}</td></tr>`
    }
    const corpo = `<h2>${escHTML(LOJA.nome)} — Pedido de compra #${pedido.id}</h2>
      <p>Fornecedor: <b>${escHTML(pedido.fornecedores?.nome || '')}</b> · ${escHTML(quando(pedido.criado_em))}${pedido.marcador ? ` · <b>${escHTML(textoMarcador(pedido))}</b>` : ''}</p>
      <table><thead><tr><th>Código</th><th>Descrição</th><th>NCM</th><th>CST</th><th>CFOP</th><th class="num">Qtd</th><th>Un</th>
      <th class="num">Preço un.</th><th class="num">ICMS</th><th class="num">IPI</th><th class="num">Total</th></tr></thead><tbody>
      ${pedido.pedido_itens.map(linha).join('')}
      </tbody></table>
      <p class="num">Produtos: ${moeda(totais.produtos)}${totais.ipi > 0 ? ` · IPI: ${moeda(totais.ipi)}` : ''}<br><b>Total do pedido: ${moeda(totais.total)}</b></p>
      ${pedido.observacao ? `<p>Obs.: ${escHTML(pedido.observacao)}</p>` : ''}`
    imprimirHTML(corpo, { titulo: `Pedido ${pedido.id}` })
  }

  const linkTexto = linkWhatsApp(pedido.fornecedores?.whatsapp, textoPedido(pedido))

  return (
    <Modal titulo={`Pedido #${pedido.id} · ${pedido.fornecedores?.nome || ''}`} aoFechar={aoFechar} largo>
      <div className="detalhe-cab">
        <div>
          <small>Situação</small>
          <b>
            <span className={'tag pedido-' + pedido.status}>{STATUS[pedido.status]}</span>
          </b>
        </div>
        {pedido.marcador && (
          <div>
            <small>Marcador</small>
            <b>
              <span className={'marcador ' + MARCADORES[pedido.marcador]?.classe}>{textoMarcador(pedido)}</span>
            </b>
          </div>
        )}
        <div>
          <small>Criado</small>
          <b>{quando(pedido.criado_em)}</b>
        </div>
        {pedido.enviado_em && (
          <div>
            <small>Enviado</small>
            <b>{quando(pedido.enviado_em)}</b>
          </div>
        )}
        {pedido.recebido_em && (
          <div>
            <small>Recebido</small>
            <b>{quando(pedido.recebido_em)}</b>
          </div>
        )}
        <div>
          <small>Valor estimado</small>
          <b>{moeda(valor)}</b>
        </div>
        <div>
          <small>Pagamento</small>
          <b>
            {pedido.pago_em ? (
              <>
                {moeda(pedido.valor_pago)} · {temBoletos ? 'em boletos' : pedido.banco_pago?.nome} ·{' '}
                {dataCurta(pedido.pago_em)}
              </>
            ) : pedido.status === 'cancelado' ? (
              '—'
            ) : (
              <span className="txt-erro">a pagar</span>
            )}
          </b>
        </div>
      </div>
      <div className="tabela-rolagem">
        <table className="tabela compacta">
          <thead>
            <tr>
              <th>Peça</th>
              <th className="num">Pedido</th>
              {pedido.status === 'recebido' && <th className="num">Recebido</th>}
              <th className="num">Custo un.</th>
              {pedido.status === 'recebido' && (
                <>
                  <th className="num">Imposto</th>
                  <th className="num">Custo final</th>
                  <th>NCM</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {pedido.pedido_itens.map((i) => (
              <tr key={i.id}>
                <td>
                  <span className="codigo">{i.produtos?.codigo}</span> {i.produtos?.descricao}
                  <LinhaFiscal item={i} />
                </td>
                <td className="num">{qtd(i.quantidade)}</td>
                {pedido.status === 'recebido' && <td className="num">{qtd(i.quantidade_recebida)}</td>}
                <td className="num">{i.custo_unitario != null ? moeda(i.custo_unitario) : '—'}</td>
                {pedido.status === 'recebido' && (
                  <>
                    <td className="num">
                      {Number(i.imposto_pct) ? `${String(Number(i.imposto_pct)).replace('.', ',')}%` : '—'}
                    </td>
                    <td className="num">
                      {i.custo_unitario != null ? moeda(custoComImposto(i.custo_unitario, i.imposto_pct)) : '—'}
                    </td>
                    <td className="mono">{formatarNCM(i.produtos?.ncm) || '—'}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pedido.observacao && <p className="dica">Obs.: {pedido.observacao}</p>}
      <BoletosPedido
        pedido={pedido}
        valorSugerido={pedido.status === 'recebido' ? valorRecebido : valor}
        toasts={toasts}
        aoMudar={aoMudar}
      />
      {pedido.status !== 'cancelado' && <MarcadorPedido pedido={pedido} toasts={toasts} aoMudar={aoMudar} />}
      <div className="acoes-form quebra">
        {(pedido.status === 'aberto' || pedido.status === 'enviado') && (
          <button className="btn perigo" onClick={() => confirm('Cancelar este pedido?') && mudarStatus('cancelado')}>
            Cancelar pedido
          </button>
        )}
        {pedido.status === 'enviado' && !temBoletos && !pedido.pago_em && (
          <button
            className="btn"
            onClick={() =>
              confirm(
                'Voltar este pedido para Rascunho? (Desfaz o "Marcar enviado"; depois dá para editar e enviar de novo.)',
              ) && mudarStatus('aberto')
            }
          >
            Voltar para rascunho
          </button>
        )}
        {pedido.pago_em && !temBoletos && (
          <button className="btn perigo" onClick={desfazerPagamento}>
            Desfazer pagamento
          </button>
        )}
        <span className="espaco" />
        <button className="btn" onClick={imprimir}>
          Imprimir
        </button>
        <button className="btn" disabled={gerandoPDF} onClick={() => baixar('pdf')}>
          Baixar PDF
        </button>
        <button className="btn" disabled={gerandoPDF} onClick={() => baixar('excel')}>
          Baixar Excel
        </button>
        {linkTexto && (
          <a className="btn" href={linkTexto} target="_blank" rel="noreferrer">
            WhatsApp (texto)
          </a>
        )}
        <button
          className="btn"
          disabled={gerandoPDF}
          onClick={() => whatsappArquivo('pdf')}
          title="Abre a conversa do fornecedor com o link do PDF"
        >
          WhatsApp (PDF)
        </button>
        <button
          className="btn"
          disabled={gerandoPDF}
          onClick={() => whatsappArquivo('excel')}
          title="Abre a conversa do fornecedor com o link da planilha"
        >
          WhatsApp (Excel)
        </button>
        <button
          className="btn"
          onClick={() => {
            navigator.clipboard?.writeText(textoPedido(pedido))
            toasts.ok('Texto do pedido copiado.')
          }}
        >
          Copiar texto
        </button>
        {pedido.status === 'aberto' && (
          <button className="btn" onClick={aoEditar}>
            Editar
          </button>
        )}
        {pedido.status === 'aberto' && (
          <button className="btn" onClick={() => mudarStatus('enviado')}>
            Marcar enviado
          </button>
        )}
        {(pedido.status === 'aberto' || pedido.status === 'enviado') && (
          <button className="btn primario entrada" onClick={() => setRecebendo(true)}>
            Receber mercadoria
          </button>
        )}
        {!pedido.pago_em && !temBoletos && pedido.status !== 'cancelado' && (
          <button className="btn primario" onClick={() => setPagando(true)}>
            Pagar pedido
          </button>
        )}
      </div>
      {pagando && (
        <PagarPedido
          pedido={pedido}
          valorSugerido={pedido.status === 'recebido' ? valorRecebido : valor}
          toasts={toasts}
          aoFechar={() => setPagando(false)}
          aoSalvar={() => {
            setPagando(false)
            aoMudar(true)
          }}
        />
      )}
      {recebendo && (
        <ReceberPedido
          pedido={pedido}
          toasts={toasts}
          aoFechar={() => setRecebendo(false)}
          aoSalvar={() => {
            setRecebendo(false)
            aoMudar(true)
          }}
        />
      )}
    </Modal>
  )
}

// "NCM 8413.30.90 · CST 000 · CFOP 5.102 · ICMS 18% · IPI 3,25%" embaixo da peça (só o que estiver preenchido)
function LinhaFiscal({ item }) {
  const fiscal = fiscalDoItem(item)
  const partes = [
    fiscal.ncm && `NCM ${formatarNCM(fiscal.ncm)}`,
    fiscal.cst && `CST ${fiscal.cst}`,
    fiscal.cfop && `CFOP ${formatarCFOP(fiscal.cfop)}`,
    fiscal.icms_pct != null && `ICMS ${aliquota(fiscal.icms_pct)}`,
    fiscal.ipi_pct != null && `IPI ${aliquota(fiscal.ipi_pct)}`,
  ].filter(Boolean)
  return partes.length ? <small className="sub mono">{partes.join(' · ')}</small> : null
}
