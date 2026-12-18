/*
 * DetalhePedido.jsx
 * =================
 * DETALHE DO PEDIDO: WhatsApp (texto, PDF ou Excel), baixar PDF/Excel, imprimir, copiar, cancelar e:
 * - Marcador: Urgente / Aguardando complemento / Produtos em falta, com data (aparece na lista).
 * - ReceberPedido: função do banco receber_pedido() dá entrada no estoque; o custo que entra já soma
 *   o IMPOSTO (%) de cada peça, e o NCM informado vai para o cadastro da peça.
 * - PagarPedido.jsx: função pagar_pedido() debita do banco escolhido (aparece no extrato).
 * - BoletosPedido.jsx (v21): nº da nota e boletos com vencimento; paga boleto por boleto.
 * - Pedido "Enviado" pode voltar para Rascunho (desfaz o "Marcar enviado"), se não tiver boleto nem pagamento.
 * WhatsApp (PDF / Excel): guarda o arquivo na pasta privada "pedidos-pdf" (Supabase Storage) e abre a
 * conversa do FORNECEDOR com a mensagem e o LINK do arquivo, que vence em DIAS_LINK_PDF dias. É só enviar.
 * (O WhatsApp não deixa um site anexar arquivo e escolher o contato ao mesmo tempo; por isso, link.)
 */
import { useEffect, useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'
import { LOJA } from '../../lib/config.js'
import { moeda, qtd, lerNumero } from '../../lib/formatos.js'
import { quando, hojeISO, dataCurta, diaMes } from '../../lib/datas.js'
import { escHTML, imprimirHTML } from '../../lib/arquivos.js'
import { linkWhatsApp, formatarNCM, limparNCM } from '../../lib/documentos.js'
import { STATUS, MARCADORES, textoMarcador, custoComImposto, textoPedido } from './comum.js'
import { valorPedido } from '../../lib/contas.js'
import PagarPedido from './PagarPedido.jsx'
import BoletosPedido from './BoletosPedido.jsx'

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
      const caminho = arquivo.name // pedido-12-fornecedor.pdf / .xlsx (enviar de novo troca pela versão nova)
      const pasta = supabase.storage.from('pedidos-pdf')
      const envio = await pasta.upload(caminho, arquivo, { upsert: true, contentType: arquivo.type })
      if (envio.error) throw envio.error
      const { data, error } = await pasta.createSignedUrl(caminho, DIAS_LINK_PDF * 86400)
      if (error) throw error
      const texto =
        `Olá${pedido.fornecedores?.contato ? ' ' + pedido.fornecedores.contato : ''}! Segue o pedido de compra #${pedido.id}${tipo === 'excel' ? ' (planilha Excel)' : ''} — ${LOJA.nome}` +
        (pedido.marcador === 'urgente'
          ? ` (URGENTE${pedido.marcador_data ? `, precisamos até ${diaMes(pedido.marcador_data)}` : ''})`
          : '') +
        `:\n${data.signedUrl}\n\nPor favor, confirme preço e prazo. Obrigado!`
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
    const { error } = await supabase.rpc('desfazer_pagamento_pedido', { p_pedido_id: pedido.id })
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Pagamento desfeito.')
    aoMudar(true)
  }

  async function mudarStatus(status) {
    const extra =
      status === 'enviado' ? { enviado_em: new Date().toISOString() } : status === 'aberto' ? { enviado_em: null } : {}
    const { error } = await supabase
      .from('pedidos_compra')
      .update({ status, ...extra })
      .eq('id', pedido.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Pedido #${pedido.id}: ${STATUS[status].toLowerCase()}.`)
    aoMudar()
  }

  function imprimir() {
    const corpo = `<h2>${escHTML(LOJA.nome)} — Pedido de compra #${pedido.id}</h2>
      <p>Fornecedor: <b>${escHTML(pedido.fornecedores?.nome || '')}</b> · ${escHTML(quando(pedido.criado_em))}${pedido.marcador ? ` · <b>${escHTML(textoMarcador(pedido))}</b>` : ''}</p>
      <table><thead><tr><th>Código</th><th>Descrição</th><th class="num">Qtd</th><th>Un</th><th class="num">Custo un.</th><th class="num">Total</th></tr></thead><tbody>
      ${pedido.pedido_itens
        .map(
          (
            i,
          ) => `<tr><td>${escHTML(i.produtos?.codigo || '')}</td><td>${escHTML(i.produtos?.descricao)}</td><td class="num">${qtd(i.quantidade)}</td><td>${escHTML(i.produtos?.unidade)}</td>
        <td class="num">${i.custo_unitario != null ? moeda(i.custo_unitario) : ''}</td><td class="num">${i.custo_unitario != null ? moeda(i.quantidade * i.custo_unitario) : ''}</td></tr>`,
        )
        .join('')}
      </tbody></table><p class="num"><b>Total estimado: ${moeda(valor)}</b></p>${pedido.observacao ? `<p>Obs.: ${escHTML(pedido.observacao)}</p>` : ''}`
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

// Marcador do pedido: um por vez, com a data que a pessoa escolhe (vem com hoje)
function MarcadorPedido({ pedido, toasts, aoMudar }) {
  const [marcador, setMarcador] = useState(pedido.marcador || '')
  const [data, setData] = useState(pedido.marcador_data || hojeISO())
  const [salvando, setSalvando] = useState(false)
  const mudou = marcador !== (pedido.marcador || '') || (marcador && data !== (pedido.marcador_data || ''))

  async function salvar() {
    if (marcador && !data) return toasts.erro('Escolha a data do marcador.')
    setSalvando(true)
    const { error } = await supabase
      .from('pedidos_compra')
      .update({ marcador: marcador || null, marcador_data: marcador ? data : null })
      .eq('id', pedido.id)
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

function ReceberPedido({ pedido, toasts, aoFechar, aoSalvar }) {
  const [nota, setNota] = useState('')
  const [linhas, setLinhas] = useState(() =>
    pedido.pedido_itens.map((i) => ({
      item: i,
      recebido: String(i.quantidade).replace('.', ','),
      custo: i.custo_unitario != null ? String(i.custo_unitario).replace('.', ',') : '',
      imposto: Number(i.imposto_pct) ? String(Number(i.imposto_pct)).replace('.', ',') : '',
      ncm: formatarNCM(i.produtos?.ncm),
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
    const { error } = await supabase.rpc('receber_pedido', {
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
