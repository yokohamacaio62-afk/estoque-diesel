/*
 * CotacaoForm.jsx
 * ===============
 * FORMULÁRIO DO ORÇAMENTO: peças do estoque ou itens sem cadastro (para encomendar), cliente ou só
 * nome/telefone, desconto e validade (padrão 7 dias — mude em "Date.now() + 7 * 864e5").
 * Sem internet, o orçamento entra na fila do modo offline.
 */
import { useMemo, useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase.js'
import Modal from '../../components/Modal.jsx'
import BuscaPeca from '../../components/BuscaPeca.jsx'
import SeletorCliente from '../../components/SeletorCliente.jsx'
import ConsultaPlaca, { termoBuscaModelo } from '../../components/ConsultaPlaca.jsx'
import { estaOnline, enfileirar, novoId, ehProvisorio, numeroProvisorio } from '../../lib/offline.js'
import { moeda, qtd, lerNumero, pct } from '../../lib/util.js'
import { Margem } from './comum.jsx'

export function CotacaoForm({ cotacao, produtos, admin, perfil, toasts, aoFechar, aoSalvar }) {
  const [itens, setItens] = useState(() => (cotacao?.cotacao_itens || []).map((i) => ({
    chave: 'i' + i.id, produto_id: i.produto_id, codigo: i.codigo || '', descricao: i.descricao,
    quantidade: String(i.quantidade).replace('.', ','), preco: Number(i.preco_unitario).toFixed(2).replace('.', ','),
  })))
  const [cli, setCli] = useState({ cliente: cotacao?.clientes || null, veiculo: cotacao?.veiculos || null })
  const [contato, setContato] = useState({ nome: cotacao?.contato_nome || '', telefone: cotacao?.contato_telefone || '' })
  const [descontoTxt, setDescontoTxt] = useState(cotacao && Number(cotacao.desconto) ? Number(cotacao.desconto).toFixed(2).replace('.', ',') : '')
  const [obs, setObs] = useState(cotacao?.observacao || '')
  const [consulta, setConsulta] = useState(null)
  const [pedidoBusca, setPedidoBusca] = useState(null)
  const [salvando, setSalvando] = useState(false)

  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  const adicionar = (p) => setItens((l) => {
    const i = l.findIndex((x) => x.produto_id === p.id)
    if (i >= 0) { const n = [...l]; n[i] = { ...n[i], quantidade: String(lerNumero(n[i].quantidade) + 1) }; return n }
    return [...l, { chave: 'p' + p.id, produto_id: p.id, codigo: p.codigo, descricao: p.descricao, quantidade: '1', preco: Number(p.preco_venda).toFixed(2).replace('.', ',') }]
  })
  const adicionarLivre = () => setItens((l) => [...l, { chave: 'l' + Date.now(), produto_id: null, codigo: '', descricao: '', quantidade: '1', preco: '' }])
  const alterar = (chave, campo, v) => setItens((l) => l.map((x) => (x.chave === chave ? { ...x, [campo]: v } : x)))

  const linhas = itens.map((x) => ({ ...x, q: lerNumero(x.quantidade), pr: lerNumero(x.preco) }))
  const subtotal = linhas.reduce((s, l) => s + (Number.isFinite(l.q * l.pr) ? l.q * l.pr : 0), 0)
  const desconto = Math.min(subtotal, Math.max(0, lerNumero(descontoTxt) || 0))
  const total = Math.round((subtotal - desconto) * 100) / 100
  // Margem do orçamento (só peças cadastradas; o desconto é tirado proporcionalmente)
  const comCusto = linhas.filter((l) => l.produto_id && porId[l.produto_id] && Number.isFinite(l.q * l.pr))
  const vendaCad = comCusto.reduce((s, l) => s + l.q * l.pr, 0)
  const custoCad = comCusto.reduce((s, l) => s + l.q * Number(porId[l.produto_id].custo || 0), 0)
  const vendaCadLiq = subtotal > 0 ? vendaCad * (total / subtotal) : 0
  const margemTotal = vendaCadLiq > 0 ? (vendaCadLiq - custoCad) / vendaCadLiq : null

  async function salvar() {
    if (!linhas.length) return toasts.erro('Adicione ao menos uma peça.')
    if (linhas.some((l) => !l.descricao.trim() || !(l.q > 0) || !(l.pr >= 0))) return toasts.erro('Confira descrição, quantidade e preço dos itens.')
    if (!cli.cliente && !contato.nome.trim()) return toasts.erro('Escolha o cliente ou escreva o nome de quem pediu.')
    setSalvando(true)
    const dados = {
      cliente_id: cli.cliente?.id ?? null, veiculo_id: cli.veiculo?.id ?? null,
      contato_nome: contato.nome.trim() || null, contato_telefone: contato.telefone.trim() || null,
      subtotal: Math.round(subtotal * 100) / 100, desconto: Math.round(desconto * 100) / 100, total,
      valido_ate: null, observacao: obs.trim() || null,
    }
    const itensDb = linhas.map((l) => ({
      produto_id: l.produto_id, codigo: l.codigo.trim() || null, descricao: l.descricao.trim(),
      quantidade: l.q, preco_unitario: Math.round(l.pr * 100) / 100,
    }))
    const precisaFila = !estaOnline() || ehProvisorio(dados.cliente_id) || ehProvisorio(dados.veiculo_id)
    if (precisaFila) {
      if (cotacao) { setSalvando(false); return toasts.erro('Sem internet: para alterar um orçamento é preciso internet. Orçamento NOVO pode ser feito.') }
      // SEM INTERNET: guarda o orçamento neste computador; sobe quando a internet voltar
      const idOff = novoId()
      const exibir = { clientes: cli.cliente, veiculos: cli.veiculo, vendedor: { nome: perfil?.nome } }
      await enfileirar('orcamento', { id_offline: idOff, id_local: 'off:' + idOff, dados, itens: itensDb, exibir, feito_em: new Date().toISOString() },
        { titulo: `Orçamento ${numeroProvisorio('off:' + idOff)}`, sub: cli.cliente?.nome || contato.nome, valor: total })
      toasts.ok(`Sem internet: orçamento ${numeroProvisorio('off:' + idOff)} guardado neste computador. Ele sobe quando a internet voltar.`)
      return aoSalvar('off:' + idOff)
    }
    try {
      let id = cotacao?.id
      if (id) {
        const r = await supabase.from('cotacoes').update(dados).eq('id', id)
        if (r.error) throw r.error
        const d = await supabase.from('cotacao_itens').delete().eq('cotacao_id', id)
        if (d.error) throw d.error
      } else {
        const r = await supabase.from('cotacoes').insert(dados).select('id').single()
        if (r.error) throw r.error
        id = r.data.id
      }
      const ins = await supabase.from('cotacao_itens').insert(itensDb.map((i) => ({ ...i, cotacao_id: id })))
      if (ins.error) throw ins.error
      toasts.ok(`Orçamento #${id} salvo.`)
      aoSalvar(id)
    } catch (e) { toasts.erro(mensagemErro(e)); setSalvando(false) }
  }

  return (
    <Modal titulo={cotacao ? `Editar orçamento #${cotacao.id}` : 'Novo orçamento'} aoFechar={aoFechar} largo>
      <div className="form">
        <div className="linha-form">
          <div>
            <small className="rotulo">Cliente / veículo</small>
            <SeletorCliente valor={cli} aoMudar={setCli} toasts={toasts} aoConsultarPlaca={(p) => setConsulta(p)} />
          </div>
          <div className="linha-form">
            <label>Nome de quem pediu<input value={contato.nome} onChange={(e) => setContato({ ...contato, nome: e.target.value })} placeholder={cli.cliente ? cli.cliente.nome : 'ex.: Seu Zé (oficina)'} /></label>
            <label>Telefone / WhatsApp<input value={contato.telefone} onChange={(e) => setContato({ ...contato, telefone: e.target.value })} placeholder={cli.cliente?.telefone || '(11) 9…'} /></label>
          </div>
        </div>

        <div className="linha-busca">
          <BuscaPeca produtos={produtos} aoEscolher={adicionar} autoFocus pedido={pedidoBusca} />
          <button type="button" className="btn" onClick={adicionarLivre} title="Peça que você não tem cadastrada (para encomendar)">+ Item sem cadastro</button>
          <button type="button" className="btn btn-placa" onClick={() => setConsulta('')}><span className="placa mini">ABC·1D23</span> Placa</button>
        </div>
        {cli.veiculo && (cli.veiculo.modelo || cli.veiculo.marca) && (
          <div className="veiculo-venda">
            <span className="placa">{cli.veiculo.placa}</span>
            <strong>{[cli.veiculo.marca, cli.veiculo.modelo].filter(Boolean).join(' ')}</strong>
            <span className="txt-sub">{[cli.veiculo.versao, cli.veiculo.ano].filter(Boolean).join(' · ')}</span>
            <button type="button" className="btn mini" onClick={() => setPedidoBusca({ texto: termoBuscaModelo(cli.veiculo), id: Date.now() })}>Ver peças para este modelo</button>
          </div>
        )}

        {linhas.length > 0 && (
          <div className="tabela-rolagem">
            <table className="tabela compacta">
              <thead><tr><th>Peça</th><th className="num">Estoque</th><th className="num">Qtd</th><th className="num">Preço un.</th>{admin && <th className="num" title="Lucro sobre o preço de venda: (preço − custo) ÷ preço">Margem</th>}<th className="num">Total</th><th></th></tr></thead>
              <tbody>
                {linhas.map((l) => {
                  const p = l.produto_id ? porId[l.produto_id] : null
                  return (
                    <tr key={l.chave}>
                      <td className="col-desc">
                        {l.produto_id ? (
                          <><span className="codigo">{l.codigo}</span> {l.descricao}</>
                        ) : (
                          <div className="item-livre">
                            <input className="inline" placeholder="Código (opcional)" value={l.codigo} onChange={(e) => alterar(l.chave, 'codigo', e.target.value)} />
                            <input className="inline" placeholder="Descrição da peça *" value={l.descricao} onChange={(e) => alterar(l.chave, 'descricao', e.target.value)} />
                            <span className="tag pedido-aberto">sem cadastro</span>
                          </div>
                        )}
                      </td>
                      <td className="num">{p ? <span className={'saldo' + (Number(p.estoque) < l.q ? ' zerado' : '')}>{qtd(p.estoque)}</span> : '—'}</td>
                      <td className="num"><input className="inline num-input" inputMode="decimal" value={l.quantidade} onChange={(e) => alterar(l.chave, 'quantidade', e.target.value)} /></td>
                      <td className="num"><input className="inline num-input" inputMode="decimal" value={l.preco} placeholder="0,00" onChange={(e) => alterar(l.chave, 'preco', e.target.value)} /></td>
                      {admin && <td className="num"><Margem preco={l.pr} custo={p ? Number(p.custo || 0) : null} /></td>}
                      <td className="num">{Number.isFinite(l.q * l.pr) ? moeda(l.q * l.pr) : '—'}</td>
                      <td className="acoes"><button type="button" className="btn mini perigo" onClick={() => setItens((x) => x.filter((y) => y.chave !== l.chave))}>✕</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="linha-form quatro">
          <label>Desconto (R$)<input inputMode="decimal" value={descontoTxt} onChange={(e) => setDescontoTxt(e.target.value)} placeholder="0,00" /></label>
          <label className="span3">Observação<input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="prazo de entrega, condição de pagamento…" /></label>
        </div>

        <div className="acoes-form">
          <span className="total-cotacao">Total <b>{moeda(total)}</b>{desconto > 0 && <small className="txt-sub"> (desconto {moeda(desconto)})</small>}
            {admin && margemTotal !== null && <small className={'txt-sub' + (margemTotal < 0 ? ' txt-erro' : '')}> · margem do orçamento {pct(margemTotal)} (lucro {moeda(vendaCadLiq - custoCad)})</small>}</span>
          <span className="espaco" />
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button type="button" className="btn primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar orçamento'}</button>
        </div>
      </div>
      {consulta !== null && (
        <ConsultaPlaca placaInicial={consulta} toasts={toasts} aoFechar={() => setConsulta(null)}
          aoUsar={(veiculo, cliente) => { setCli({ cliente: cliente || cli.cliente, veiculo }); setConsulta(null) }}
          aoBuscarPecas={(t) => { setConsulta(null); setPedidoBusca({ texto: t, id: Date.now() }) }} />
      )}
    </Modal>
  )
}
