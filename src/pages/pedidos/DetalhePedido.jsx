/*
 * DetalhePedido.jsx
 * =================
 * DETALHE DO PEDIDO: WhatsApp (texto, PDF ou Excel), baixar PDF/Excel, imprimir, copiar, cancelar e:
 * - Marcador: Urgente / Aguardando complemento / Produtos em falta, com data (aparece na lista).
 * - ReceberPedido: função do banco receber_pedido() dá entrada no estoque; o custo que entra já soma
 *   o IMPOSTO (%) de cada peça, e o NCM informado vai para o cadastro da peça.
 * - PagarPedido: função pagar_pedido() debita do banco escolhido (aparece no extrato).
 * WhatsApp (PDF / Excel): guarda o arquivo na pasta privada "pedidos-pdf" (Supabase Storage) e abre a
 * conversa do FORNECEDOR com a mensagem e o LINK do arquivo, que vence em DIAS_LINK_PDF dias. É só enviar.
 * (O WhatsApp não deixa um site anexar arquivo e escolher o contato ao mesmo tempo; por isso, link.)
 */
import { useEffect, useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'
import { LOJA } from '../../lib/config.js'
import { moeda, qtd, quando, lerNumero, escHTML, imprimirHTML, hojeISO, dataCurta, linkWhatsApp, formatarNCM, limparNCM, diaMes } from '../../lib/util.js'
import { useBancos, carregarSaldos } from '../../lib/bancos.js'
import { STATUS, MARCADORES, textoMarcador, custoComImposto, textoPedido } from './comum.js'
import { valorPedido } from '../../lib/contas.js'

const carregarPDF = () => import('../../lib/gerarPedidoPDF.js')
const carregarExcel = () => import('../../lib/gerarPedidoExcel.js')
// gera o arquivo do pedido: 'pdf' ou 'excel'
const gerarArquivo = async (tipo, p) => (tipo === 'excel'
  ? (await carregarExcel()).gerarPedidoExcel(p)
  : (await carregarPDF()).gerarPedidoPDF(p))
const NOME_TIPO = { pdf: 'PDF', excel: 'Excel' }
const DIAS_LINK_PDF = 30 // por quantos dias o link do PDF mandado ao fornecedor funciona

function baixarFile(arquivo) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(arquivo); a.download = arquivo.name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export function DetalhePedido({ pedido: p, toasts, aoFechar, aoEditar, aoMudar }) {
  const [recebendo, setRecebendo] = useState(false)
  const [pagando, setPagando] = useState(false)
  const [gerandoPDF, setGerandoPDF] = useState(false)
  const valor = valorPedido({ ...p, status: 'enviado' })
  // depois de recebido, o valor a pagar é o que chegou de verdade, já com o imposto
  const valorRecebido = valorPedido({ ...p, status: 'recebido' })
  useEffect(() => { carregarPDF().catch(() => {}); carregarExcel().catch(() => {}) }, []) // geradores prontos: o clique responde rápido

  // Baixa o arquivo do pedido ('pdf' ou 'excel')
  async function baixar(tipo) {
    setGerandoPDF(true)
    try {
      const arquivo = await gerarArquivo(tipo, p)
      baixarFile(arquivo)
      toasts.ok(`${NOME_TIPO[tipo]} baixado: ${arquivo.name}`)
    } catch (e) {
      toasts.erro(`Não consegui gerar o ${NOME_TIPO[tipo]}: ` + (e?.message || e))
    } finally { setGerandoPDF(false) }
  }

  // WhatsApp (PDF / Excel): guarda o arquivo, cria o link e abre a conversa do fornecedor com a mensagem pronta
  async function whatsappArquivo(tipo) {
    const numero = p.fornecedores?.whatsapp
    if (!linkWhatsApp(numero)) return toasts.erro('Este fornecedor não tem WhatsApp cadastrado (Fornecedores › Editar).')
    const janela = window.open('', '_blank') // abre já no clique (senão o navegador bloqueia a janela)
    setGerandoPDF(true)
    try {
      const arquivo = await gerarArquivo(tipo, p)
      const caminho = arquivo.name // pedido-12-fornecedor.pdf / .xlsx (enviar de novo troca pela versão nova)
      const pasta = supabase.storage.from('pedidos-pdf')
      const up = await pasta.upload(caminho, arquivo, { upsert: true, contentType: arquivo.type })
      if (up.error) throw up.error
      const { data, error } = await pasta.createSignedUrl(caminho, DIAS_LINK_PDF * 86400)
      if (error) throw error
      const texto = `Olá${p.fornecedores?.contato ? ' ' + p.fornecedores.contato : ''}! Segue o pedido de compra #${p.id}${tipo === 'excel' ? ' (planilha Excel)' : ''} — ${LOJA.nome}` +
        (p.marcador === 'urgente' ? ` (URGENTE${p.marcador_data ? `, precisamos até ${diaMes(p.marcador_data)}` : ''})` : '') +
        `:\n${data.signedUrl}\n\nPor favor, confirme preço e prazo. Obrigado!`
      const link = linkWhatsApp(numero, texto)
      if (janela) janela.location.href = link
      else window.location.href = link
      toasts.ok(`Conversa do fornecedor aberta com o link do ${NOME_TIPO[tipo]} (vale ${DIAS_LINK_PDF} dias). É só enviar.`)
    } catch (e) {
      if (janela) janela.close()
      const msg = String(e?.message || e)
      toasts.erro(/bucket|not found/i.test(msg)
        ? 'A pasta dos arquivos de pedido ainda não existe no banco: falta aplicar a atualização (npx supabase db push).'
        : /mime|type/i.test(msg)
          ? 'O banco ainda não aceita Excel na pasta dos pedidos: falta aplicar a atualização v20 (npx supabase db push).'
          : `Não consegui enviar o ${NOME_TIPO[tipo]}: ` + mensagemErro(e))
    } finally { setGerandoPDF(false) }
  }

  async function desfazerPagamento() {
    if (!confirm(`Desfazer o pagamento de ${moeda(p.valor_pago)}? O valor volta para o saldo do ${p.banco_pago?.nome || 'banco'}.`)) return
    const { error } = await supabase.rpc('desfazer_pagamento_pedido', { p_pedido_id: p.id })
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok('Pagamento desfeito.')
    aoMudar(true)
  }

  async function mudarStatus(status) {
    const extra = status === 'enviado' ? { enviado_em: new Date().toISOString() } : {}
    const { error } = await supabase.from('pedidos_compra').update({ status, ...extra }).eq('id', p.id)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Pedido #${p.id}: ${STATUS[status].toLowerCase()}.`)
    aoMudar()
  }

  function imprimir() {
    const corpo = `<h2>${escHTML(LOJA.nome)} — Pedido de compra #${p.id}</h2>
      <p>Fornecedor: <b>${escHTML(p.fornecedores?.nome || '')}</b> · ${escHTML(quando(p.criado_em))}${p.marcador ? ` · <b>${escHTML(textoMarcador(p))}</b>` : ''}</p>
      <table><thead><tr><th>Código</th><th>Descrição</th><th class="num">Qtd</th><th>Un</th><th class="num">Custo un.</th><th class="num">Total</th></tr></thead><tbody>
      ${p.pedido_itens.map((i) => `<tr><td>${escHTML(i.produtos?.codigo || '')}</td><td>${escHTML(i.produtos?.descricao)}</td><td class="num">${qtd(i.quantidade)}</td><td>${escHTML(i.produtos?.unidade)}</td>
        <td class="num">${i.custo_unitario != null ? moeda(i.custo_unitario) : ''}</td><td class="num">${i.custo_unitario != null ? moeda(i.quantidade * i.custo_unitario) : ''}</td></tr>`).join('')}
      </tbody></table><p class="num"><b>Total estimado: ${moeda(valor)}</b></p>${p.observacao ? `<p>Obs.: ${escHTML(p.observacao)}</p>` : ''}`
    imprimirHTML(corpo, { titulo: `Pedido ${p.id}` })
  }

  const wa = linkWhatsApp(p.fornecedores?.whatsapp, textoPedido(p))

  return (
    <Modal titulo={`Pedido #${p.id} · ${p.fornecedores?.nome || ''}`} aoFechar={aoFechar} largo>
      <div className="detalhe-cab">
        <div><small>Situação</small><b><span className={'tag pedido-' + p.status}>{STATUS[p.status]}</span></b></div>
        {p.marcador && <div><small>Marcador</small><b><span className={'marcador ' + MARCADORES[p.marcador]?.classe}>{textoMarcador(p)}</span></b></div>}
        <div><small>Criado</small><b>{quando(p.criado_em)}</b></div>
        {p.enviado_em && <div><small>Enviado</small><b>{quando(p.enviado_em)}</b></div>}
        {p.recebido_em && <div><small>Recebido</small><b>{quando(p.recebido_em)}</b></div>}
        <div><small>Valor estimado</small><b>{moeda(valor)}</b></div>
        <div><small>Pagamento</small><b>{p.pago_em
          ? <>{moeda(p.valor_pago)} · {p.banco_pago?.nome} · {dataCurta(p.pago_em)}</>
          : p.status === 'cancelado' ? '—' : <span className="txt-erro">a pagar</span>}</b></div>
      </div>
      <div className="tabela-rolagem">
        <table className="tabela compacta">
          <thead><tr><th>Peça</th><th className="num">Pedido</th>{p.status === 'recebido' && <th className="num">Recebido</th>}<th className="num">Custo un.</th>
            {p.status === 'recebido' && <><th className="num">Imposto</th><th className="num">Custo final</th><th>NCM</th></>}</tr></thead>
          <tbody>
            {p.pedido_itens.map((i) => (
              <tr key={i.id}>
                <td><span className="codigo">{i.produtos?.codigo}</span> {i.produtos?.descricao}</td>
                <td className="num">{qtd(i.quantidade)}</td>
                {p.status === 'recebido' && <td className="num">{qtd(i.quantidade_recebida)}</td>}
                <td className="num">{i.custo_unitario != null ? moeda(i.custo_unitario) : '—'}</td>
                {p.status === 'recebido' && <>
                  <td className="num">{Number(i.imposto_pct) ? `${String(Number(i.imposto_pct)).replace('.', ',')}%` : '—'}</td>
                  <td className="num">{i.custo_unitario != null ? moeda(custoComImposto(i.custo_unitario, i.imposto_pct)) : '—'}</td>
                  <td className="mono">{formatarNCM(i.produtos?.ncm) || '—'}</td>
                </>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.observacao && <p className="dica">Obs.: {p.observacao}</p>}
      {p.status !== 'cancelado' && <MarcadorPedido pedido={p} toasts={toasts} aoMudar={aoMudar} />}
      <div className="acoes-form quebra">
        {(p.status === 'aberto' || p.status === 'enviado') && (
          <button className="btn perigo" onClick={() => confirm('Cancelar este pedido?') && mudarStatus('cancelado')}>Cancelar pedido</button>
        )}
        {p.pago_em && <button className="btn perigo" onClick={desfazerPagamento}>Desfazer pagamento</button>}
        <span className="espaco" />
        <button className="btn" onClick={imprimir}>Imprimir</button>
        <button className="btn" disabled={gerandoPDF} onClick={() => baixar('pdf')}>Baixar PDF</button>
        <button className="btn" disabled={gerandoPDF} onClick={() => baixar('excel')}>Baixar Excel</button>
        {wa && <a className="btn" href={wa} target="_blank" rel="noreferrer">WhatsApp (texto)</a>}
        <button className="btn" disabled={gerandoPDF} onClick={() => whatsappArquivo('pdf')} title="Abre a conversa do fornecedor com o link do PDF">WhatsApp (PDF)</button>
        <button className="btn" disabled={gerandoPDF} onClick={() => whatsappArquivo('excel')} title="Abre a conversa do fornecedor com o link da planilha">WhatsApp (Excel)</button>
        <button className="btn" onClick={() => { navigator.clipboard?.writeText(textoPedido(p)); toasts.ok('Texto do pedido copiado.') }}>Copiar texto</button>
        {p.status === 'aberto' && <button className="btn" onClick={aoEditar}>Editar</button>}
        {p.status === 'aberto' && <button className="btn" onClick={() => mudarStatus('enviado')}>Marcar enviado</button>}
        {(p.status === 'aberto' || p.status === 'enviado') && <button className="btn primario entrada" onClick={() => setRecebendo(true)}>Receber mercadoria</button>}
        {!p.pago_em && p.status !== 'cancelado' && <button className="btn primario" onClick={() => setPagando(true)}>Pagar pedido</button>}
      </div>
      {pagando && <PagarPedido pedido={p} valorSugerido={p.status === 'recebido' ? valorRecebido : valor} toasts={toasts}
        aoFechar={() => setPagando(false)} aoSalvar={() => { setPagando(false); aoMudar(true) }} />}
      {recebendo && <ReceberPedido pedido={p} toasts={toasts} aoFechar={() => setRecebendo(false)} aoSalvar={() => { setRecebendo(false); aoMudar(true) }} />}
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
    const { error } = await supabase.from('pedidos_compra')
      .update({ marcador: marcador || null, marcador_data: marcador ? data : null }).eq('id', pedido.id)
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(marcador ? `Pedido #${pedido.id} marcado: ${MARCADORES[marcador].rotulo}.` : `Marcador do pedido #${pedido.id} tirado.`)
    aoMudar()
  }

  return (
    <div className="marcador-pedido">
      <label>Marcador
        <select value={marcador} onChange={(e) => { setMarcador(e.target.value); if (e.target.value && !pedido.marcador_data) setData(hojeISO()) }}>
          <option value="">Sem marcador</option>
          {Object.entries(MARCADORES).map(([k, m]) => <option key={k} value={k}>{m.rotulo}</option>)}
        </select>
      </label>
      {marcador && <label>Data<input type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>}
      {marcador && <span className={'marcador ' + MARCADORES[marcador].classe}>{textoMarcador({ marcador, marcador_data: data })}</span>}
      <button type="button" className="btn mini" disabled={!mudou || salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar marcador'}</button>
    </div>
  )
}

function ReceberPedido({ pedido, toasts, aoFechar, aoSalvar }) {
  const [nota, setNota] = useState('')
  const [linhas, setLinhas] = useState(() => pedido.pedido_itens.map((i) => ({
    item: i, recebido: String(i.quantidade).replace('.', ','), custo: i.custo_unitario != null ? String(i.custo_unitario).replace('.', ',') : '',
    imposto: Number(i.imposto_pct) ? String(Number(i.imposto_pct)).replace('.', ',') : '', ncm: formatarNCM(i.produtos?.ncm),
  })))
  const [salvando, setSalvando] = useState(false)
  const alterar = (id, k, v) => setLinhas((l) => l.map((x) => (x.item.id === id ? { ...x, [k]: v } : x)))

  async function confirmar() {
    const itens = linhas.map((l) => ({
      item_id: l.item.id, quantidade_recebida: lerNumero(l.recebido) || 0, custo_unitario: l.custo.trim() ? lerNumero(l.custo) : null,
      imposto_pct: l.imposto.trim() ? lerNumero(l.imposto) : 0, ncm: limparNCM(l.ncm) || null,
    }))
    if (itens.some((i) => !(i.quantidade_recebida >= 0) || (i.custo_unitario !== null && !(i.custo_unitario >= 0)))) return toasts.erro('Confira os valores.')
    if (itens.some((i) => !(i.imposto_pct >= 0 && i.imposto_pct <= 100))) return toasts.erro('O imposto vai de 0 a 100%.')
    const ncmRuim = linhas.find((l) => limparNCM(l.ncm) && limparNCM(l.ncm).length !== 8)
    if (ncmRuim) return toasts.erro(`O NCM de ${ncmRuim.item.produtos?.codigo || 'uma peça'} precisa ter 8 números (ex.: 8421.23.00).`)
    setSalvando(true)
    const { error } = await supabase.rpc('receber_pedido', { p_pedido_id: pedido.id, p_itens: itens, p_nota: nota.trim() || null })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Mercadoria do pedido #${pedido.id} lançada no estoque.`)
    aoSalvar()
  }

  return (
    <Modal titulo={`Receber pedido #${pedido.id}`} aoFechar={aoFechar} largo>
      <div className="form">
        <p className="dica">Confira o que chegou. A quantidade recebida entra no estoque. O <b>custo final</b> (custo da NF + imposto) vira o custo atual da peça, e o NCM informado vai para o cadastro dela.</p>
        <label className="estreito">Nº da nota fiscal<input value={nota} onChange={(e) => setNota(e.target.value)} autoFocus /></label>
        <div className="tabela-rolagem">
          <table className="tabela compacta">
            <thead><tr><th>Peça</th><th className="num">Pedido</th><th className="num">Chegou</th><th className="num">Custo un. (NF)</th>
              <th className="num">Imposto %</th><th className="num">Custo final</th><th>NCM</th></tr></thead>
            <tbody>
              {linhas.map((l) => {
                const custo = lerNumero(l.custo), imp = lerNumero(l.imposto) || 0
                return (
                  <tr key={l.item.id}>
                    <td><span className="codigo">{l.item.produtos?.codigo}</span> {l.item.produtos?.descricao}</td>
                    <td className="num">{qtd(l.item.quantidade)}</td>
                    <td className="num"><input className="inline num-input" inputMode="decimal" aria-label="Quantidade que chegou" value={l.recebido} onChange={(e) => alterar(l.item.id, 'recebido', e.target.value)} /></td>
                    <td className="num"><input className="inline num-input" inputMode="decimal" aria-label="Custo da nota" value={l.custo} onChange={(e) => alterar(l.item.id, 'custo', e.target.value)} /></td>
                    <td className="num"><input className="inline num-input curto" inputMode="decimal" placeholder="0" aria-label="Imposto em %" value={l.imposto} onChange={(e) => alterar(l.item.id, 'imposto', e.target.value)} /></td>
                    <td className="num"><b>{l.custo.trim() && Number.isFinite(custo) ? moeda(custoComImposto(custo, imp)) : '—'}</b></td>
                    <td><input className="inline ncm-input" inputMode="numeric" placeholder="0000.00.00" aria-label="NCM" value={l.ncm} onChange={(e) => alterar(l.item.id, 'ncm', formatarNCM(e.target.value))} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="acoes-form">
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button type="button" className="btn primario entrada" disabled={salvando} onClick={confirmar}>{salvando ? 'Lançando…' : 'Dar entrada no estoque'}</button>
        </div>
      </div>
    </Modal>
  )
}

// Paga o pedido: escolhe o banco e o valor sai do saldo dele.
function PagarPedido({ pedido, valorSugerido, toasts, aoFechar, aoSalvar }) {
  const bancos = useBancos()
  const [bancoId, setBancoId] = useState('')
  const [valor, setValor] = useState(valorSugerido > 0 ? valorSugerido.toFixed(2).replace('.', ',') : '')
  const [data, setData] = useState(hojeISO())
  const [saldos, setSaldos] = useState({})
  const [salvando, setSalvando] = useState(false)
  useEffect(() => { if (!bancoId && bancos.length) setBancoId(String(bancos[0].id)) }, [bancos, bancoId])
  useEffect(() => { carregarSaldos().then(setSaldos).catch(() => {}) }, [])

  const v = Math.round(lerNumero(valor) * 100) / 100
  const saldo = saldos[bancoId] ?? null
  const fica = saldo !== null && v > 0 ? saldo - v : null

  async function salvar(e) {
    e.preventDefault()
    if (!bancoId) return toasts.erro(bancos.length ? 'Escolha o banco.' : 'Cadastre um banco primeiro (menu Bancos).')
    if (!(v > 0)) return toasts.erro('Informe o valor pago.')
    if (fica !== null && fica < 0 && !confirm(`O saldo do banco vai ficar negativo (${moeda(fica)}). Continuar?`)) return
    setSalvando(true)
    const { error } = await supabase.rpc('pagar_pedido', {
      p_pedido_id: pedido.id, p_conta_bancaria_id: Number(bancoId), p_valor: v, p_data: data,
    })
    setSalvando(false)
    if (error) return toasts.erro(mensagemErro(error))
    toasts.ok(`Pedido #${pedido.id} pago: ${moeda(v)} saiu do banco.`)
    aoSalvar()
  }

  return (
    <Modal titulo={`Pagar pedido #${pedido.id} · ${pedido.fornecedores?.nome || ''}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={salvar}>
        {!bancos.length && <p className="txt-erro pequeno">Nenhum banco cadastrado. Cadastre no menu Bancos.</p>}
        <div className="linha-form tres">
          <label>Banco (de onde sai o dinheiro)
            <select value={bancoId} onChange={(e) => setBancoId(e.target.value)}>
              {bancos.map((b) => <option key={b.id} value={b.id}>{b.nome}{b.padrao ? ' (padrão)' : ''}</option>)}
            </select>
          </label>
          <label>Valor pago (R$)<input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} autoFocus /></label>
          <label>Data<input type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
        </div>
        {saldo !== null && (
          <p className="dica">Saldo do banco: <b>{moeda(saldo)}</b>{fica !== null && <> · depois do pagamento: <b className={fica < 0 ? 'txt-erro' : ''}>{moeda(fica)}</b></>}</p>
        )}
        <p className="dica">{pedido.status === 'recebido' ? 'Valor sugerido = o que chegou × custo.' : 'Valor sugerido = valor estimado do pedido.'} Ajuste se a nota vier diferente.</p>
        <div className="acoes-form">
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Confirmar pagamento'}</button>
        </div>
      </form>
    </Modal>
  )
}
