/*
 * PedidoForm.jsx
 * ==============
 * FORMULÁRIO DO PEDIDO DE COMPRA: escolhe o fornecedor e as peças; mostra quanto cada peça
 * vendeu nos últimos 30/60/90 dias (useVendasRecentes) para ajudar na quantidade.
 * Dados fiscais (v26): NCM, CST, CFOP, % ICMS e % IPI de cada peça vêm do cadastro dela e dá para
 * mudar só neste pedido (botão "Dados fiscais"). Vão no PDF/Excel para o fornecedor emitir a nota.
 */
import { Fragment, useEffect, useMemo, useState } from 'react'
import { mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/ui/Modal.jsx'
import BuscaPeca from '../../components/BuscaPeca.jsx'
import { moeda, qtd, lerNumero, plural } from '../../lib/formatos.js'
import { estoqueBaixo } from '../../lib/regras.js'
import { sugestaoQtd } from './comum.js'
import { fiscalDoItem, totaisPedido } from '../../lib/fiscalPedido.js'
import { formatarCFOP, formatarNCM, limparCFOP, limparCST, limparNCM } from '../../lib/documentos.js'
import { alterarPedido, apagarItensDoPedido, criarPedido, inserirItensDoPedido } from '../../lib/api/pedidos.js'
import { itensVendidosDesde } from '../../lib/api/vendas.js'

// Quanto foi vendido de cada peça nos últimos 30, 60 e 90 dias (só vendas concluídas).
// Os períodos são acumulados: "60 dias" inclui os últimos 30.
function useVendasRecentes(toasts) {
  const [vendidas, setVendidas] = useState(null)
  useEffect(() => {
    let ativo = true
    const agora = Date.now()
    const desde = (d) => new Date(agora - d * 864e5).toISOString()
    itensVendidosDesde(desde(90))
      .then((linhas) => {
        if (!ativo) return
        const lim30 = agora - 30 * 864e5,
          lim60 = agora - 60 * 864e5
        const vendidosPorPeca = {}
        for (const linha of linhas) {
          const vendido = (vendidosPorPeca[linha.produto_id] ||= { d30: 0, d60: 0, d90: 0 })
          const quantidade = Number(linha.quantidade) || 0
          const quando = Date.parse(linha.vendas?.criado_em || '') || 0
          vendido.d90 += quantidade
          if (quando >= lim60) vendido.d60 += quantidade
          if (quando >= lim30) vendido.d30 += quantidade
        }
        setVendidas(vendidosPorPeca)
      })
      .catch((e) => {
        if (ativo) {
          toasts.erro(mensagemErro(e))
          setVendidas({})
        }
      })
    return () => {
      ativo = false
    }
  }, [toasts])
  return vendidas
}

// número guardado → texto na tela (3.25 → "3,25"; vazio → "")
const paraTela = (valor) =>
  valor === null || valor === undefined || valor === '' ? '' : String(valor).replace('.', ',')

// dados fiscais para os campos da tela
const fiscalNaTela = (fiscal) => ({
  ncm: formatarNCM(fiscal.ncm),
  cst: fiscal.cst || '',
  cfop: formatarCFOP(fiscal.cfop),
  icms: paraTela(fiscal.icms_pct),
  ipi: paraTela(fiscal.ipi_pct),
})

// % digitado → número (vazio = null; fora de 0 a 100 = NaN, para o aviso)
const lerAliquota = (texto) => {
  if (!String(texto).trim()) return null
  const valor = lerNumero(texto)
  return valor >= 0 && valor <= 100 ? valor : NaN
}

export function PedidoForm({ pedido, produtos, fornecedores, vinculos, jaPedidas, toasts, aoFechar, aoSalvar }) {
  const [fornecedorId, setFornecedorId] = useState(pedido?.fornecedor_id ? String(pedido.fornecedor_id) : '')
  const [observacao, setObservacao] = useState(pedido?.observacao || '')
  const [itens, setItens] = useState(() =>
    (pedido?.pedido_itens || []).map((i) => ({
      produto: produtos.find((p) => p.id === i.produto_id) || { id: i.produto_id, ...i.produtos },
      quantidade: String(i.quantidade).replace('.', ','),
      custo: i.custo_unitario != null ? String(i.custo_unitario).replace('.', ',') : '',
      ...fiscalNaTela(fiscalDoItem(i)),
    })),
  )
  const [mostrarFiscal, setMostrarFiscal] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const vendidas = useVendasRecentes(toasts) // { produto_id: { d30, d60, d90 } } — quanto saiu de cada peça

  const vincDoForn = useMemo(
    () => vinculos.filter((v) => String(v.fornecedor_id) === fornecedorId),
    [vinculos, fornecedorId],
  )
  const custoPadrao = (produto) => {
    const vinculo = vincDoForn.find((x) => x.produto_id === produto.id)
    return String(vinculo?.custo ?? produto.custo ?? '').replace('.', ',')
  }

  function adicionar(produto, quantidade) {
    setItens((lista) =>
      lista.some((x) => x.produto.id === produto.id)
        ? lista
        : [
            ...lista,
            {
              produto,
              quantidade: String(quantidade ?? sugestaoQtd(produto)),
              custo: custoPadrao(produto),
              ...fiscalNaTela(fiscalDoItem({ produtos: produto })),
            },
          ],
    )
  }
  function sugerir() {
    const doForn = new Set(vincDoForn.map((v) => v.produto_id))
    const candidatas = produtos.filter(
      (p) => p.ativo && estoqueBaixo(p) && !jaPedidas[p.id] && (!fornecedorId || !doForn.size || doForn.has(p.id)),
    )
    if (!candidatas.length)
      return toasts.erro(
        'Nenhuma peça com estoque baixo para sugerir' + (fornecedorId && doForn.size ? ' deste fornecedor.' : '.'),
      )
    candidatas.forEach((p) => adicionar(p))
    toasts.ok(`${plural(candidatas.length, 'peça sugerida', 'peças sugeridas')}.`)
  }
  const alterar = (id, k, v) => setItens((l) => l.map((x) => (x.produto.id === id ? { ...x, [k]: v } : x)))
  const totais = totaisPedido(
    itens.map((i) => ({
      quantidade: lerNumero(i.quantidade) || 0,
      custo_unitario: i.custo.trim() ? lerNumero(i.custo) || 0 : null,
      ipi_pct: lerAliquota(i.ipi) || 0,
    })),
  )

  async function salvar() {
    if (!fornecedorId) return toasts.erro('Escolha o fornecedor.')
    if (!itens.length) return toasts.erro('Adicione ao menos uma peça.')
    const linhas = itens.map((i) => ({
      produto_id: i.produto.id,
      quantidade: lerNumero(i.quantidade),
      custo_unitario: i.custo.trim() ? lerNumero(i.custo) : null,
      ncm: limparNCM(i.ncm) || null,
      cst: limparCST(i.cst) || null,
      cfop: limparCFOP(i.cfop) || null,
      icms_pct: lerAliquota(i.icms),
      ipi_pct: lerAliquota(i.ipi),
    }))
    if (linhas.some((l) => !(l.quantidade > 0) || (l.custo_unitario !== null && !(l.custo_unitario >= 0))))
      return toasts.erro('Confira quantidades e custos.')
    const peca = (k) => itens[k].produto.codigo || 'uma peça'
    for (const [k, l] of linhas.entries()) {
      const problema =
        (l.ncm && l.ncm.length !== 8 && 'o NCM precisa ter 8 números (ex.: 8413.30.90)') ||
        (l.cst && l.cst.length < 2 && 'o CST precisa ter 2 ou 3 números (ex.: 000, 060, 102)') ||
        (l.cfop && l.cfop.length !== 4 && 'o CFOP precisa ter 4 números (ex.: 5.102)') ||
        ((Number.isNaN(l.icms_pct) || Number.isNaN(l.ipi_pct)) && 'o ICMS e o IPI vão de 0 a 100%')
      if (problema) {
        setMostrarFiscal(true)
        return toasts.erro(`Em ${peca(k)}: ${problema}.`)
      }
    }
    setSalvando(true)
    try {
      let id = pedido?.id
      if (id) {
        const atualizado = await alterarPedido(id, {
          fornecedor_id: Number(fornecedorId),
          observacao: observacao.trim() || null,
        })
        if (atualizado.error) throw atualizado.error
        const resposta = await apagarItensDoPedido(id)
        if (resposta.error) throw resposta.error
      } else {
        const resposta = await criarPedido({
          fornecedor_id: Number(fornecedorId),
          observacao: observacao.trim() || null,
        })
        if (resposta.error) throw resposta.error
        id = resposta.data.id
      }
      const inseridos = await inserirItensDoPedido(linhas.map((l) => ({ ...l, pedido_id: id })))
      if (inseridos.error) throw inseridos.error
      toasts.ok(`Pedido #${id} salvo.`)
      aoSalvar()
    } catch (erro) {
      toasts.erro(mensagemErro(erro))
      setSalvando(false)
    }
  }

  return (
    <Modal titulo={pedido ? `Editar pedido #${pedido.id}` : 'Novo pedido de compra'} aoFechar={aoFechar} largo>
      <div className="form">
        <div className="linha-form">
          <label>
            Fornecedor *
            <select value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)}>
              <option value="">Escolha…</option>
              {fornecedores.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            Observação
            <input
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="condição de pagamento, frete…"
            />
          </label>
        </div>
        {!fornecedores.length && (
          <p className="txt-erro pequeno">Cadastre um fornecedor primeiro (menu Fornecedores).</p>
        )}
        <div className="linha-busca">
          <BuscaPeca
            produtos={produtos}
            aoEscolher={(p) => adicionar(p)}
            mostrarPreco={false}
            placeholder="Adicionar peça ao pedido…"
          />
          <button type="button" className="btn" onClick={sugerir}>
            Sugerir estoque baixo
          </button>
          <button
            type="button"
            className={'btn' + (mostrarFiscal ? ' ativo' : '')}
            aria-pressed={mostrarFiscal}
            onClick={() => setMostrarFiscal((v) => !v)}
            title="NCM, CST, CFOP, % ICMS e % IPI de cada peça (vão no PDF para a nota fiscal)"
          >
            Dados fiscais
          </button>
        </div>
        {itens.length > 0 && (
          <div className="tabela-rolagem">
            <table className="tabela compacta">
              <thead>
                <tr>
                  <th>Peça</th>
                  <th className="num">Estoque / mín.</th>
                  <th className="num" title="Quantidade vendida (vendas concluídas)">
                    Vendeu 30 dias
                  </th>
                  <th className="num">60 dias</th>
                  <th className="num">90 dias</th>
                  <th className="num">Qtd</th>
                  <th className="num">Custo un.</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {itens.map((i) => (
                  <Fragment key={i.produto.id}>
                    <tr className={mostrarFiscal ? 'sem-borda' : undefined}>
                      <td>
                        <span className="codigo">{i.produto.codigo}</span> {i.produto.descricao}
                        {jaPedidas[i.produto.id] && jaPedidas[i.produto.id] !== pedido?.id && (
                          <small className="sub txt-erro">já está no pedido #{jaPedidas[i.produto.id]}</small>
                        )}
                      </td>
                      <td className="num">
                        {qtd(i.produto.estoque)} / {qtd(i.produto.estoque_minimo)}
                      </td>
                      {[30, 60, 90].map((dias) => (
                        <td
                          key={dias}
                          data-r={`Vendeu ${dias} dias`}
                          className="num vendas-periodo"
                          title={
                            dias === 90 && vendidas
                              ? `média de ${qtd((vendidas[i.produto.id]?.d90 || 0) / 3)} por mês`
                              : undefined
                          }
                        >
                          {vendidas ? <b>{qtd(vendidas[i.produto.id]?.['d' + dias] || 0)}</b> : '…'}
                        </td>
                      ))}
                      <td className="num">
                        <input
                          className="inline num-input"
                          inputMode="decimal"
                          value={i.quantidade}
                          onChange={(e) => alterar(i.produto.id, 'quantidade', e.target.value)}
                        />
                      </td>
                      <td className="num">
                        <input
                          className="inline num-input"
                          inputMode="decimal"
                          value={i.custo}
                          placeholder="—"
                          onChange={(e) => alterar(i.produto.id, 'custo', e.target.value)}
                        />
                      </td>
                      <td className="acoes">
                        <button
                          className="btn mini perigo"
                          onClick={() => setItens((l) => l.filter((x) => x.produto.id !== i.produto.id))}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                    {mostrarFiscal && (
                      <tr className="linha-fiscal">
                        <td colSpan={8}>
                          <div className="campos-fiscais">
                            <label>
                              NCM
                              <input
                                className="inline mono"
                                inputMode="numeric"
                                placeholder="—"
                                value={i.ncm}
                                onChange={(e) => alterar(i.produto.id, 'ncm', formatarNCM(e.target.value))}
                              />
                            </label>
                            <label>
                              CST
                              <input
                                className="inline mono curto"
                                inputMode="numeric"
                                placeholder="—"
                                value={i.cst}
                                onChange={(e) => alterar(i.produto.id, 'cst', limparCST(e.target.value))}
                              />
                            </label>
                            <label>
                              CFOP
                              <input
                                className="inline mono curto"
                                inputMode="numeric"
                                placeholder="—"
                                value={i.cfop}
                                onChange={(e) => alterar(i.produto.id, 'cfop', formatarCFOP(e.target.value))}
                              />
                            </label>
                            <label>
                              ICMS %
                              <input
                                className="inline num-input curto"
                                inputMode="decimal"
                                placeholder="—"
                                value={i.icms}
                                onChange={(e) => alterar(i.produto.id, 'icms', e.target.value)}
                              />
                            </label>
                            <label>
                              IPI %
                              <input
                                className="inline num-input curto"
                                inputMode="decimal"
                                placeholder="—"
                                value={i.ipi}
                                onChange={(e) => alterar(i.produto.id, 'ipi', e.target.value)}
                              />
                            </label>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="acoes-form">
          <span className="dica">
            {plural(itens.length, 'peça', 'peças')} · total estimado <b>{moeda(totais.total)}</b>
            {totais.ipi > 0 && <> (com IPI de {moeda(totais.ipi)})</>}
          </span>
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="button" className="btn primario" disabled={salvando} onClick={salvar}>
            {salvando ? 'Salvando…' : 'Salvar pedido'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
